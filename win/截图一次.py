"""框选一次 → 本机 OCR → 翻译 → 结果写 JSON（给页面按钮调用）。

用法：python 截图一次.py 结果.json
结果 JSON：{"cancel":true} 或 {"原文": "...", "译文": "...", "截图": "base64 png"}
"""

from __future__ import annotations

import base64
import io
import json
import sys
import tkinter as tk
from pathlib import Path

目录 = Path(__file__).resolve().parent
sys.path.insert(0, str(目录))

import 桌面工具 as 工具  # noqa: E402  复用框选层与翻译函数


def 主(输出路径: Path) -> None:
    日志 = 目录 / "截图一次.log"

    def 记(文本: str) -> None:
        try:
            with 日志.open("a", encoding="utf-8") as fh:
                fh.write(文本 + "\n")
        except OSError:
            pass

    记("=== 开始 ===")
    结果: dict = {}

    # 自动化测试用：SHUOGPT_SELECT_RECT="x,y,w,h" 直接截这一块，不弹框选
    import os

    固定选区 = os.environ.get("SHUOGPT_SELECT_RECT", "").strip()
    if 固定选区:
        from PIL import ImageGrab

        try:
            x, y, w, h = [int(v) for v in 固定选区.split(",")]
            图 = ImageGrab.grab(bbox=(x, y, x + w, y + h))
            缓冲 = __import__("io").BytesIO()
            图.save(缓冲, format="PNG")
            结果["png"] = 缓冲.getvalue()
            记(f"用固定选区截图 {w}x{h}")
        except Exception as 错:  # noqa: BLE001
            记(f"固定选区失败：{错}")
            输出路径.write_text(
                json.dumps({"cancel": True, "error": str(错)}, ensure_ascii=False), encoding="utf-8"
            )
            return
    else:
        根 = tk.Tk()
        根.withdraw()

        def 完成(图, png: bytes) -> None:
            记(f"完成：拿到选区 {len(png)} 字节")
            结果["png"] = png
            根.quit()

        try:
            层 = 工具.框选层(根, 完成)
            记("框选层已创建")
        except Exception as 错:  # noqa: BLE001
            记(f"框选层建不起来：{错}")
            根.destroy()
            输出路径.write_text(
                json.dumps({"cancel": True, "error": str(错)}, ensure_ascii=False), encoding="utf-8"
            )
            return

        def 看守() -> None:
            try:
                还在 = 层.根.winfo_exists()
            except tk.TclError:
                还在 = False
            if not 还在 and "png" not in 结果:
                记("框选层被关掉，没有选区")
                根.quit()
                return
            根.after(200, 看守)

        根.after(200, 看守)
        根.mainloop()
        记(f"mainloop 结束，选区={('png' in 结果)}")
        try:
            根.destroy()
        except tk.TclError:
            pass

    if "png" not in 结果:
        输出路径.write_text(json.dumps({"cancel": True}, ensure_ascii=False), encoding="utf-8")
        return

    png: bytes = 结果["png"]
    try:
        记("开始本机 OCR")
        原文, 译文 = 工具.翻译图片(png)
        记(f"完成翻译：原文 {len(原文)} 字 / 译文 {len(译文)} 字")
        载荷 = {
            "原文": 原文,
            "译文": 译文,
            "截图": base64.b64encode(png).decode("ascii"),
        }
    except Exception as 错:  # noqa: BLE001
        import traceback

        记("失败：" + traceback.format_exc())
        载荷 = {"error": str(错), "截图": base64.b64encode(png).decode("ascii")}
    输出路径.write_text(json.dumps(载荷, ensure_ascii=False), encoding="utf-8")
    记("已写结果文件")


if __name__ == "__main__":
    目标 = Path(sys.argv[1]) if len(sys.argv) > 1 else 目录 / "截图结果.json"
    try:
        主(目标)
    except Exception:  # noqa: BLE001
        import traceback

        try:
            with (目录 / "截图一次.log").open("a", encoding="utf-8") as fh:
                fh.write("崩了：\n" + traceback.format_exc() + "\n")
        except OSError:
            pass
        目标.write_text(
            json.dumps({"error": "框选流程出错，详见 截图一次.log"}, ensure_ascii=False),
            encoding="utf-8",
        )
