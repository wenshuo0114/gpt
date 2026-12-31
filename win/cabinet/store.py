"""本机加密数据柜。

密钥由用户口令和本机 machine-id 派生。machine-id 只参与派生，不写入柜子文件。
屏幕宽、高或时区与柜内记录不同时，须提供初始化时出示过一次的恢复码。
验证通过之前，不返回账号、聊天、联系人、翻译、人设。
"""

from __future__ import annotations

import base64
import csv
import hashlib
import hmac
import io
import json
import os
import secrets
import shutil
import urllib.error
import urllib.request
from datetime import datetime
from pathlib import Path
from urllib.parse import urlsplit

from cryptography.exceptions import InvalidTag
from cryptography.hazmat.primitives import hashes
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from cryptography.hazmat.primitives.kdf.pbkdf2 import PBKDF2HMAC

MAGIC = b"SHCAB1\n"
AAD = b"shuogpt-cabinet-v1"
ITERATIONS = 200_000
LIST_KEYS = ("accounts", "chats", "contacts", "translations", "personas", "audit")
RECOVERY_N = 2**14
RECOVERY_R = 8
RECOVERY_P = 1
_MAX_FILE_BYTES = 32 * 1024 * 1024
_RECOVERY_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"


class CabinetError(Exception):
    """柜子无法按请求完成，且没有解开载荷。"""


class UnlockError(CabinetError):
    """口令或 machine-id 对不上，柜子打不开。"""


def _clean_machine_id(value: str) -> str:
    text = value.strip()
    if not text or any(char in text for char in "\n\r\x00"):
        raise CabinetError("machine-id 无效")
    return text


def read_system_machine_id() -> str:
    try:
        raw = Path("/etc/machine-id").read_text(encoding="utf-8")
    except OSError as exc:
        raise CabinetError("本机没有可读的 machine-id") from exc
    return _clean_machine_id(raw)


def _normalize_screen(width: int, height: int, timezone: str) -> tuple[int, int, str]:
    if isinstance(width, bool) or not isinstance(width, int) or not 0 < width <= 100_000:
        raise CabinetError("宽必须是正整数")
    if isinstance(height, bool) or not isinstance(height, int) or not 0 < height <= 100_000:
        raise CabinetError("高必须是正整数")
    if not isinstance(timezone, str):
        raise CabinetError("时区名称不能为空")
    zone = timezone.strip()
    if not zone or len(zone) > 200:
        raise CabinetError("时区名称不能为空")
    return width, height, zone


def _derive_key(passphrase: str, machine_id: str, salt: bytes) -> bytes:
    if not isinstance(passphrase, str) or passphrase == "":
        raise CabinetError("未提供口令")
    material = b"shuogpt-cabinet\x00" + passphrase.encode("utf-8") + b"\x00" + machine_id.encode("utf-8")
    kdf = PBKDF2HMAC(
        algorithm=hashes.SHA256(),
        length=32,
        salt=salt,
        iterations=ITERATIONS,
    )
    return kdf.derive(material)


def _generate_recovery_code() -> str:
    raw = "".join(secrets.choice(_RECOVERY_ALPHABET) for _ in range(16))
    return "-".join(raw[index : index + 4] for index in range(0, 16, 4))


def _normalize_recovery(code: str | None) -> str:
    if code is None:
        return ""
    compact = "".join(str(code).split()).replace("-", "").upper()
    if len(compact) > 64:
        return ""
    return compact


def _recovery_record(code: str) -> dict:
    salt = secrets.token_bytes(16)
    digest = hashlib.scrypt(
        _normalize_recovery(code).encode("utf-8"),
        salt=salt,
        n=RECOVERY_N,
        r=RECOVERY_R,
        p=RECOVERY_P,
        dklen=32,
    )
    return {
        "salt": base64.b64encode(salt).decode("ascii"),
        "hash": base64.b64encode(digest).decode("ascii"),
        "n": RECOVERY_N,
        "r": RECOVERY_R,
        "p": RECOVERY_P,
    }


def _recovery_matches(payload: dict, code: str | None) -> bool:
    normalized = _normalize_recovery(code)
    record = payload.get("recovery")
    if not normalized or not isinstance(record, dict):
        return False
    if record.get("n") != RECOVERY_N or record.get("r") != RECOVERY_R or record.get("p") != RECOVERY_P:
        return False
    try:
        salt = base64.b64decode(record["salt"], validate=True)
        expected = base64.b64decode(record["hash"], validate=True)
    except (KeyError, ValueError):
        return False
    digest = hashlib.scrypt(
        normalized.encode("utf-8"),
        salt=salt,
        n=RECOVERY_N,
        r=RECOVERY_R,
        p=RECOVERY_P,
        dklen=32,
    )
    if len(digest) != len(expected):
        return False
    return hmac.compare_digest(digest, expected)


def _empty_payload(width: int, height: int, timezone: str, recovery_code: str) -> dict:
    payload = {key: [] for key in LIST_KEYS}
    payload["screen"] = {"width": width, "height": height, "timezone": timezone}
    payload["recovery"] = _recovery_record(recovery_code)
    return payload


def _validate_payload(payload: object) -> dict:
    if not isinstance(payload, dict):
        raise UnlockError("无法打开柜子")
    for key in LIST_KEYS:
        if not isinstance(payload.get(key), list):
            raise UnlockError("无法打开柜子")
    screen = payload.get("screen")
    if not isinstance(screen, dict):
        raise UnlockError("无法打开柜子")
    try:
        _normalize_screen(screen.get("width"), screen.get("height"), screen.get("timezone"))
    except CabinetError as exc:
        raise UnlockError("无法打开柜子") from exc
    if not isinstance(payload.get("recovery"), dict):
        raise UnlockError("无法打开柜子")
    return payload


def _public_view(payload: dict) -> dict:
    screen = payload["screen"]
    view = {key: json.loads(json.dumps(payload[key])) for key in LIST_KEYS}
    view["screen"] = {
        "width": screen["width"],
        "height": screen["height"],
        "timezone": screen["timezone"],
    }
    return view


def _needs_verification() -> dict:
    return {"status": "需要二次验证"}


_CONTACT_TEXT = (
    ("phone", 40),
    ("name", 80),
    ("region", 80),
    ("email", 120),
    ("gender", 8),
    ("birthDate", 16),
    ("status", 20),
    ("platform", 8),
    ("importDate", 16),
    ("friendAddDate", 16),
    ("nextFollowUp", 16),
    ("salesperson", 40),
    ("group", 40),
    ("progress", 20),
    ("intention", 200),
    ("note", 500),
)
_CONTACT_HEADER = [
    "phone",
    "name",
    "region",
    "email",
    "gender",
    "birth_date",
    "status",
    "platform",
    "friend_platforms",
    "import_date",
    "friend_add_date",
    "next_follow_up",
    "salesperson",
    "group",
    "progress",
    "intention",
    "note",
    "closed_deal",
]
_CONTACT_HEADER_ZH = [
    "号码",
    "姓名",
    "地区",
    "邮箱",
    "性别",
    "出生日期",
    "状态",
    "平台",
    "加好友平台",
    "导入日期",
    "加好友日期",
    "下次跟进",
    "业务员",
    "分组",
    "进展",
    "意向",
    "备注",
    "是否成交",
]
_HEADER_TO_FIELD = {
    "phone": "phone",
    "号码": "phone",
    "name": "name",
    "姓名": "name",
    "region": "region",
    "地区": "region",
    "email": "email",
    "邮箱": "email",
    "gender": "gender",
    "性别": "gender",
    "birth_date": "birthDate",
    "出生日期": "birthDate",
    "status": "status",
    "状态": "status",
    "platform": "platform",
    "平台": "platform",
    "friend_platforms": "friendPlatforms",
    "加好友平台": "friendPlatforms",
    "import_date": "importDate",
    "导入日期": "importDate",
    "friend_add_date": "friendAddDate",
    "加好友日期": "friendAddDate",
    "next_follow_up": "nextFollowUp",
    "下次跟进": "nextFollowUp",
    "salesperson": "salesperson",
    "业务员": "salesperson",
    "group": "group",
    "分组": "group",
    "progress": "progress",
    "进展": "progress",
    "intention": "intention",
    "意向": "intention",
    "note": "note",
    "备注": "note",
    "closed_deal": "closedDeal",
    "是否成交": "closedDeal",
}


def _contact_key(item: dict) -> str:
    phone = item["phone"]
    if phone:
        return "p:" + phone
    return "n:" + item["name"]


def _clean_contact_text(value: object, limit: int) -> str:
    if not isinstance(value, str):
        value = "" if value is None else str(value)
    text = value.strip()
    if len(text) > limit or "\x00" in text:
        raise CabinetError("联系人字段无效")
    return text


def _clean_platforms(value: object) -> list[str]:
    if isinstance(value, list):
        parts = value
    elif isinstance(value, str):
        parts = value.replace("、", "|").replace(",", "|").split("|")
    else:
        parts = []
    result = []
    for part in parts:
        text = _clean_contact_text(part, 8)
        if text and text not in result:
            result.append(text)
    return result


def _clean_closed(value: object) -> bool:
    if isinstance(value, bool):
        return value
    if not isinstance(value, str):
        return False
    text = value.strip()
    if text in ("是", "1", "true", "True", "yes"):
        return True
    if text in ("", "否", "0", "false", "False", "no"):
        return False
    raise CabinetError("是否成交无效")


def _blank_contact() -> dict:
    item = {key: "" for key, _limit in _CONTACT_TEXT}
    item["friendPlatforms"] = []
    item["closedDeal"] = False
    return item


def _normalize_contact(raw: dict) -> dict:
    item = _blank_contact()
    for key, limit in _CONTACT_TEXT:
        item[key] = _clean_contact_text(raw.get(key, ""), limit)
    if item["gender"] and item["gender"] not in ("男", "女", "未知"):
        raise CabinetError("性别无效")
    item["friendPlatforms"] = _clean_platforms(raw.get("friendPlatforms", []))
    item["closedDeal"] = _clean_closed(raw.get("closedDeal", False))
    if not item["name"] and not item["phone"]:
        raise CabinetError("联系人缺少姓名和号码")
    if not item["name"]:
        item["name"] = item["phone"]
    return item


def _merge_contacts(existing: list, incoming: list) -> list:
    merged: list[dict] = []
    seen: dict[str, int] = {}
    for raw in list(existing) + list(incoming):
        if not isinstance(raw, dict):
            raise CabinetError("联系人记录无效")
        item = _normalize_contact(raw)
        key = _contact_key(item)
        if key in seen:
            continue
        seen[key] = len(merged)
        merged.append(item)
    return merged


def _header_fields(header: list[str]) -> list[str] | None:
    if header == ["姓名", "号码", "备注"]:
        return ["name", "phone", "note"]
    if header in (_CONTACT_HEADER, _CONTACT_HEADER_ZH):
        return [_HEADER_TO_FIELD[name] for name in header]
    if header and all(name in _HEADER_TO_FIELD for name in header):
        return [_HEADER_TO_FIELD[name] for name in header]
    return None


def _row_to_contact(fields: list[str], row: list[str]) -> dict:
    raw = _blank_contact()
    for index, field in enumerate(fields):
        cell = row[index] if index < len(row) else ""
        if field == "friendPlatforms":
            raw[field] = cell
        elif field == "closedDeal":
            raw[field] = cell
        else:
            raw[field] = cell
    return raw


def _parse_contacts_csv(text: str) -> list[dict]:
    if not isinstance(text, str):
        raise CabinetError("导入文件无效")
    reader = csv.reader(io.StringIO(text.lstrip("\ufeff")))
    try:
        header = next(reader)
    except StopIteration as exc:
        raise CabinetError("导入文件是空的") from exc
    header = [cell.strip() for cell in header]
    fields = _header_fields(header)
    if fields is None:
        raise CabinetError("表头无法对应原来的联系人字段")
    rows = []
    for row in reader:
        if not any(cell.strip() for cell in row):
            continue
        rows.append(_row_to_contact(fields, row))
    return rows


def _contacts_csv(contacts: list) -> str:
    buffer = io.StringIO()
    writer = csv.writer(buffer, lineterminator="\n")
    writer.writerow(_CONTACT_HEADER)
    for raw in contacts:
        item = _normalize_contact(raw if isinstance(raw, dict) else {})
        writer.writerow(
            [
                item["phone"],
                item["name"],
                item["region"],
                item["email"],
                item["gender"],
                item["birthDate"],
                item["status"],
                item["platform"],
                "|".join(item["friendPlatforms"]),
                item["importDate"],
                item["friendAddDate"],
                item["nextFollowUp"],
                item["salesperson"],
                item["group"],
                item["progress"],
                item["intention"],
                item["note"],
                "是" if item["closedDeal"] else "否",
            ]
        )
    return buffer.getvalue()


def _public_contacts(payload: dict) -> list:
    return _merge_contacts(payload["contacts"], [])


def _clean_api_url(url: str) -> str:
    if not isinstance(url, str):
        raise CabinetError("接口地址无效")
    text = url.strip()
    if not text or len(text) > 300 or any(char in text for char in "\n\r\x00 "):
        raise CabinetError("接口地址无效")
    parts = urlsplit(text)
    if parts.scheme not in ("https", "http") or not parts.hostname:
        raise CabinetError("接口地址无效")
    if parts.username or parts.password or parts.query or parts.fragment:
        raise CabinetError("接口地址无效")
    host = parts.hostname.lower()
    if host == "api.deepseek.com":
        if parts.scheme != "https":
            raise CabinetError("接口地址无效")
        path = parts.path.rstrip("/")
        if path in ("", "/v1"):
            path = "/chat/completions"
        if path not in ("/chat/completions", "/v1/chat/completions"):
            raise CabinetError("接口地址无效")
        return "https://api.deepseek.com" + path
    return text


def _clean_api_key(key: str) -> str:
    if not isinstance(key, str):
        raise CabinetError("接口钥匙无效")
    text = key.strip()
    if not text or len(text) > 500 or any(char in text for char in "\n\r\x00"):
        raise CabinetError("接口钥匙无效")
    return text


def _translate_body(url: str, text: str, source: str, target: str, tone: str = "") -> dict:
    语气 = f"语气用{tone}。" if tone else ""
    host = (urlsplit(url).hostname or "").lower()
    if host == "api.deepseek.com":
        return {
            "model": "deepseek-flash",
            "messages": [
                {
                    "role": "system",
                    "content": f"你只输出译文本身，不要解释。把用户给出的原文从{source}译成{target}。{语气}",
                },
                {"role": "user", "content": text},
            ],
            "thinking": {"type": "disabled"},
            "stream": False,
        }
    return {"text": text, "source": source, "target": target}


def _incoming_body(url: str, text: str, into: str) -> dict:
    ask = (
        "只返回 JSON，不要解释："
        '{"lang":"原文的语言名","translation":"译文"}。'
        f"lang 用简短中文，例如日语、英语、中文。把原文译成{into}。"
    )
    host = (urlsplit(url).hostname or "").lower()
    if host == "api.deepseek.com":
        return {
            "model": "deepseek-flash",
            "messages": [
                {"role": "system", "content": ask},
                {"role": "user", "content": text},
            ],
            "thinking": {"type": "disabled"},
            "stream": False,
        }
    return {"text": text, "target": into, "detect": True}


def _语言和译文(reply: dict) -> tuple[str, str]:
    raw = _translated_text(reply).strip()
    start = raw.find("{")
    end = raw.rfind("}")
    if start < 0 or end <= start:
        raise CabinetError("接口没有译出")
    try:
        data = json.loads(raw[start : end + 1])
    except json.JSONDecodeError as exc:
        raise CabinetError("接口没有译出") from exc
    if not isinstance(data, dict):
        raise CabinetError("接口没有译出")
    lang = data.get("lang")
    translation = data.get("translation")
    if not isinstance(lang, str) or not isinstance(translation, str):
        raise CabinetError("接口没有译出")
    translation = translation.strip()
    if not translation or len(translation) > 8000:
        raise CabinetError("接口没有译出")
    return _clean_lang(lang), translation


def _shot_prompt(target: str) -> str:
    return (
        "你是截图识字。只返回 JSON："
        '{"original":"画面上的全部原文","trans":"译文"}。'
        "original 要抄全框里看得见的字，不要抄一半，不要在单词中间截断。"
        f"trans 必须译成{target}。软件名和命令名可以保留，但后面必须加上中文说明。"
        "连写代码先按词切开再译，例如 getUserName 译成获取用户名。"
        "trans 不要和 original 完全一样。"
    )


def _译文相同(original: str, translated: str) -> bool:
    return translated.strip() == "" or translated.strip() == original.strip()


def _补译正文(url: str, original: str, target: str) -> dict:
    ask = (
        f"把下面的屏幕文字译成{target}。软件名可以保留，后面必须有中文说明。"
        "不要原样返回。只输出译文。\n"
        + original
    )
    host = (urlsplit(url).hostname or "").lower()
    if host == "api.deepseek.com":
        return {
            "model": "deepseek-flash",
            "messages": [{"role": "user", "content": ask}],
            "thinking": {"type": "disabled"},
            "stream": False,
        }
    return {"text": original, "source": "截图", "target": target}


def _shot_body(url: str, png: bytes, target: str) -> dict:
    if not isinstance(png, bytes) or not png.startswith(b"\x89PNG") or len(png) > 4_000_000:
        raise CabinetError("截图无效")
    data_url = "data:image/png;base64," + base64.b64encode(png).decode("ascii")
    prompt = _shot_prompt(target)
    host = (urlsplit(url).hostname or "").lower()
    if host == "api.deepseek.com":
        return {
            "model": "deepseek-flash",
            "messages": [
                {
                    "role": "user",
                    "content": [
                        {"type": "text", "text": prompt},
                        {"type": "image_url", "image_url": {"url": data_url}},
                    ],
                }
            ],
            "thinking": {"type": "disabled"},
            "stream": False,
        }
    return {"target": target, "image": data_url}


def _shot_fields(reply: dict) -> tuple[str, str]:
    if not isinstance(reply, dict):
        raise CabinetError("接口没有译出")
    if isinstance(reply.get("original"), str) or isinstance(reply.get("trans"), str):
        original = reply.get("original") if isinstance(reply.get("original"), str) else ""
        trans = reply.get("trans") if isinstance(reply.get("trans"), str) else ""
    else:
        raw = _translated_text(reply).strip()
        start = raw.find("{")
        end = raw.rfind("}")
        if start < 0 or end <= start:
            raise CabinetError("接口没有译出")
        try:
            parsed = json.loads(raw[start : end + 1])
        except json.JSONDecodeError as exc:
            raise CabinetError("接口没有译出") from exc
        if not isinstance(parsed, dict):
            raise CabinetError("接口没有译出")
        original = parsed.get("original") if isinstance(parsed.get("original"), str) else ""
        trans = parsed.get("trans") if isinstance(parsed.get("trans"), str) else ""
    original = original.strip()
    trans = trans.strip()
    if not original and not trans:
        raise CabinetError("接口没有译出")
    if len(original) > 8000 or len(trans) > 8000:
        raise CabinetError("接口没有译出")
    return original, trans


def _clean_label(value: str, empty: str, limit: int) -> str:
    if not isinstance(value, str):
        raise CabinetError(empty)
    text = value.strip()
    if not text or len(text) > limit or any(char in text for char in "\r\x00"):
        raise CabinetError(empty)
    return text


def _clean_people(value: str) -> list[str]:
    if not isinstance(value, str):
        raise CabinetError("参与人无效")
    raw = value.replace("，", ",").replace("\n", ",").replace(" ", ",")
    people: list[str] = []
    for part in raw.split(","):
        name = part.strip()
        if not name:
            continue
        if len(name) > 40 or any(char in name for char in "\r\x00"):
            raise CabinetError("参与人无效")
        if name not in people:
            people.append(name)
    if not people or len(people) > 20:
        raise CabinetError("参与人无效")
    return people


_DEFAULT_PERSONAS = (
    {"name": "如实翻译", "note": "只翻译对方已经说过的话，不添加劝说。"},
    {"name": "简短礼貌", "note": "用简短礼貌的句子回复已经在对话里的人。"},
)


def _public_personas(payload: dict) -> list[dict]:
    rows = []
    for item in payload.get("personas", []):
        if not isinstance(item, dict):
            continue
        name = item.get("name")
        note = item.get("note")
        if isinstance(name, str) and isinstance(note, str):
            rows.append({"name": name, "note": note})
    return rows


def _public_messages(chat: dict) -> list[dict]:
    rows = []
    for item in chat.get("messages", []):
        if not isinstance(item, dict):
            continue
        who = item.get("who")
        text = item.get("text")
        if isinstance(who, str) and isinstance(text, str):
            row = {
                "time": item.get("time") if isinstance(item.get("time"), str) else "",
                "who": who,
                "text": text,
            }
            for key in ("translation", "lang", "into"):
                value = item.get(key)
                if isinstance(value, str) and value:
                    row[key] = value
            rows.append(row)
    return rows[-30:]


def _public_chat(chat: dict) -> dict:
    people = chat.get("people") if isinstance(chat.get("people"), list) else []
    return {
        "id": chat.get("id") if isinstance(chat.get("id"), str) else "",
        "title": chat.get("title") if isinstance(chat.get("title"), str) else "",
        "people": [name for name in people if isinstance(name, str)],
        "messages": _public_messages(chat),
    }


def _chat_summary(chat: dict) -> dict:
    shown = _public_chat(chat)
    return {"id": shown["id"], "title": shown["title"], "people": shown["people"]}


def _对方刚才的语言(chat: dict) -> str:
    messages = chat.get("messages")
    if not isinstance(messages, list):
        return ""
    for item in reversed(messages):
        if not isinstance(item, dict) or item.get("who") == "我":
            continue
        lang = item.get("lang")
        if isinstance(lang, str) and lang.strip():
            return lang.strip()
    return ""


def _find_chat(payload: dict, chat_id: str) -> dict:
    for chat in payload.get("chats", []):
        if isinstance(chat, dict) and chat.get("id") == chat_id:
            return chat
    raise CabinetError("没有这场对话")


def _compress_body(url: str, older: str) -> dict:
    ask = "把下面对话压成一段短记，不超过400字，只留事实和未完事项。不要写回复。\n" + older
    host = (urlsplit(url).hostname or "").lower()
    if host == "api.deepseek.com":
        return {
            "model": "deepseek-flash",
            "messages": [{"role": "user", "content": ask}],
            "thinking": {"type": "disabled"},
            "stream": False,
        }
    return {"text": older, "target": "短记"}


def _reply_body(url: str, persona_note: str, target: str, to_person: str, transcript: str) -> dict:
    ask = (
        f"人设说明：{persona_note}\n"
        f"只回复已经在对话里的{to_person}。用{target}写下一句。"
        "不要提到对话以外的人。只输出回复。\n"
        f"对话：\n{transcript}"
    )
    host = (urlsplit(url).hostname or "").lower()
    if host == "api.deepseek.com":
        return {
            "model": "deepseek-flash",
            "messages": [{"role": "user", "content": ask}],
            "thinking": {"type": "disabled"},
            "stream": False,
        }
    return {"text": transcript, "target": target, "to": to_person}


def _translated_text(reply: dict) -> str:
    direct = reply.get("translation")
    if isinstance(direct, str):
        return direct
    choices = reply.get("choices")
    if isinstance(choices, list) and choices and isinstance(choices[0], dict):
        message = choices[0].get("message")
        if isinstance(message, dict) and isinstance(message.get("content"), str):
            return message["content"]
    raise CabinetError("接口没有译出")


def _clean_lang(value: str) -> str:
    if not isinstance(value, str):
        raise CabinetError("语言无效")
    text = value.strip()
    if not text or len(text) > 20 or any(char in text for char in "\n\r\x00"):
        raise CabinetError("语言无效")
    return text


def _clean_source_text(text: str) -> str:
    if not isinstance(text, str):
        raise CabinetError("原文无效")
    body = text.strip()
    if not body or len(body) > 4000:
        raise CabinetError("原文无效")
    return body


def _api_public(payload: dict) -> dict:
    raw = payload.get("translate_api")
    url = ""
    has_key = False
    if isinstance(raw, dict):
        if isinstance(raw.get("url"), str):
            url = raw["url"]
        key = raw.get("key")
        has_key = isinstance(key, str) and key != ""
    return {"url": url, "has_key": has_key}


def _public_history(payload: dict) -> list:
    rows = []
    for item in payload.get("translations", []):
        if not isinstance(item, dict):
            continue
        text = item.get("text")
        translation = item.get("translation")
        if not isinstance(text, str) or not isinstance(translation, str):
            continue
        rows.append(
            {
                "time": item.get("time") if isinstance(item.get("time"), str) else "",
                "source": item.get("source") if isinstance(item.get("source"), str) else "",
                "target": item.get("target") if isinstance(item.get("target"), str) else "",
                "text": text,
                "translation": translation,
            }
        )
    return rows[-20:]


class _拒绝跳转(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        raise CabinetError("接口没有译出")


def _post_translate(url: str, key: str, body: dict) -> dict:
    data = json.dumps(body, ensure_ascii=False).encode("utf-8")
    request = urllib.request.Request(
        url,
        data=data,
        method="POST",
        headers={
            "Content-Type": "application/json",
            "Accept": "application/json",
            "Authorization": "Bearer " + key,
        },
    )
    opener = urllib.request.build_opener(_拒绝跳转)
    try:
        with opener.open(request, timeout=20) as response:
            raw = response.read(64 * 1024 + 1)
    except CabinetError:
        raise
    except (urllib.error.URLError, TimeoutError, OSError) as exc:
        raise CabinetError("接口没有译出") from exc
    if len(raw) > 64 * 1024:
        raise CabinetError("接口没有译出")
    try:
        parsed = json.loads(raw.decode("utf-8"))
    except (UnicodeError, json.JSONDecodeError) as exc:
        raise CabinetError("接口没有译出") from exc
    if not isinstance(parsed, dict):
        raise CabinetError("接口没有译出")
    return parsed


def _append_audit(payload: dict, action: str, count: int) -> None:
    payload["audit"].append(
        {
            "time": datetime.now().astimezone().isoformat(timespec="seconds"),
            "action": action,
            "count": count,
        }
    )


def _atomic_write(path: Path, data: bytes) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    temporary = path.with_name(path.name + ".tmp")
    fd = os.open(temporary, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
    try:
        with os.fdopen(fd, "wb") as handle:
            handle.write(data)
            handle.flush()
            os.fsync(handle.fileno())
    except Exception:
        try:
            temporary.unlink()
        except OSError:
            pass
        raise
    os.replace(temporary, path)
    os.chmod(path, 0o600)


class Cabinet:
    def __init__(self, path: str | Path, machine_id: str | None = None) -> None:
        self.path = Path(path)
        if machine_id is None:
            self.machine_id = read_system_machine_id()
        else:
            self.machine_id = _clean_machine_id(machine_id)

    def initialize(self, passphrase: str, width: int, height: int, timezone: str) -> str:
        if self.path.exists():
            raise CabinetError("柜子文件已存在")
        width, height, timezone = _normalize_screen(width, height, timezone)
        recovery_code = _generate_recovery_code()
        payload = _empty_payload(width, height, timezone, recovery_code)
        self._write(passphrase, payload)
        return recovery_code

    def add_contact(
        self,
        passphrase: str,
        width: int,
        height: int,
        timezone: str,
        name: str,
        note: str = "",
        recovery_code: str | None = None,
    ) -> dict:
        if not isinstance(name, str) or not name.strip():
            raise CabinetError("联系人姓名不能为空")
        if not isinstance(note, str):
            raise CabinetError("联系人备注无效")
        gated = self._gate(passphrase, width, height, timezone, recovery_code)
        if gated is None:
            return _needs_verification()
        payload = gated
        payload["contacts"] = _merge_contacts(
            payload["contacts"],
            [{"name": name.strip(), "phone": "", "note": note.strip()}],
        )
        self._write(passphrase, payload)
        return {"status": "已放入"}

    def close(self, passphrase: str) -> dict:
        payload = self._read(passphrase)
        self._write(passphrase, payload)
        return {"status": "已关上"}

    def import_csv(
        self,
        passphrase: str,
        width: int,
        height: int,
        timezone: str,
        text: str,
        recovery_code: str | None = None,
    ) -> dict:
        incoming = _parse_contacts_csv(text)
        unique = _merge_contacts([], incoming)
        gated = self._gate(passphrase, width, height, timezone, recovery_code)
        if gated is None:
            return _needs_verification()
        gated["contacts"] = _merge_contacts(gated["contacts"], unique)
        _append_audit(gated, "导入", len(unique))
        self._write(passphrase, gated)
        return {"status": "已导入", "count": len(unique), "contacts": _public_contacts(gated)}

    def export_csv(
        self,
        passphrase: str,
        width: int,
        height: int,
        timezone: str,
        recovery_code: str | None = None,
    ) -> dict:
        gated = self._gate(passphrase, width, height, timezone, recovery_code)
        if gated is None:
            return _needs_verification()
        contacts = _public_contacts(gated)
        text = _contacts_csv(contacts)
        _append_audit(gated, "导出", len(contacts))
        self._write(passphrase, gated)
        return {"status": "已导出", "count": len(contacts), "csv": text, "contacts": contacts}

    def read_translate(
        self,
        passphrase: str,
        width: int,
        height: int,
        timezone: str,
        recovery_code: str | None = None,
    ) -> dict:
        gated = self._gate(passphrase, width, height, timezone, recovery_code)
        if gated is None:
            return _needs_verification()
        shown = _api_public(gated)
        return {
            "status": "已读取",
            "url": shown["url"],
            "has_key": shown["has_key"],
            "history": _public_history(gated),
        }

    def save_translate_api(
        self,
        passphrase: str,
        width: int,
        height: int,
        timezone: str,
        url: str,
        key: str,
        recovery_code: str | None = None,
    ) -> dict:
        url = _clean_api_url(url)
        key = _clean_api_key(key)
        gated = self._gate(passphrase, width, height, timezone, recovery_code)
        if gated is None:
            return _needs_verification()
        gated["translate_api"] = {"url": url, "key": key}
        _append_audit(gated, "保存接口", 1)
        self._write(passphrase, gated)
        return {"status": "已保存", "url": url, "has_key": True, "history": _public_history(gated)}

    def translate(
        self,
        passphrase: str,
        width: int,
        height: int,
        timezone: str,
        text: str,
        source: str,
        target: str,
        recovery_code: str | None = None,
        poster=None,
        remember: bool = True,
        tone: str = "",
    ) -> dict:
        text = _clean_source_text(text)
        source = _clean_lang(source)
        target = _clean_lang(target)
        gated = self._gate(passphrase, width, height, timezone, recovery_code)
        if gated is None:
            return _needs_verification()
        shown = _api_public(gated)
        raw = gated.get("translate_api")
        if not shown["has_key"] or not isinstance(raw, dict):
            raise CabinetError("还没有填写接口")
        语气 = tone.strip() if isinstance(tone, str) else ""
        if len(语气) > 20:
            语气 = ""
        body = _translate_body(raw["url"], text, source, target, 语气)
        send = poster or _post_translate
        reply = send(raw["url"], raw["key"], body)
        if not isinstance(reply, dict):
            raise CabinetError("接口没有译出")
        translated = _translated_text(reply)
        if not isinstance(translated, str) or not translated.strip() or len(translated) > 8000:
            raise CabinetError("接口没有译出")
        translated = translated.strip()
        if not remember:
            return {
                "status": "已翻译",
                "url": shown["url"],
                "has_key": True,
                "translation": translated,
            }
        gated["translations"].append(
            {
                "time": datetime.now().astimezone().isoformat(timespec="seconds"),
                "source": source,
                "target": target,
                "text": text,
                "translation": translated,
            }
        )
        _append_audit(gated, "翻译", 1)
        self._write(passphrase, gated)
        return {
            "status": "已翻译",
            "url": shown["url"],
            "has_key": True,
            "translation": translated,
            "history": _public_history(gated),
        }

    def translate_image(
        self,
        passphrase: str,
        width: int,
        height: int,
        timezone: str,
        png: bytes,
        target: str,
        recovery_code: str | None = None,
        poster=None,
        remember: bool = True,
    ) -> dict:
        target = _clean_lang(target)
        gated = self._gate(passphrase, width, height, timezone, recovery_code)
        if gated is None:
            return _needs_verification()
        shown = _api_public(gated)
        raw = gated.get("translate_api")
        if not shown["has_key"] or not isinstance(raw, dict):
            raise CabinetError("还没有填写接口")
        body = _shot_body(raw["url"], png, target)
        send = poster or _post_translate
        reply = send(raw["url"], raw["key"], body)
        original, translated = _shot_fields(reply)
        if original and _译文相同(original, translated):
            again = send(raw["url"], raw["key"], _补译正文(raw["url"], original, target))
            follow = _translated_text(again).strip()
            if follow and follow != original and len(follow) <= 8000:
                translated = follow
        if not remember:
            return {
                "status": "已翻译",
                "url": shown["url"],
                "has_key": True,
                "原文": original,
                "translation": translated,
            }
        gated["translations"].append(
            {
                "time": datetime.now().astimezone().isoformat(timespec="seconds"),
                "source": "截图",
                "target": target,
                "text": original,
                "translation": translated,
            }
        )
        _append_audit(gated, "截图翻译", 1)
        self._write(passphrase, gated)
        return {
            "status": "已翻译",
            "url": shown["url"],
            "has_key": True,
            "原文": original,
            "translation": translated,
            "history": _public_history(gated),
        }

    def read_studio(
        self,
        passphrase: str,
        width: int,
        height: int,
        timezone: str,
        recovery_code: str | None = None,
    ) -> dict:
        gated = self._gate(passphrase, width, height, timezone, recovery_code)
        if gated is None:
            return _needs_verification()
        if not gated["personas"]:
            gated["personas"] = [dict(item) for item in _DEFAULT_PERSONAS]
            _append_audit(gated, "放入预设", len(gated["personas"]))
            self._write(passphrase, gated)
        return {
            "status": "已读取",
            "personas": _public_personas(gated),
            "chats": [_chat_summary(chat) for chat in gated["chats"] if isinstance(chat, dict)],
        }

    def add_persona(
        self,
        passphrase: str,
        width: int,
        height: int,
        timezone: str,
        name: str,
        note: str,
        recovery_code: str | None = None,
    ) -> dict:
        name = _clean_label(name, "人设名称无效", 40)
        note = _clean_label(note, "人设说明无效", 500)
        gated = self._gate(passphrase, width, height, timezone, recovery_code)
        if gated is None:
            return _needs_verification()
        if not gated["personas"]:
            gated["personas"] = [dict(item) for item in _DEFAULT_PERSONAS]
        if any(isinstance(item, dict) and item.get("name") == name for item in gated["personas"]):
            raise CabinetError("已经有这个人设")
        gated["personas"].append({"name": name, "note": note})
        _append_audit(gated, "新增人设", 1)
        self._write(passphrase, gated)
        return {"status": "已新增", "personas": _public_personas(gated)}

    def search_chats(
        self,
        passphrase: str,
        width: int,
        height: int,
        timezone: str,
        query: str,
        recovery_code: str | None = None,
    ) -> dict:
        if not isinstance(query, str) or len(query) > 100:
            raise CabinetError("搜索词无效")
        needle = query.strip().casefold()
        gated = self._gate(passphrase, width, height, timezone, recovery_code)
        if gated is None:
            return _needs_verification()
        found = []
        for chat in gated["chats"]:
            if not isinstance(chat, dict):
                continue
            shown = _public_chat(chat)
            blob = " ".join(
                [
                    shown["title"],
                    *shown["people"],
                    *(item["text"] for item in shown["messages"]),
                    *(item["translation"] for item in shown["messages"] if item.get("translation")),
                ]
            )
            if needle and needle not in blob.casefold():
                continue
            found.append(_chat_summary(chat))
        return {"status": "已搜索", "chats": found, "personas": _public_personas(gated)}

    def add_chat(
        self,
        passphrase: str,
        width: int,
        height: int,
        timezone: str,
        title: str,
        people: str,
        recovery_code: str | None = None,
    ) -> dict:
        title = _clean_label(title, "对话标题无效", 40)
        names = _clean_people(people)
        gated = self._gate(passphrase, width, height, timezone, recovery_code)
        if gated is None:
            return _needs_verification()
        chat = {
            "id": secrets.token_hex(8),
            "title": title,
            "people": names,
            "messages": [],
        }
        gated["chats"].append(chat)
        _append_audit(gated, "新建对话", 1)
        self._write(passphrase, gated)
        return {"status": "已新建", "chat": _public_chat(chat), "chats": [_chat_summary(item) for item in gated["chats"] if isinstance(item, dict)]}

    def remember_peer(
        self,
        passphrase: str,
        width: int,
        height: int,
        timezone: str,
        title: str,
        peer: str,
        lines: list,
        recovery_code: str | None = None,
    ) -> dict:
        title = _clean_label(title, "对话标题无效", 40)
        peer = _clean_label(peer, "对话对象无效", 80)
        if not isinstance(lines, list):
            raise CabinetError("这场对话没有字")
        gated = self._gate(passphrase, width, height, timezone, recovery_code)
        if gated is None:
            return _needs_verification()
        chat = next(
            (item for item in gated["chats"] if isinstance(item, dict) and item.get("peer") == peer),
            None,
        )
        if chat is None:
            chat = {
                "id": secrets.token_hex(8),
                "title": title,
                "peer": peer,
                "people": [title],
                "messages": [],
            }
            gated["chats"].append(chat)
            _append_audit(gated, "对上对话", 1)
        已有 = chat.setdefault("messages", [])
        见过 = {
            item.get("ref")
            for item in 已有
            if isinstance(item, dict) and isinstance(item.get("ref"), str)
        }
        新增 = 0
        for item in lines[-80:]:
            if not isinstance(item, dict):
                continue
            ref = item.get("ref")
            text = item.get("text")
            who = item.get("who")
            if not isinstance(ref, str) or not ref.strip() or len(ref) > 180:
                continue
            if ref in 见过:
                continue
            if who not in ("我", title) or not isinstance(text, str):
                continue
            text = text.strip()
            if not text or len(text) > 4000:
                continue
            已有.append({
                "time": datetime.now().astimezone().isoformat(timespec="seconds"),
                "who": who,
                "text": text,
                "ref": ref,
            })
            见过.add(ref)
            新增 += 1
        丢掉译文 = len(已有) > 30
        if 丢掉译文:
            del 已有[:-30]
            chat.pop("summary", None)
            chat.pop("summary_upto", None)
        chat["seen"] = datetime.now().astimezone().isoformat(timespec="seconds")
        同行 = [item for item in gated["chats"] if isinstance(item, dict) and item.get("peer")]
        if len(同行) > 20:
            同行.sort(key=lambda item: item.get("seen") if isinstance(item.get("seen"), str) else "")
            for 旧 in 同行[:-20]:
                gated["chats"].remove(旧)
        if 新增 or 丢掉译文 or len(同行) > 20:
            self._write(passphrase, gated)
        return {
            "status": "已对上这场对话，只留在本机。",
            "chat": _public_chat(chat),
            "新增": 新增,
        }

    def recent_peers(
        self,
        passphrase: str,
        width: int,
        height: int,
        timezone: str,
        recovery_code: str | None = None,
    ) -> dict:
        gated = self._gate(passphrase, width, height, timezone, recovery_code)
        if gated is None:
            return _needs_verification()
        行 = []
        for chat in gated["chats"]:
            if not isinstance(chat, dict):
                continue
            peer = chat.get("peer") if isinstance(chat.get("peer"), str) else ""
            if not peer:
                continue
            来源 = "电报" if peer.startswith("tg:") else "WhatsApp"
            行.append({
                "id": chat.get("id") if isinstance(chat.get("id"), str) else "",
                "title": chat.get("title") if isinstance(chat.get("title"), str) else "",
                "source": 来源,
                "seen": chat.get("seen") if isinstance(chat.get("seen"), str) else "",
            })
        行.sort(key=lambda item: item["seen"], reverse=True)
        return {"status": "已列出最近对话。只在本机。", "chats": 行[:20]}

    def peer_target(
        self,
        passphrase: str,
        width: int,
        height: int,
        timezone: str,
        chat_id: str,
        recovery_code: str | None = None,
    ) -> dict:
        gated = self._gate(passphrase, width, height, timezone, recovery_code)
        if gated is None:
            return _needs_verification()
        chat = _find_chat(gated, chat_id)
        peer = chat.get("peer") if isinstance(chat.get("peer"), str) else ""
        if not peer:
            raise CabinetError("这场不在最近对话里")
        return {
            "status": "已找到",
            "title": chat.get("title") if isinstance(chat.get("title"), str) else "",
            "peer": peer,
        }

    def recent_audit(
        self,
        passphrase: str,
        width: int,
        height: int,
        timezone: str,
        recovery_code: str | None = None,
    ) -> dict:
        gated = self._gate(passphrase, width, height, timezone, recovery_code)
        if gated is None:
            return _needs_verification()
        行 = []
        for item in gated.get("audit", [])[-20:]:
            if not isinstance(item, dict):
                continue
            行.append({
                "time": item.get("time") if isinstance(item.get("time"), str) else "",
                "action": item.get("action") if isinstance(item.get("action"), str) else "",
                "count": item.get("count") if isinstance(item.get("count"), int) else 0,
            })
        return {"status": "记录只在本机。", "audit": 行}

    def security_status(
        self,
        passphrase: str,
        width: int,
        height: int,
        timezone: str,
        recovery_code: str | None = None,
    ) -> dict:
        gated = self._gate(passphrase, width, height, timezone, recovery_code)
        if gated is None:
            return _needs_verification()
        screen = gated.get("screen") if isinstance(gated.get("screen"), dict) else {}
        宽 = screen.get("width") if isinstance(screen.get("width"), int) else 0
        高 = screen.get("height") if isinstance(screen.get("height"), int) else 0
        时区 = screen.get("timezone") if isinstance(screen.get("timezone"), str) else ""
        return {
            "status": "只保护本软件自己的数据。",
            "lines": [
                "柜子已加密。拷到别的电脑，帐号和聊天打不开。",
                f"开柜时记下的屏幕是 {宽}×{高}，时区 {时区}。变了要先填恢复码。",
                "口令、恢复码和聊天原文不在这个列表里。",
                "软件不对额外端口听候，也不把本机端口映射出去。",
            ],
        }

    def export_backup(
        self,
        passphrase: str,
        width: int,
        height: int,
        timezone: str,
        destination: str,
        recovery_code: str | None = None,
    ) -> dict:
        if not isinstance(destination, str) or not destination.strip():
            raise CabinetError("备份位置无效")
        目标 = Path(destination)
        if not 目标.is_absolute():
            raise CabinetError("备份位置无效")
        if 目标.resolve() == self.path.resolve():
            raise CabinetError("不能备份到柜子自己身上")
        gated = self._gate(passphrase, width, height, timezone, recovery_code)
        if gated is None:
            return _needs_verification()
        if not _recovery_matches(gated, recovery_code):
            raise CabinetError("备份码不对")
        目标.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(self.path, 目标)
        os.chmod(目标, 0o600)
        _append_audit(gated, "备份", 1)
        self._write(passphrase, gated)
        return {"status": "已备份到你选的位置。仍是加密文件，没有上传。"}

    def add_line(
        self,
        passphrase: str,
        width: int,
        height: int,
        timezone: str,
        chat_id: str,
        who: str,
        text: str,
        recovery_code: str | None = None,
        mine_lang: str | None = None,
        their_lang: str | None = None,
        poster=None,
    ) -> dict:
        who = _clean_label(who, "说话人无效", 40)
        text = _clean_label(text, "这句话无效", 4000)
        gated = self._gate(passphrase, width, height, timezone, recovery_code)
        if gated is None:
            return _needs_verification()
        chat = _find_chat(gated, chat_id)
        people = chat.get("people") if isinstance(chat.get("people"), list) else []
        if who != "我" and who not in people:
            可记 = ["我"] + [name for name in people if isinstance(name, str) and name != "我"]
            raise CabinetError("这个人不在这场对话里。这场可以记的人是：" + "、".join(可记))
        message = {
            "time": datetime.now().astimezone().isoformat(timespec="seconds"),
            "who": who,
            "text": text,
        }
        status = "已记下"
        if mine_lang is not None:
            mine_lang = _clean_lang(mine_lang)
            shown = _api_public(gated)
            raw = gated.get("translate_api")
            if not shown["has_key"] or not isinstance(raw, dict):
                raise CabinetError("还没有填写接口")
            send = poster or _post_translate
            if who == "我":
                chosen = their_lang.strip() if isinstance(their_lang, str) else ""
                if chosen in ("", "默认"):
                    chosen = _对方刚才的语言(chat)
                    if not chosen:
                        raise CabinetError("还不知道对方用什么语言。请先记下对方的话，或填写发给对方的语言。")
                else:
                    chosen = _clean_lang(chosen)
                reply = send(raw["url"], raw["key"], _translate_body(raw["url"], text, "自动", chosen))
                translated = _translated_text(reply).strip()
                if not translated or len(translated) > 8000:
                    raise CabinetError("接口没有译出")
                message["lang"] = mine_lang
                message["into"] = chosen
                message["translation"] = translated
                status = f"已记下。发给对方用的是{chosen}。"
                history_source = "自动"
                history_target = chosen
            else:
                reply = send(raw["url"], raw["key"], _incoming_body(raw["url"], text, mine_lang))
                lang, translated = _语言和译文(reply)
                message["lang"] = lang
                message["into"] = mine_lang
                message["translation"] = translated
                status = f"已记下，并译成{mine_lang}。"
                history_source = lang
                history_target = mine_lang
            gated["translations"].append(
                {
                    "time": message["time"],
                    "source": history_source,
                    "target": history_target,
                    "text": text,
                    "translation": translated,
                }
            )
            _append_audit(gated, "对话翻译", 1)
        chat.setdefault("messages", []).append(message)
        self._write(passphrase, gated)
        return {
            "status": status,
            "chat": _public_chat(chat),
            "对方语言": _对方刚才的语言(chat),
        }

    def auto_reply(
        self,
        passphrase: str,
        width: int,
        height: int,
        timezone: str,
        chat_id: str,
        to_person: str,
        persona_name: str,
        target: str,
        recovery_code: str | None = None,
        poster=None,
        compress: bool = False,
    ) -> dict:
        to_person = _clean_label(to_person, "回复对象无效", 40)
        persona_name = _clean_label(persona_name, "人设名称无效", 40)
        if not isinstance(target, str) or len(target) > 20:
            raise CabinetError("语言无效")
        gated = self._gate(passphrase, width, height, timezone, recovery_code)
        if gated is None:
            return _needs_verification()
        chat = _find_chat(gated, chat_id)
        people = chat.get("people") if isinstance(chat.get("people"), list) else []
        if to_person not in people:
            可回 = [name for name in people if isinstance(name, str)]
            raise CabinetError("这个人不在这场对话里。自动回复只能写给：" + ("、".join(可回) or "（没有）"))
        persona = next(
            (item for item in _public_personas(gated) if item["name"] == persona_name),
            None,
        )
        if persona is None:
            raise CabinetError("没有这个人设")
        shown = _api_public(gated)
        raw = gated.get("translate_api")
        if not shown["has_key"] or not isinstance(raw, dict):
            raise CabinetError("还没有填写接口")
        chosen = target.strip()
        if chosen in ("", "默认"):
            chosen = _对方刚才的语言(chat)
            if not chosen:
                raise CabinetError("还不知道对方用什么语言。请先记下对方的话，或填写发给对方的语言。")
        else:
            chosen = _clean_lang(chosen)
        target = chosen
        全部 = chat.get("messages") if isinstance(chat.get("messages"), list) else []
        lines = [
            f"{item['who']}: {item['text']}"
            for item in 全部
            if isinstance(item, dict) and isinstance(item.get("who"), str) and isinstance(item.get("text"), str)
        ]
        保留 = 8
        if compress and len(lines) > 保留:
            旧行 = lines[:-保留]
            已压 = chat.get("summary_upto") if isinstance(chat.get("summary_upto"), int) else 0
            短记 = chat.get("summary") if isinstance(chat.get("summary"), str) else ""
            if 已压 < len(旧行):
                if 短记 and 已压 > 0:
                    材料 = "已有短记：\n" + 短记 + "\n新增：\n" + "\n".join(旧行[已压:])
                else:
                    材料 = "\n".join(旧行)
                send = poster or _post_translate
                压出 = send(raw["url"], raw["key"], _compress_body(raw["url"], 材料[-8000:]))
                短记 = _translated_text(压出).strip()[:800]
                if not 短记:
                    raise CabinetError("接口没有压出短记")
                chat["summary"] = 短记
                chat["summary_upto"] = len(旧行)
            transcript = "更早的短记：\n" + 短记 + "\n最近：\n" + "\n".join(lines[-保留:])
        else:
            transcript = "\n".join(lines)[-12000:]
        body = _reply_body(raw["url"], persona["note"], target, to_person, transcript)
        send = poster or _post_translate
        reply = send(raw["url"], raw["key"], body)
        text = _translated_text(reply).strip()
        if not text or len(text) > 4000:
            raise CabinetError("接口没有写出回复")
        chat.setdefault("messages", []).append(
            {
                "time": datetime.now().astimezone().isoformat(timespec="seconds"),
                "who": "我",
                "text": text,
                "into": target,
            }
        )
        _append_audit(gated, "自动回复", 1)
        self._write(passphrase, gated)
        return {
            "status": f"已写入这场对话，没有发给对话以外的人。发给对方用的是{target}。",
            "chat": _public_chat(chat),
            "personas": _public_personas(gated),
            "对方语言": _对方刚才的语言(chat),
        }

    def open_chat(
        self,
        passphrase: str,
        width: int,
        height: int,
        timezone: str,
        chat_id: str,
        recovery_code: str | None = None,
    ) -> dict:
        if not isinstance(chat_id, str) or not chat_id.strip():
            raise CabinetError("没有这场对话")
        gated = self._gate(passphrase, width, height, timezone, recovery_code)
        if gated is None:
            return _needs_verification()
        chat = _find_chat(gated, chat_id)
        return {
            "status": "已打开",
            "chat": _public_chat(chat),
            "chats": [_chat_summary(item) for item in gated["chats"] if isinstance(item, dict)],
            "personas": _public_personas(gated),
            "对方语言": _对方刚才的语言(chat),
        }

    def open(
        self,
        passphrase: str,
        width: int,
        height: int,
        timezone: str,
        recovery_code: str | None = None,
    ) -> dict:
        gated = self._gate(passphrase, width, height, timezone, recovery_code)
        if gated is None:
            return _needs_verification()
        return _public_view(gated)

    def _gate(
        self,
        passphrase: str,
        width: int,
        height: int,
        timezone: str,
        recovery_code: str | None,
    ) -> dict | None:
        width, height, timezone = _normalize_screen(width, height, timezone)
        payload = self._read(passphrase)
        screen = payload["screen"]
        same = (
            screen["width"] == width
            and screen["height"] == height
            and screen["timezone"] == timezone
        )
        if same:
            return payload
        if not _recovery_matches(payload, recovery_code):
            return None
        payload["screen"] = {"width": width, "height": height, "timezone": timezone}
        self._write(passphrase, payload)
        return payload

    def _read(self, passphrase: str) -> dict:
        if not self.path.is_file():
            raise CabinetError("柜子文件不存在")
        size = self.path.stat().st_size
        if size > _MAX_FILE_BYTES or size < len(MAGIC) + 2:
            raise UnlockError("无法打开柜子")
        raw = self.path.read_bytes()
        if not raw.startswith(MAGIC):
            raise UnlockError("无法打开柜子")
        try:
            envelope = json.loads(raw[len(MAGIC) :].decode("ascii"))
            if not isinstance(envelope, dict) or envelope.get("v") != 1:
                raise UnlockError("无法打开柜子")
            if envelope.get("kdf") != "pbkdf2-sha256" or envelope.get("iterations") != ITERATIONS:
                raise UnlockError("无法打开柜子")
            salt = base64.b64decode(envelope["salt"], validate=True)
            nonce = base64.b64decode(envelope["nonce"], validate=True)
            ciphertext = base64.b64decode(envelope["ciphertext"], validate=True)
            if len(salt) < 16 or len(nonce) != 12:
                raise UnlockError("无法打开柜子")
            key = _derive_key(passphrase, self.machine_id, salt)
            plaintext = AESGCM(key).decrypt(nonce, ciphertext, AAD)
            payload = json.loads(plaintext.decode("utf-8"))
        except UnlockError:
            raise
        except (InvalidTag, KeyError, ValueError, UnicodeError):
            raise UnlockError("无法打开柜子") from None
        return _validate_payload(payload)

    def _write(self, passphrase: str, payload: dict) -> None:
        salt = secrets.token_bytes(16)
        nonce = secrets.token_bytes(12)
        key = _derive_key(passphrase, self.machine_id, salt)
        body = json.dumps(payload, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
        ciphertext = AESGCM(key).encrypt(nonce, body, AAD)
        envelope = {
            "v": 1,
            "kdf": "pbkdf2-sha256",
            "iterations": ITERATIONS,
            "salt": base64.b64encode(salt).decode("ascii"),
            "nonce": base64.b64encode(nonce).decode("ascii"),
            "ciphertext": base64.b64encode(ciphertext).decode("ascii"),
        }
        encoded = json.dumps(envelope, ensure_ascii=True, separators=(",", ":"), sort_keys=True)
        _atomic_write(self.path, MAGIC + encoded.encode("ascii"))
