"""官方登录只能是这一条地址。测试不打开浏览器。"""

from __future__ import annotations

import unittest

from desktop.登录 import 官方地址, 电报地址, 电报这场, 是官方登录, 是电报登录, 是官方资源, 登录数据目录


class 登录测试(unittest.TestCase):
    def test_only_the_official_page(self) -> None:
        self.assertEqual(官方地址, "https://web.whatsapp.com/")
        self.assertTrue(是官方登录(官方地址))
        self.assertFalse(是官方登录("https://web.whatsapp.com"))
        self.assertFalse(是官方登录("https://web.whatsapp.com/send?phone=1"))
        self.assertFalse(是官方登录("https://web.whatsapp.com.evil/"))
        self.assertFalse(是官方登录("http://web.whatsapp.com/"))
        self.assertFalse(是官方登录("https://ai.shuogpt.com/"))
        self.assertFalse(是官方登录(""))

    def test_only_whatsapp_resources_can_load(self) -> None:
        self.assertTrue(是官方资源(官方地址))
        self.assertTrue(是官方资源("https://static.whatsapp.net/app.js"))
        self.assertTrue(是官方资源("wss://web.whatsapp.com/ws"))
        self.assertFalse(是官方资源("http://web.whatsapp.com/"))
        self.assertFalse(是官方资源("https://web.whatsapp.com.evil/"))
        self.assertFalse(是官方资源("https://evil.whatsapp.com.attacker/"))
        self.assertFalse(是官方资源("https://ai.shuogpt.com/"))
        self.assertFalse(是官方资源("https://user:pass@web.whatsapp.com/"))
        self.assertFalse(是官方资源("file:///tmp/x"))
        self.assertEqual(电报地址, "https://web.telegram.org/a/")
        self.assertTrue(是电报登录(电报地址))
        self.assertFalse(是电报登录("https://web.telegram.org/"))
        self.assertFalse(是电报登录("https://web.telegram.org.evil/a/"))
        self.assertTrue(是官方资源(电报地址))
        self.assertTrue(是官方资源("wss://kws.web.telegram.org/apiws"))
        self.assertFalse(是官方资源("http://web.telegram.org/a/"))
        self.assertFalse(是官方资源("https://web.telegram.org.evil/"))
        self.assertFalse(是官方资源("https://user:pass@web.telegram.org/a/"))

    def test_session_stays_inside_the_program(self) -> None:
        目录 = 登录数据目录()
        self.assertEqual(目录.name, "登录会话")
        self.assertTrue(str(目录).startswith("/home/user/shuogpt-clean/desktop/"))
        self.assertEqual(电报这场("tg:12345"), "https://web.telegram.org/a/#12345")
        self.assertIsNone(电报这场("tg:a/b"))
        self.assertIsNone(电报这场("8613800138000@c.us"))


if __name__ == "__main__":
    unittest.main()
