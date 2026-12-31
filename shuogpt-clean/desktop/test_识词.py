"""连写代码按词切开。不打开窗口，不联网。"""

from __future__ import annotations

import unittest

from desktop.识词 import 拆开连写


class 识词测试(unittest.TestCase):
    def test_camel_case_and_snake_case_split_into_words(self) -> None:
        self.assertEqual(拆开连写("getUserName()"), "get User Name()")
        self.assertEqual(拆开连写("user_name"), "user name")
        self.assertEqual(拆开连写("XMLHttpRequest"), "XML Http Request")
        self.assertEqual(拆开连写("sha256Sum"), "sha 256 Sum")

    def test_plain_sentences_stay_unchanged(self) -> None:
        self.assertEqual(拆开连写("你好，世界"), "你好，世界")
        self.assertEqual(拆开连写("hello world"), "hello world")
        self.assertEqual(拆开连写("调用 getUserName()"), "调用 get User Name()")


if __name__ == "__main__":
    unittest.main()
