"""可重复测试。柜子文件和口令只出现在临时目录与本进程内存里。"""

from __future__ import annotations

import base64
import json
import os
import pathlib
import subprocess
import sys
import tempfile
import unittest

from cabinet.store import LIST_KEYS, Cabinet, CabinetError, UnlockError

ROOT = pathlib.Path("/home/user/shuogpt-clean")
SOURCE_NAMES = {"__init__.py", "__main__.py", "cli.py", "store.py", "test_cabinet.py"}
_MACHINE_ID_BEFORE = pathlib.Path("/etc/machine-id").read_bytes()


def _secret(label: str) -> str:
    import secrets

    return label + "-" + secrets.token_urlsafe(18)


class CabinetTests(unittest.TestCase):
    def test_same_machine_opens_and_lists_are_empty_until_a_contact_is_added(self) -> None:
        passphrase = _secret("pw")
        machine_id = _secret("mid")
        with tempfile.TemporaryDirectory() as directory:
            path = pathlib.Path(directory) / "cabinet.bin"
            cabinet = Cabinet(path, machine_id=machine_id)
            cabinet.initialize(passphrase, 1920, 1080, "Asia/Shanghai")
            opened = cabinet.open(passphrase, 1920, 1080, "Asia/Shanghai")
            for key in LIST_KEYS:
                self.assertEqual(opened[key], [])
            self.assertEqual(opened["screen"], {"width": 1920, "height": 1080, "timezone": "Asia/Shanghai"})
            self.assertNotIn("recovery", opened)
            stored = cabinet.add_contact(passphrase, 1920, 1080, "Asia/Shanghai", "联系人甲", "备注")
            self.assertEqual(stored, {"status": "已放入"})
            sealed = cabinet.close(passphrase)
            self.assertEqual(sealed, {"status": "已关上"})
            again = cabinet.open(passphrase, 1920, 1080, "Asia/Shanghai")
            stored_contact = again["contacts"][0]
            self.assertEqual(stored_contact["name"], "联系人甲")
            self.assertEqual(stored_contact["phone"], "")
            self.assertEqual(stored_contact["note"], "备注")
            self.assertEqual(stored_contact["region"], "")
            self.assertEqual(stored_contact["closedDeal"], False)
            self.assertEqual(stored_contact["friendPlatforms"], [])

    def test_backup_copies_the_locked_file_to_a_chosen_path(self) -> None:
        passphrase = _secret("pw")
        machine_id = _secret("mid")
        with tempfile.TemporaryDirectory() as directory:
            path = pathlib.Path(directory) / "cabinet.bin"
            cabinet = Cabinet(path, machine_id=machine_id)
            recovery = cabinet.initialize(passphrase, 1920, 1080, "Asia/Shanghai")
            cabinet.add_contact(passphrase, 1920, 1080, "Asia/Shanghai", "联系人甲", "备注")
            before = path.read_bytes()
            dest = pathlib.Path(directory) / "我的网盘" / "数据柜-备份.cabinet"
            拒绝 = pathlib.Path(directory) / "拒绝.cabinet"
            with self.assertRaises(CabinetError):
                cabinet.export_backup(passphrase, 1920, 1080, "Asia/Shanghai", str(拒绝), "不对")
            self.assertFalse(拒绝.exists())
            result = cabinet.export_backup(
                passphrase, 1920, 1080, "Asia/Shanghai", str(dest), recovery
            )
            self.assertIn("没有上传", result["status"])
            self.assertEqual(dest.read_bytes(), before)
            self.assertEqual(dest.stat().st_mode & 0o777, 0o600)
            copy = Cabinet(dest, machine_id=machine_id)
            opened = copy.open(passphrase, 1920, 1080, "Asia/Shanghai")
            self.assertEqual(opened["contacts"][0]["name"], "联系人甲")
            self.assertNotIn(passphrase.encode("utf-8"), dest.read_bytes())
            self.assertNotIn(recovery.encode("utf-8"), dest.read_bytes())
            audit = cabinet.recent_audit(passphrase, 1920, 1080, "Asia/Shanghai")
            self.assertEqual(audit["audit"][-1]["action"], "备份")
            self.assertNotIn("contacts", audit)
            with self.assertRaises(CabinetError):
                cabinet.export_backup(passphrase, 1920, 1080, "Asia/Shanghai", str(path))

    def test_security_status_hides_secrets(self) -> None:
        passphrase = _secret("pw")
        machine_id = _secret("mid")
        with tempfile.TemporaryDirectory() as directory:
            path = pathlib.Path(directory) / "cabinet.bin"
            cabinet = Cabinet(path, machine_id=machine_id)
            recovery = cabinet.initialize(passphrase, 1920, 1080, "Asia/Shanghai")
            status = cabinet.security_status(passphrase, 1920, 1080, "Asia/Shanghai")
            self.assertEqual(status["status"], "只保护本软件自己的数据。")
            text = "\n".join(status["lines"])
            self.assertIn("1920×1080", text)
            self.assertNotIn(passphrase, text)
            self.assertNotIn(recovery, text)
            self.assertNotIn(machine_id, text)
            blocked = cabinet.security_status(passphrase, 1280, 720, "Asia/Shanghai")
            self.assertEqual(blocked, {"status": "需要二次验证"})

    def test_other_machine_id_cannot_open(self) -> None:
        passphrase = _secret("pw")
        home = _secret("mid")
        away = _secret("mid")
        code_name = _secret("who")
        with tempfile.TemporaryDirectory() as directory:
            path = pathlib.Path(directory) / "cabinet.bin"
            cabinet = Cabinet(path, machine_id=home)
            recovery = cabinet.initialize(passphrase, 1440, 900, "Asia/Shanghai")
            cabinet.add_contact(passphrase, 1440, 900, "Asia/Shanghai", code_name)
            other = Cabinet(path, machine_id=away)
            with self.assertRaises(UnlockError):
                other.open(passphrase, 1440, 900, "Asia/Shanghai")
            with self.assertRaises(UnlockError):
                other.open(passphrase, 1440, 900, "Asia/Shanghai", recovery_code=recovery)
            still = cabinet.open(passphrase, 1440, 900, "Asia/Shanghai")
            self.assertEqual(still["contacts"][0]["name"], code_name)
            blob = path.read_bytes()
            self.assertNotIn(home.encode("utf-8"), blob)
            self.assertNotIn(away.encode("utf-8"), blob)
            self.assertNotIn(passphrase.encode("utf-8"), blob)
            self.assertNotIn(recovery.replace("-", "").encode("utf-8"), blob)
            self.assertNotIn(code_name.encode("utf-8"), blob)

    def test_resolution_change_hides_records_until_recovery_code(self) -> None:
        passphrase = _secret("pw")
        machine_id = _secret("mid")
        contact = _secret("who")
        with tempfile.TemporaryDirectory() as directory:
            path = pathlib.Path(directory) / "cabinet.bin"
            cabinet = Cabinet(path, machine_id=machine_id)
            recovery = cabinet.initialize(passphrase, 1920, 1080, "Asia/Shanghai")
            cabinet.add_contact(passphrase, 1920, 1080, "Asia/Shanghai", contact)
            blocked = cabinet.open(passphrase, 1280, 720, "Asia/Shanghai")
            self.assertEqual(blocked, {"status": "需要二次验证"})
            for key in ("accounts", "chats", "contacts", "translations", "personas"):
                self.assertNotIn(key, blocked)
            self.assertNotIn(contact, json.dumps(blocked, ensure_ascii=False))
            wrong = cabinet.open(passphrase, 1280, 720, "Asia/Shanghai", recovery_code="WRONG-CODE-NOT-VALID")
            self.assertEqual(wrong, {"status": "需要二次验证"})
            refused = cabinet.add_contact(passphrase, 1280, 720, "Asia/Shanghai", _secret("extra"))
            self.assertEqual(refused, {"status": "需要二次验证"})
            original = cabinet.open(passphrase, 1920, 1080, "Asia/Shanghai")
            self.assertEqual([item["name"] for item in original["contacts"]], [contact])
            allowed = cabinet.open(passphrase, 1280, 720, "Asia/Shanghai", recovery_code=recovery)
            self.assertEqual(allowed["contacts"][0]["name"], contact)
            self.assertEqual(allowed["screen"], {"width": 1280, "height": 720, "timezone": "Asia/Shanghai"})
            self.assertNotIn(contact.encode("utf-8"), path.read_bytes())

    def test_timezone_change_also_requires_recovery_code(self) -> None:
        passphrase = _secret("pw")
        machine_id = _secret("mid")
        contact = _secret("who")
        with tempfile.TemporaryDirectory() as directory:
            path = pathlib.Path(directory) / "cabinet.bin"
            cabinet = Cabinet(path, machine_id=machine_id)
            recovery = cabinet.initialize(passphrase, 1920, 1080, "Asia/Shanghai")
            cabinet.add_contact(passphrase, 1920, 1080, "Asia/Shanghai", contact)
            blocked = cabinet.open(passphrase, 1920, 1080, "UTC")
            self.assertEqual(blocked, {"status": "需要二次验证"})
            allowed = cabinet.open(passphrase, 1920, 1080, "UTC", recovery_code=recovery)
            self.assertEqual(allowed["contacts"][0]["name"], contact)
            self.assertEqual(allowed["screen"]["timezone"], "UTC")

    def test_cli_roundtrip_uses_temp_file_and_system_machine_id_without_writing_it(self) -> None:
        passphrase = _secret("pw")
        contact = _secret("who")
        with tempfile.TemporaryDirectory() as directory:
            path = str(pathlib.Path(directory) / "cabinet.bin")
            created = _run(
                ["init", "--file", path, "--width", "1366", "--height", "768", "--timezone", "Asia/Shanghai"],
                passphrase,
            )
            self.assertEqual(created.returncode, 0, created.stderr)
            payload = json.loads(created.stdout)
            self.assertEqual(payload["status"], "已初始化")
            recovery = payload["recovery_code"]
            self.assertNotIn(recovery, created.stderr)
            added = _run(
                [
                    "put-contact",
                    "--file",
                    path,
                    "--width",
                    "1366",
                    "--height",
                    "768",
                    "--timezone",
                    "Asia/Shanghai",
                    "--name",
                    contact,
                ],
                passphrase,
            )
            self.assertEqual(added.returncode, 0, added.stderr)
            self.assertEqual(json.loads(added.stdout), {"status": "已放入"})
            closed = _run(["close", "--file", path], passphrase)
            self.assertEqual(closed.returncode, 0, closed.stderr)
            self.assertEqual(json.loads(closed.stdout), {"status": "已关上"})
            self.assertNotIn(contact, closed.stdout)
            opened = _run(
                ["open", "--file", path, "--width", "1366", "--height", "768", "--timezone", "Asia/Shanghai"],
                passphrase,
            )
            self.assertEqual(opened.returncode, 0, opened.stderr)
            body = json.loads(opened.stdout)
            self.assertEqual(body["contacts"][0]["name"], contact)
            changed = _run(
                ["open", "--file", path, "--width", "800", "--height", "600", "--timezone", "Asia/Shanghai"],
                passphrase,
            )
            self.assertEqual(changed.returncode, 2, changed.stderr)
            self.assertEqual(json.loads(changed.stdout), {"status": "需要二次验证"})
            verified = _run(
                ["open", "--file", path, "--width", "800", "--height", "600", "--timezone", "Asia/Shanghai"],
                passphrase,
                recovery_code=recovery,
            )
            self.assertEqual(verified.returncode, 0, verified.stderr)
            self.assertEqual(json.loads(verified.stdout)["contacts"][0]["name"], contact)
            self.assertTrue(set(pathlib.Path(directory).iterdir()))
        self.assertEqual(pathlib.Path("/etc/machine-id").read_bytes(), _MACHINE_ID_BEFORE)

    def test_wrong_passphrase_does_not_open(self) -> None:
        passphrase = _secret("pw")
        machine_id = _secret("mid")
        with tempfile.TemporaryDirectory() as directory:
            path = pathlib.Path(directory) / "cabinet.bin"
            cabinet = Cabinet(path, machine_id=machine_id)
            cabinet.initialize(passphrase, 1920, 1080, "Asia/Shanghai")
            with self.assertRaises(UnlockError):
                cabinet.open(_secret("other"), 1920, 1080, "Asia/Shanghai")

    def test_import_export_roundtrip_dedup_and_audit(self) -> None:
        passphrase = _secret("pw")
        machine_id = _secret("mid")
        csv_text = "姓名,号码,备注\n甲,13800000000,一\n乙,13800000000,重复\n丙,,无号码\n"
        with tempfile.TemporaryDirectory() as directory:
            path = pathlib.Path(directory) / "cabinet.bin"
            cabinet = Cabinet(path, machine_id=machine_id)
            cabinet.initialize(passphrase, 1920, 1080, "Asia/Shanghai")
            imported = cabinet.import_csv(passphrase, 1920, 1080, "Asia/Shanghai", csv_text)
            self.assertEqual(imported["status"], "已导入")
            self.assertEqual(imported["count"], 2)
            self.assertEqual([item["name"] for item in imported["contacts"]], ["甲", "丙"])
            exported = cabinet.export_csv(passphrase, 1920, 1080, "Asia/Shanghai")
            self.assertEqual(exported["status"], "已导出")
            empty = Cabinet(pathlib.Path(directory) / "empty.bin", machine_id=machine_id)
            empty.initialize(passphrase, 1920, 1080, "Asia/Shanghai")
            again = empty.import_csv(passphrase, 1920, 1080, "Asia/Shanghai", exported["csv"])
            self.assertEqual(again["contacts"], exported["contacts"])
            wide = (
                "phone,name,region,email,gender,birth_date,status,platform,friend_platforms,"
                "import_date,friend_add_date,next_follow_up,salesperson,group,progress,intention,note,closed_deal\n"
                "13900000000,丁,杭州,ding@example.com,男,1990-01-02,已通过,WS,WS|TG,2026-09-01,2026-09-02,2026-09-20,王五,一组,意向中,想了解,老客户,是\n"
            )
            wide_box = Cabinet(pathlib.Path(directory) / "wide.bin", machine_id=machine_id)
            wide_box.initialize(passphrase, 1920, 1080, "Asia/Shanghai")
            wide_in = wide_box.import_csv(passphrase, 1920, 1080, "Asia/Shanghai", wide)
            self.assertEqual(wide_in["count"], 1)
            row = wide_in["contacts"][0]
            self.assertEqual(row["name"], "丁")
            self.assertEqual(row["region"], "杭州")
            self.assertEqual(row["email"], "ding@example.com")
            self.assertEqual(row["gender"], "男")
            self.assertEqual(row["birthDate"], "1990-01-02")
            self.assertEqual(row["status"], "已通过")
            self.assertEqual(row["platform"], "WS")
            self.assertEqual(row["friendPlatforms"], ["WS", "TG"])
            self.assertEqual(row["salesperson"], "王五")
            self.assertEqual(row["group"], "一组")
            self.assertEqual(row["progress"], "意向中")
            self.assertEqual(row["intention"], "想了解")
            self.assertEqual(row["closedDeal"], True)
            wide_out = wide_box.export_csv(passphrase, 1920, 1080, "Asia/Shanghai")
            restored = Cabinet(pathlib.Path(directory) / "restored.bin", machine_id=machine_id)
            restored.initialize(passphrase, 1920, 1080, "Asia/Shanghai")
            back = restored.import_csv(passphrase, 1920, 1080, "Asia/Shanghai", wide_out["csv"])
            self.assertEqual(back["contacts"], wide_out["contacts"])
            opened = cabinet.open(passphrase, 1920, 1080, "Asia/Shanghai")
            actions = [item["action"] for item in opened["audit"]]
            self.assertEqual(actions, ["导入", "导出"])
            blocked = cabinet.export_csv(passphrase, 800, 600, "Asia/Shanghai")
            self.assertEqual(blocked, {"status": "需要二次验证"})
            self.assertNotIn("csv", blocked)
            self.assertNotIn("contacts", blocked)

    def test_translate_keeps_the_key_in_the_cabinet_and_posts_only_the_text(self) -> None:
        passphrase = _secret("pw")
        machine_id = _secret("mid")
        api_key = _secret("key")
        calls = []

        def poster(url: str, key: str, body: dict) -> dict:
            calls.append({"url": url, "key": key, "body": body})
            return {"translation": "hello", "extra": "不要留下"}

        with tempfile.TemporaryDirectory() as directory:
            path = pathlib.Path(directory) / "cabinet.bin"
            cabinet = Cabinet(path, machine_id=machine_id)
            cabinet.initialize(passphrase, 1920, 1080, "Asia/Shanghai")
            with self.assertRaises(CabinetError):
                cabinet.save_translate_api(
                    passphrase,
                    1920,
                    1080,
                    "Asia/Shanghai",
                    "file:///tmp/x",
                    api_key,
                )
            saved = cabinet.save_translate_api(
                passphrase,
                1920,
                1080,
                "Asia/Shanghai",
                "https://example.test/translate",
                api_key,
            )
            self.assertEqual(saved["status"], "已保存")
            self.assertEqual(saved["has_key"], True)
            self.assertNotIn(api_key, json.dumps(saved))
            opened = cabinet.open(passphrase, 1920, 1080, "Asia/Shanghai")
            self.assertNotIn("translate_api", opened)
            self.assertNotIn(api_key.encode("utf-8"), path.read_bytes())
            result = cabinet.translate(
                passphrase,
                1920,
                1080,
                "Asia/Shanghai",
                "你好",
                "中文",
                "英文",
                poster=poster,
            )
            self.assertEqual(result["translation"], "hello")
            self.assertEqual(len(calls), 1)
            self.assertEqual(calls[0]["url"], "https://example.test/translate")
            self.assertEqual(calls[0]["key"], api_key)
            self.assertEqual(calls[0]["body"], {"text": "你好", "source": "中文", "target": "英文"})
            self.assertEqual(result["history"][-1]["translation"], "hello")
            self.assertNotIn("extra", result["history"][-1])
            again = cabinet.open(passphrase, 1920, 1080, "Asia/Shanghai")
            self.assertEqual(again["translations"][0]["text"], "你好")
            self.assertNotIn(api_key, json.dumps(again))
            actions = [item["action"] for item in again["audit"]]
            self.assertEqual(actions, ["保存接口", "翻译"])
            deep_calls = []

            def deep_poster(url: str, key: str, body: dict) -> dict:
                deep_calls.append({"url": url, "body": body})
                return {"choices": [{"message": {"content": "  deepseek译文  "}}]}

            cabinet.save_translate_api(
                passphrase,
                1920,
                1080,
                "Asia/Shanghai",
                "https://api.deepseek.com",
                api_key,
            )
            deep = cabinet.translate(
                passphrase,
                1920,
                1080,
                "Asia/Shanghai",
                "你好",
                "中文",
                "英文",
                poster=deep_poster,
            )
            self.assertEqual(deep["url"], "https://api.deepseek.com/chat/completions")
            self.assertEqual(deep["translation"], "deepseek译文")
            self.assertEqual(deep_calls[0]["url"], "https://api.deepseek.com/chat/completions")
            self.assertEqual(deep_calls[0]["body"]["model"], "deepseek-flash")
            self.assertEqual(deep_calls[0]["body"]["messages"][1]["content"], "你好")
            self.assertNotIn(api_key, json.dumps(deep_calls[0]["body"]))
            self.assertNotIn(passphrase, json.dumps(deep_calls[0]["body"]))
            png = base64.b64decode(
                "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=="
            )
            shot_calls = []

            def shot_poster(url: str, key: str, body: dict) -> dict:
                shot_calls.append(body)
                return {
                    "choices": [
                        {"message": {"content": '{"original":"getUserName","trans":"获取用户名"}'}}
                    ]
                }

            shot = cabinet.translate_image(
                passphrase,
                1920,
                1080,
                "Asia/Shanghai",
                png,
                "中文",
                poster=shot_poster,
            )
            self.assertEqual(shot["原文"], "getUserName")
            self.assertEqual(shot["translation"], "获取用户名")
            picture = shot_calls[0]["messages"][0]["content"][1]["image_url"]["url"]
            self.assertTrue(picture.startswith("data:image/png;base64,"))
            self.assertNotIn(api_key, json.dumps(shot_calls[0]))
            self.assertNotIn(b"data:image/png;base64,", path.read_bytes())
            same_calls = []

            def same_poster(url: str, key: str, body: dict) -> dict:
                same_calls.append(body)
                if len(same_calls) == 1:
                    return {
                        "choices": [
                            {
                                "message": {
                                    "content": '{"original":"PowerShell(PowerShell,","trans":"PowerShell(PowerShell,"}'
                                }
                            }
                        ]
                    }
                return {"choices": [{"message": {"content": "Windows 的命令行 PowerShell"}}]}

            same = cabinet.translate_image(
                passphrase,
                1920,
                1080,
                "Asia/Shanghai",
                png,
                "中文",
                poster=same_poster,
            )
            self.assertEqual(same["原文"], "PowerShell(PowerShell,")
            self.assertEqual(same["translation"], "Windows 的命令行 PowerShell")
            self.assertNotIn("image_url", json.dumps(same_calls[1]))
            blocked_calls = []

            def blocked_poster(url: str, key: str, body: dict) -> dict:
                blocked_calls.append(body)
                return {"translation": "不应发出"}

            blocked = cabinet.translate(
                passphrase,
                800,
                600,
                "Asia/Shanghai",
                "你好",
                "中文",
                "英文",
                poster=blocked_poster,
            )
            self.assertEqual(blocked, {"status": "需要二次验证"})
            self.assertEqual(blocked_calls, [])


    def test_reply_only_goes_to_someone_already_in_the_chat(self) -> None:
        passphrase = _secret("pw")
        machine_id = _secret("mid")
        api_key = _secret("key")
        calls = []

        def poster(url: str, key: str, body: dict) -> dict:
            calls.append({"url": url, "body": body})
            return {"choices": [{"message": {"content": "好的，我记下了。"}}]}

        with tempfile.TemporaryDirectory() as directory:
            path = pathlib.Path(directory) / "cabinet.bin"
            cabinet = Cabinet(path, machine_id=machine_id)
            cabinet.initialize(passphrase, 1920, 1080, "Asia/Shanghai")
            cabinet.add_contact(passphrase, 1920, 1080, "Asia/Shanghai", "外人", "13800000099")
            cabinet.save_translate_api(
                passphrase,
                1920,
                1080,
                "Asia/Shanghai",
                "https://api.deepseek.com/chat/completions",
                api_key,
            )
            studio = cabinet.read_studio(passphrase, 1920, 1080, "Asia/Shanghai")
            self.assertEqual([item["name"] for item in studio["personas"]], ["如实翻译", "简短礼貌"])
            added = cabinet.add_persona(passphrase, 1920, 1080, "Asia/Shanghai", "只问一句", "先确认对方是否方便。")
            self.assertEqual(added["personas"][-1]["name"], "只问一句")
            with self.assertRaises(CabinetError):
                cabinet.add_persona(passphrase, 1920, 1080, "Asia/Shanghai", "只问一句", "另一句")
            chat = cabinet.add_chat(passphrase, 1920, 1080, "Asia/Shanghai", "客户甲", "甲")
            chat_id = chat["chat"]["id"]
            with self.assertRaises(CabinetError):
                cabinet.add_line(passphrase, 1920, 1080, "Asia/Shanghai", chat_id, "乙", "我不在这场对话")
            cabinet.add_line(passphrase, 1920, 1080, "Asia/Shanghai", chat_id, "甲", "明天方便吗")
            with self.assertRaises(CabinetError):
                cabinet.auto_reply(
                    passphrase,
                    1920,
                    1080,
                    "Asia/Shanghai",
                    chat_id,
                    "乙",
                    "只问一句",
                    "中文",
                    poster=poster,
                )
            self.assertEqual(calls, [])
            blocked = cabinet.auto_reply(
                passphrase,
                800,
                600,
                "Asia/Shanghai",
                chat_id,
                "甲",
                "只问一句",
                "中文",
                poster=poster,
            )
            self.assertEqual(blocked, {"status": "需要二次验证"})
            self.assertEqual(calls, [])
            replied = cabinet.auto_reply(
                passphrase,
                1920,
                1080,
                "Asia/Shanghai",
                chat_id,
                "甲",
                "只问一句",
                "中文",
                poster=poster,
            )
            self.assertEqual(replied["chat"]["messages"][-1]["who"], "我")
            self.assertEqual(replied["chat"]["messages"][-1]["text"], "好的，我记下了。")
            self.assertEqual(len(calls), 1)
            sent = json.dumps(calls[0]["body"], ensure_ascii=False)
            self.assertIn("明天方便吗", sent)
            self.assertIn("先确认对方是否方便", sent)
            self.assertNotIn("13800000099", sent)
            self.assertNotIn(api_key, sent)
            found = cabinet.search_chats(passphrase, 1920, 1080, "Asia/Shanghai", "明天")
            self.assertEqual(found["chats"][0]["id"], chat_id)
            missed = cabinet.search_chats(passphrase, 1920, 1080, "Asia/Shanghai", "外人")
            self.assertEqual(missed["chats"], [])

    def test_chat_translates_theirs_into_mine_and_mine_into_theirs(self) -> None:
        passphrase = _secret("pw")
        machine_id = _secret("mid")
        api_key = _secret("key")
        calls = []

        def poster(url: str, key: str, body: dict) -> dict:
            calls.append(body)
            system = body["messages"][0]["content"]
            if "只返回 JSON" in system:
                return {"choices": [{"message": {"content": '{"lang":"日语","translation":"明天方便吗"}'}}]}
            if "译成英语" in system:
                return {"choices": [{"message": {"content": "Tomorrow is fine."}}]}
            if "写下一句" in system:
                return {"choices": [{"message": {"content": "明日で大丈夫です。"}}]}
            return {"choices": [{"message": {"content": "明日で大丈夫です"}}]}

        with tempfile.TemporaryDirectory() as directory:
            path = pathlib.Path(directory) / "cabinet.bin"
            cabinet = Cabinet(path, machine_id=machine_id)
            cabinet.initialize(passphrase, 1920, 1080, "Asia/Shanghai")
            cabinet.add_contact(passphrase, 1920, 1080, "Asia/Shanghai", "外人", "13800000099")
            cabinet.save_translate_api(
                passphrase,
                1920,
                1080,
                "Asia/Shanghai",
                "https://api.deepseek.com/chat/completions",
                api_key,
            )
            chat = cabinet.add_chat(passphrase, 1920, 1080, "Asia/Shanghai", "客户甲", "甲")
            chat_id = chat["chat"]["id"]
            blocked = cabinet.add_line(
                passphrase,
                800,
                600,
                "Asia/Shanghai",
                chat_id,
                "甲",
                "明日は大丈夫？",
                mine_lang="中文",
                poster=poster,
            )
            self.assertEqual(blocked, {"status": "需要二次验证"})
            self.assertEqual(calls, [])
            incoming = cabinet.add_line(
                passphrase,
                1920,
                1080,
                "Asia/Shanghai",
                chat_id,
                "甲",
                "明日は大丈夫？",
                mine_lang="中文",
                poster=poster,
            )
            line = incoming["chat"]["messages"][-1]
            self.assertEqual(line["text"], "明日は大丈夫？")
            self.assertEqual(line["lang"], "日语")
            self.assertEqual(line["into"], "中文")
            self.assertEqual(line["translation"], "明天方便吗")
            self.assertEqual(incoming["对方语言"], "日语")
            outgoing = cabinet.add_line(
                passphrase,
                1920,
                1080,
                "Asia/Shanghai",
                chat_id,
                "我",
                "明天可以",
                mine_lang="中文",
                their_lang="",
                poster=poster,
            )
            mine = outgoing["chat"]["messages"][-1]
            self.assertEqual(mine["text"], "明天可以")
            self.assertEqual(mine["into"], "日语")
            self.assertEqual(mine["translation"], "明日で大丈夫です")
            chosen = cabinet.add_line(
                passphrase,
                1920,
                1080,
                "Asia/Shanghai",
                chat_id,
                "我",
                "明天见",
                mine_lang="中文",
                their_lang="英语",
                poster=poster,
            )
            self.assertEqual(chosen["chat"]["messages"][-1]["into"], "英语")
            self.assertEqual(chosen["chat"]["messages"][-1]["translation"], "Tomorrow is fine.")
            cabinet.read_studio(passphrase, 1920, 1080, "Asia/Shanghai")
            replied = cabinet.auto_reply(
                passphrase,
                1920,
                1080,
                "Asia/Shanghai",
                chat_id,
                "甲",
                "如实翻译",
                "",
                poster=poster,
            )
            self.assertEqual(replied["chat"]["messages"][-1]["into"], "日语")
            self.assertIn("用日语", json.dumps(calls[-1], ensure_ascii=False))
            sent = json.dumps(calls, ensure_ascii=False)
            self.assertIn("明日は大丈夫？", sent)
            self.assertIn("明天可以", sent)
            self.assertNotIn(api_key, sent)
            self.assertNotIn("13800000099", sent)

    def test_visible_line_is_translated_without_being_stored(self) -> None:
        passphrase = _secret("pw")
        machine_id = _secret("mid")
        api_key = _secret("key")
        calls = []

        def poster(url: str, key: str, body: dict) -> dict:
            calls.append(body)
            return {"translation": "明天方便吗"}

        with tempfile.TemporaryDirectory() as directory:
            path = pathlib.Path(directory) / "cabinet.bin"
            cabinet = Cabinet(path, machine_id=machine_id)
            cabinet.initialize(passphrase, 1920, 1080, "Asia/Shanghai")
            cabinet.save_translate_api(
                passphrase,
                1920,
                1080,
                "Asia/Shanghai",
                "https://api.deepseek.com/chat/completions",
                api_key,
            )
            blocked = cabinet.translate(
                passphrase,
                800,
                600,
                "Asia/Shanghai",
                "明日は大丈夫？",
                "自动",
                "中文",
                poster=poster,
                remember=False,
            )
            self.assertEqual(blocked, {"status": "需要二次验证"})
            self.assertEqual(calls, [])
            seen = cabinet.translate(
                passphrase,
                1920,
                1080,
                "Asia/Shanghai",
                "明日は大丈夫？",
                "自动",
                "中文",
                poster=poster,
                remember=False,
            )
            self.assertEqual(seen["translation"], "明天方便吗")
            self.assertNotIn("history", seen)
            opened = cabinet.open(passphrase, 1920, 1080, "Asia/Shanghai")
            self.assertEqual(opened["translations"], [])
            self.assertNotIn(api_key, json.dumps(calls))
            self.assertNotIn("13800000099", json.dumps(calls, ensure_ascii=False))

    def test_screen_translation_can_stay_out_of_the_cabinet(self) -> None:
        passphrase = _secret("pw")
        machine_id = _secret("mid")
        api_key = _secret("key")
        png = base64.b64decode(
            "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=="
        )

        def poster(url: str, key: str, body: dict) -> dict:
            return {"original": "こんにちは", "trans": "你好"}

        with tempfile.TemporaryDirectory() as directory:
            path = pathlib.Path(directory) / "cabinet.bin"
            cabinet = Cabinet(path, machine_id=machine_id)
            cabinet.initialize(passphrase, 1920, 1080, "Asia/Shanghai")
            cabinet.save_translate_api(
                passphrase,
                1920,
                1080,
                "Asia/Shanghai",
                "https://api.deepseek.com/chat/completions",
                api_key,
            )
            seen = cabinet.translate_image(
                passphrase,
                1920,
                1080,
                "Asia/Shanghai",
                png,
                "中文",
                poster=poster,
                remember=False,
            )
            self.assertEqual(seen["原文"], "こんにちは")
            self.assertEqual(seen["translation"], "你好")
            opened = cabinet.open(passphrase, 1920, 1080, "Asia/Shanghai")
            self.assertEqual(opened["translations"], [])

    def test_peer_chat_stays_local_and_is_not_translated_again(self) -> None:
        passphrase = _secret("pw")
        machine_id = _secret("mid")

        def poster(url: str, key: str, body: dict) -> dict:
            raise AssertionError("对上对话不应再请求接口")

        with tempfile.TemporaryDirectory() as directory:
            path = pathlib.Path(directory) / "cabinet.bin"
            cabinet = Cabinet(path, machine_id=machine_id)
            cabinet.initialize(passphrase, 1920, 1080, "Asia/Shanghai")
            first = cabinet.remember_peer(
                passphrase,
                1920,
                1080,
                "Asia/Shanghai",
                "迈克",
                "8613800138000@c.us",
                [{"who": "迈克", "text": "hello", "ref": "m1"}],
            )
            again = cabinet.remember_peer(
                passphrase,
                1920,
                1080,
                "Asia/Shanghai",
                "迈克",
                "8613800138000@c.us",
                [{"who": "迈克", "text": "hello", "ref": "m1"}, {"who": "我", "text": "hi", "ref": "m2"}],
            )
            self.assertEqual(first["新增"], 1)
            self.assertEqual(again["新增"], 1)
            self.assertEqual(again["chat"]["id"], first["chat"]["id"])
            self.assertEqual([item["text"] for item in again["chat"]["messages"]], ["hello", "hi"])
            self.assertNotIn("peer", again["chat"])
            self.assertIsNotNone(poster)

    def test_only_recent_lines_stay_for_a_peer(self) -> None:
        passphrase = _secret("pw")
        machine_id = _secret("mid")
        with tempfile.TemporaryDirectory() as directory:
            path = pathlib.Path(directory) / "cabinet.bin"
            cabinet = Cabinet(path, machine_id=machine_id)
            cabinet.initialize(passphrase, 1920, 1080, "Asia/Shanghai")
            lines = [{"who": "迈克", "text": f"第{index}句", "ref": f"r{index}"} for index in range(31)]
            kept = cabinet.remember_peer(
                passphrase, 1920, 1080, "Asia/Shanghai", "迈克", "8613800138000@c.us", lines
            )
            texts = [item["text"] for item in kept["chat"]["messages"]]
            self.assertEqual(len(texts), 30)
            self.assertNotIn("第0句", texts)
            self.assertEqual(texts[-1], "第30句")
            listed = cabinet.recent_peers(passphrase, 1920, 1080, "Asia/Shanghai")
            self.assertEqual(listed["chats"][0]["source"], "WhatsApp")
            self.assertNotIn("peer", listed["chats"][0])

    def test_compress_keeps_full_chat_and_sends_a_short_note(self) -> None:
        passphrase = _secret("pw")
        machine_id = _secret("mid")
        api_key = _secret("key")
        calls = []

        def poster(url: str, key: str, body: dict) -> dict:
            calls.append(body)
            content = body["messages"][0]["content"]
            if "压成一段短记" in content:
                return {"choices": [{"message": {"content": "短记：对方问过价格。"}}]}
            return {"choices": [{"message": {"content": "好的。"}}]}

        with tempfile.TemporaryDirectory() as directory:
            path = pathlib.Path(directory) / "cabinet.bin"
            cabinet = Cabinet(path, machine_id=machine_id)
            cabinet.initialize(passphrase, 1920, 1080, "Asia/Shanghai")
            cabinet.save_translate_api(
                passphrase,
                1920,
                1080,
                "Asia/Shanghai",
                "https://api.deepseek.com/chat/completions",
                api_key,
            )
            cabinet.read_studio(passphrase, 1920, 1080, "Asia/Shanghai")
            chat = cabinet.add_chat(passphrase, 1920, 1080, "Asia/Shanghai", "迈克", "迈克")
            chat_id = chat["chat"]["id"]
            for index in range(10):
                cabinet.add_line(passphrase, 1920, 1080, "Asia/Shanghai", chat_id, "迈克", f"第{index}句很长的原文")
            cabinet.auto_reply(
                passphrase,
                1920,
                1080,
                "Asia/Shanghai",
                chat_id,
                "迈克",
                "如实翻译",
                "中文",
                poster=poster,
                compress=True,
            )
            opened = cabinet.open_chat(passphrase, 1920, 1080, "Asia/Shanghai", chat_id)
            self.assertEqual(len(opened["chat"]["messages"]), 11)
            self.assertIn("第0句很长的原文", opened["chat"]["messages"][0]["text"])
            reply_text = calls[-1]["messages"][0]["content"]
            self.assertIn("短记：对方问过价格。", reply_text)
            self.assertNotIn("第0句很长的原文", reply_text)


def _run(args: list[str], passphrase: str, recovery_code: str | None = None) -> subprocess.CompletedProcess[str]:
    env = os.environ.copy()
    env["CABINET_PASSPHRASE"] = passphrase
    env["PYTHONDONTWRITEBYTECODE"] = "1"
    env.pop("CABINET_MACHINE_ID", None)
    if recovery_code is None:
        env.pop("CABINET_RECOVERY_CODE", None)
    else:
        env["CABINET_RECOVERY_CODE"] = recovery_code
    return subprocess.run(
        [sys.executable, "-m", "cabinet", *args],
        cwd=ROOT,
        env=env,
        capture_output=True,
        text=True,
        check=False,
    )


def tearDownModule() -> None:
    after = pathlib.Path("/etc/machine-id").read_bytes()
    if after != _MACHINE_ID_BEFORE:
        raise AssertionError("测试过程改动了 /etc/machine-id")
    extra = [
        path.name
        for path in (ROOT / "cabinet").iterdir()
        if path.name not in SOURCE_NAMES and path.name not in {"__pycache__", "数据柜.cabinet"}
    ]
    if extra:
        raise AssertionError("测试留下了柜子或口令文件: " + ", ".join(extra))


if __name__ == "__main__":
    unittest.main()
