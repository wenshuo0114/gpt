"""Telegram 官方 API 同步（MTProto / Telethon）

为什么用 API：只有 API 才能拿到**完整好友列表 + 每个会话的历史聊天 + 实时消息**，
不依赖网页窗口开着，也能多账号同时在线。

用法（在 win 目录下）：
    python telegram同步.py 填凭据 12345678 abcdef0123456789abcdef0123456789
    python telegram同步.py 登录 +8613800138000
    python telegram同步.py 同步
    python telegram同步.py 看库

配置/数据都在 win\\数据\\：
    telegram.json    api_id / api_hash
    telegram-<账号>.session
    telegram.db      会话与消息（SQLite）
"""

from __future__ import annotations

import asyncio
import json
import sqlite3
import sys
from pathlib import Path

目录 = Path(__file__).resolve().parent
数据目录 = 目录 / "数据"
配置文件 = 数据目录 / "telegram.json"
库文件 = 数据目录 / "telegram.db"

数据目录.mkdir(exist_ok=True)


def 读配置() -> dict:
    try:
        return json.loads(配置文件.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {}


def 写配置(数据: dict) -> None:
    配置文件.write_text(json.dumps(数据, ensure_ascii=False, indent=2), encoding="utf-8")


def 建库() -> sqlite3.Connection:
    连接 = sqlite3.connect(库文件)
    连接.execute(
        """CREATE TABLE IF NOT EXISTS chats(
            chat_id INTEGER PRIMARY KEY, 名字 TEXT, 类型 TEXT, 未读 INTEGER DEFAULT 0)"""
    )
    连接.execute(
        """CREATE TABLE IF NOT EXISTS messages(
            chat_id INTEGER, msg_id INTEGER, 时间 TEXT, 我方 INTEGER, 文本 TEXT,
            PRIMARY KEY(chat_id, msg_id))"""
    )
    连接.commit()
    return 连接


def _客户端(会话名: str):
    from telethon import TelegramClient

    配置 = 读配置()
    if not 配置.get("api_id") or not 配置.get("api_hash"):
        raise SystemExit("还没填 api_id / api_hash，先执行：python telegram同步.py 填凭据 <api_id> <api_hash>")
    return TelegramClient(str(数据目录 / f"telegram-{会话名}.session"), int(配置["api_id"]), 配置["api_hash"])


async def 登录(手机号: str, 会话名: str = "默认") -> None:
    from telethon import functions

    客户 = _客户端(会话名)
    await 客户.start(phone=手机号)  # 会提示输入验证码/两步密码（由你本人输入）
    我 = await 客户.get_me()
    print(f"已登录：{我.first_name or ''} {我.username or ''} (id={我.id})")
    配置 = 读配置()
    配置.setdefault("账号", {})[会话名] = {"手机号": 手机号, "用户": 我.username or str(我.id)}
    写配置(配置)
    await 客户(functions.contacts.GetContactsRequest(hash=0))
    await 客户.disconnect()


async def 同步(会话名: str = "默认", 每会话条数: int = 50) -> None:
    客户 = _客户端(会话名)
    await 客户.connect()
    if not await 客户.is_user_authorized():
        raise SystemExit("这个账号还没登录：先执行 登录")
    连接 = 建库()
    会话数 = 0
    消息数 = 0
    async for 对话 in 客户.iter_dialogs(limit=None):
        名字 = 对话.name or 对话.title or str(对话.id)
        连接.execute(
            "INSERT OR REPLACE INTO chats(chat_id, 名字, 类型, 未读) VALUES(?,?,?,?)",
            (对话.id, 名字, "群" if 对话.is_group else ("频道" if 对话.is_channel else "好友"),
             对话.unread_count or 0),
        )
        会话数 += 1
        try:
            async for 消息 in 客户.iter_messages(对话.id, limit=每会话条数):
                if not 消息.text:
                    continue
                连接.execute(
                    "INSERT OR REPLACE INTO messages(chat_id, msg_id, 时间, 我方, 文本) VALUES(?,?,?,?,?)",
                    (对话.id, 消息.id, 消息.date.isoformat(), 1 if 消息.out else 0, 消息.text),
                )
                消息数 += 1
        except Exception as 错:  # noqa: BLE001
            print(f"  跳过 {名字}：{错}")
    连接.commit()
    连接.close()
    await 客户.disconnect()
    print(f"同步完成：{会话数} 个会话，{消息数} 条消息 → {库文件}")


async def 监听(会话名: str = "默认") -> None:
    from telethon import events

    客户 = _客户端(会话名)
    await 客户.connect()
    if not await 客户.is_user_authorized():
        raise SystemExit("这个账号还没登录")
    连接 = 建库()

    @客户.on(events.NewMessage)
    async def _新消息(事件) -> None:  # noqa: ANN001
        try:
            对话 = await 事件.get_chat()
            名字 = getattr(对话, "title", None) or getattr(对话, "first_name", None) or str(事件.chat_id)
            连接.execute(
                "INSERT OR REPLACE INTO chats(chat_id, 名字, 类型, 未读) VALUES(?,?,?,COALESCE((SELECT 未读 FROM chats WHERE chat_id=?),0))",
                (事件.chat_id, 名字, "好友", 事件.chat_id),
            )
            if 事件.message.text:
                连接.execute(
                    "INSERT OR REPLACE INTO messages(chat_id, msg_id, 时间, 我方, 文本) VALUES(?,?,?,?,?)",
                    (事件.chat_id, 事件.message.id, 事件.message.date.isoformat(),
                     1 if 事件.message.out else 0, 事件.message.text),
                )
            连接.commit()
            print(f"[新消息] {名字}: {(事件.message.text or '')[:60]}")
        except Exception as 错:  # noqa: BLE001
            print("存消息失败:", 错)

    print("监听中（Ctrl+C 退出）…")
    await 客户.run_until_disconnected()


def 看库(条数: int = 10) -> None:
    if not 库文件.is_file():
        print("还没有库，先执行同步")
        return
    连接 = 建库()
    for 行 in 连接.execute("SELECT 名字, 类型, 未读 FROM chats ORDER BY 未读 DESC LIMIT ?", (条数,)):
        print(f"{行[1]:<4} {行[0]}  未读={行[2]}")
    总数 = 连接.execute("SELECT COUNT(*) FROM chats").fetchone()[0]
    消息数 = 连接.execute("SELECT COUNT(*) FROM messages").fetchone()[0]
    print(f"合计：{总数} 个会话 / {消息数} 条消息")
    连接.close()


def 取会话列表(最多: int = 200) -> list[dict]:
    if not 库文件.is_file():
        return []
    连接 = 建库()
    行 = 连接.execute("SELECT chat_id, 名字, 类型, 未读 FROM chats ORDER BY 未读 DESC, 名字 LIMIT ?", (最多,)).fetchall()
    连接.close()
    return [{"chat_id": r[0], "名字": r[1], "类型": r[2], "未读": r[3]} for r in 行]


def 取消息(chat_id: int, 条数: int = 50) -> list[dict]:
    if not 库文件.is_file():
        return []
    连接 = 建库()
    行 = 连接.execute(
        "SELECT msg_id, 时间, 我方, 文本 FROM messages WHERE chat_id=? ORDER BY msg_id DESC LIMIT ?",
        (chat_id, 条数),
    ).fetchall()
    连接.close()
    return [{"msg_id": r[0], "时间": r[1], "我方": bool(r[2]), "文本": r[3]} for r in reversed(行)]


def main() -> None:
    参数 = sys.argv[1:]
    if not 参数:
        print(__doc__)
        return
    命令 = 参数[0]
    if 命令 == "填凭据" and len(参数) >= 3:
        配置 = 读配置()
        配置["api_id"] = 参数[1]
        配置["api_hash"] = 参数[2]
        写配置(配置)
        print("已保存 api_id / api_hash →", 配置文件)
    elif 命令 == "登录" and len(参数) >= 2:
        asyncio.run(登录(参数[1], 参数[2] if len(参数) > 2 else "默认"))
    elif 命令 == "同步":
        asyncio.run(同步(参数[1] if len(参数) > 1 else "默认"))
    elif 命令 == "监听":
        asyncio.run(监听(参数[1] if len(参数) > 1 else "默认"))
    elif 命令 == "看库":
        看库()
    else:
        print(__doc__)


if __name__ == "__main__":
    main()
