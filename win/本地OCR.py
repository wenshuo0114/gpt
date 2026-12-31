"""本机 OCR：用 Windows 自带的识别引擎（Windows.Media.Ocr），图片不出这台电脑。

- 引擎语言：优先中文简体（zh-Hans-CN），英文也认得；
- 小图先放大 2 倍再识别，屏幕小字命中率更高；
- 纯本地：不上传、不调网络。
"""

from __future__ import annotations

import asyncio
import tempfile
from pathlib import Path

from PIL import Image

_引擎 = None


def _取引擎():
    global _引擎
    if _引擎 is not None:
        return _引擎
    from winsdk.windows.globalization import Language
    from winsdk.windows.media.ocr import OcrEngine

    引擎 = None
    for 标签 in ("zh-Hans-CN", "zh-Hans", "en-US"):
        try:
            引擎 = OcrEngine.try_create_from_language(Language(标签))
        except Exception:  # noqa: BLE001
            引擎 = None
        if 引擎 is not None:
            break
    if 引擎 is None:
        try:
            引擎 = OcrEngine.try_create_from_user_profile_languages()
        except Exception:  # noqa: BLE001
            引擎 = None
    if 引擎 is None:
        raise RuntimeError("这台机器没有可用的 Windows OCR 语言包")
    _引擎 = 引擎
    return 引擎


async def _识别文件(路径: str) -> str:
    from winsdk.windows.graphics.imaging import BitmapDecoder
    from winsdk.windows.storage import FileAccessMode, StorageFile

    文件 = await StorageFile.get_file_from_path_async(路径)
    流 = await 文件.open_async(FileAccessMode.READ)
    解码 = await BitmapDecoder.create_async(流)
    位图 = await 解码.get_software_bitmap_async()
    结果 = await _取引擎().recognize_async(位图)
    return 结果.text or ""


def 识别(png: bytes) -> str:
    """PNG 字节 → 文字（本地 OCR）。"""
    import io

    图 = Image.open(io.BytesIO(png)).convert("RGB")
    if max(图.size) < 2400:
        图 = 图.resize((图.width * 2, 图.height * 2), Image.LANCZOS)
    # 临时文件放在程序目录（Windows OCR 对 8.3 短路径会报 Invalid argument）
    临时 = Path(__file__).resolve().parent / "_ocr_tmp.png"
    图.save(临时, format="PNG")
    try:
        文本 = asyncio.run(_识别文件(str(临时)))
    finally:
        try:
            临时.unlink()
        except OSError:
            pass
    return 文本.strip()


if __name__ == "__main__":
    import sys

    if len(sys.argv) < 2:
        raise SystemExit("用法：python 本地OCR.py 图片.png")
    内容 = 识别(Path(sys.argv[1]).read_bytes())
    Path("ocr-结果.txt").write_text(内容, encoding="utf-8")
    print(内容)
