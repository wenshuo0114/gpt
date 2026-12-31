"""语音转文字在没有识别程序时要说明，不联网。"""

from __future__ import annotations

import unittest

from cabinet.store import CabinetError
from desktop.语音 import 识别语音


class 语音测试(unittest.TestCase):
    def test_missing_engine_does_not_pretend_to_transcribe(self) -> None:
        with self.assertRaises(CabinetError) as caught:
            识别语音("/home/user/shuogpt-clean/示例联系人.csv")
        self.assertEqual(str(caught.exception), "本机还不能把语音转成文字")


if __name__ == "__main__":
    unittest.main()
