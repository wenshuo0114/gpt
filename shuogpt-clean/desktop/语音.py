"""语音转文字。没有本机识别程序时直接说明，不把声音发出去。"""

from __future__ import annotations

import shutil
from pathlib import Path

from cabinet.store import CabinetError


def 识别语音(path: str) -> str:
    文件 = Path(path)
    if not 文件.is_file():
        raise CabinetError("没有选到语音文件")
    if 文件.stat().st_size > 8_000_000:
        raise CabinetError("语音文件太大")
    if shutil.which("whisper") is None:
        raise CabinetError("本机还不能把语音转成文字")
    raise CabinetError("本机还不能把语音转成文字")
