"""页面翻译脚本只取看得见的字，不碰登录信息。"""

from __future__ import annotations

import unittest

from desktop.页面翻译 import 脚本不含登录信息


class 页面翻译测试(unittest.TestCase):
    def test_script_reads_visible_text_only(self) -> None:
        self.assertTrue(脚本不含登录信息())


if __name__ == "__main__":
    unittest.main()
