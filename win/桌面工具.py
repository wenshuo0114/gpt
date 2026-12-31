"""舒格 · 桌面热键工具（Windows）

- Alt + A：框选屏幕一块 → 读图 → 出「原文 / 译文 / 截图」三样，可分别复制
- Alt + Q：翻译整个页面（抓当前窗口）→ 同样可复制原文/译文/截图
- Alt + S：翻译剪贴板里的文字 → 可复制原文/译文
- Alt + D：收起小窗

逻辑来源：工作区 `shuogpt-clean/desktop/截图.py`（框选 → 截取 → 覆盖层）
与 `页面翻译.py`（只把选中的这一小块发给用户自己的接口）。
Windows 实现：PIL 截屏 + tkinter 框选层 + DeepSeek 视觉接口。
"""

from __future__ import annotations

import base64
import ctypes
import io
import json
import queue
import threading
import tkinter as tk
from dataclasses import dataclass
from pathlib import Path

from PIL import Image, ImageGrab, ImageTk

目录 = Path(__file__).resolve().parent
配置文件 = 目录 / "ui-src" / ".env.local"

目标语言 = "中文"


# ---------------- 配置 ----------------
@dataclass
class 接口配置:
    url: str
    key: str
    model: str


def 读配置() -> 接口配置:
    值: dict[str, str] = {}
    try:
        for 行 in 配置文件.read_text(encoding="utf-8").splitlines():
            行 = 行.strip()
            if not 行 or 行.startswith("#") or "=" not in 行:
                continue
            键, _, 内容 = 行.partition("=")
            值[键.strip()] = 内容.strip().strip('"').strip("'")
    except OSError:
        pass
    url = (值.get("SHUOGPT_CHAT_URL") or "https://api.deepseek.com/v1").rstrip("/")
    if not url.endswith("/chat/completions"):
        url = url + "/chat/completions"
    return 接口配置(
        url=url,
        key=值.get("SHUOGPT_CHAT_API_KEY", ""),
        model=值.get("SHUOGPT_CHAT_MODEL", "deepseek-v4-flash"),
    )


def _调用(消息: list[dict]) -> str:
    import urllib.error
    import urllib.request

    配置 = 读配置()
    if not 配置.key:
        raise RuntimeError("没配钥匙：ui-src\\.env.local 里的 SHUOGPT_CHAT_API_KEY")
    载荷 = json.dumps({"model": 配置.model, "messages": 消息, "temperature": 0.2}).encode()
    请求 = urllib.request.Request(
        配置.url,
        data=载荷,
        method="POST",
        headers={"content-type": "application/json", "authorization": f"Bearer {配置.key}"},
    )
    try:
        with urllib.request.urlopen(请求, timeout=120) as 响应:
            数据 = json.loads(响应.read().decode("utf-8"))
    except urllib.error.HTTPError as 错:
        raise RuntimeError(f"接口 {错.code}：{错.read().decode('utf-8', 'ignore')[:300]}") from None
    except Exception as 错:  # noqa: BLE001
        raise RuntimeError(f"连不上接口：{错}") from None
    return 数据["choices"][0]["message"]["content"].strip()


def _拆两段(内容: str) -> tuple[str, str]:
    """模型按约定回 JSON；兜底按「原文= / 译文=」拆。"""
    try:
        数据 = json.loads(内容)
        if isinstance(数据, dict):
            return str(数据.get("original", "")).strip(), str(数据.get("translation", "")).strip()
    except ValueError:
        pass
    原文, 译文 = "", ""
    for 行 in 内容.splitlines():
        行 = 行.strip()
        if 行.startswith("原文=") or 行.startswith("原文："):
            原文 = 行.split("=", 1)[-1].split("：", 1)[-1].strip()
        elif 行.startswith("译文=") or 行.startswith("译文："):
            译文 = 行.split("=", 1)[-1].split("：", 1)[-1].strip()
    return 原文 or 内容, 译文


def 翻译文本(文字: str) -> tuple[str, str]:
    译文 = _调用(
        [
            {
                "role": "system",
                "content": f"你是翻译引擎。把用户给的文字译成{目标语言}，只输出译文，不要解释。",
            },
            {"role": "user", "content": 文字},
        ]
    )
    return 文字, 译文


def 翻译图片(png: bytes) -> tuple[str, str]:
    """优先「本机 OCR 出原文」→ 再把文字发给翻译接口；OCR 认不出来才走视觉接口。"""
    try:
        import 本地OCR

        原文 = 本地OCR.识别(png)
    except Exception as 错:  # noqa: BLE001
        print(f"[本地OCR] 不可用：{错}", flush=True)
        原文 = ""
    if len(原文) >= 4:
        译文 = _调用(
            [
                {
                    "role": "system",
                    "content": f"你是翻译引擎。把用户给的文字译成{目标语言}，只输出译文，不要解释。",
                },
                {"role": "user", "content": 原文},
            ]
        )
        return 原文, 译文
    # 兜底：本机没认出来（图太空/太糊）才交给视觉接口
    图 = base64.b64encode(png).decode("ascii")
    内容 = _调用(
        [
            {
                "role": "user",
                "content": [
                    {
                        "type": "text",
                        "text": (
                            f"这是一张屏幕截图。把图里的文字原样读出来，再译成{目标语言}。"
                            '只输出 JSON，不要别的：{"original":"原文","translation":"译文"}'
                        ),
                    },
                    {"type": "image_url", "image_url": {"url": f"data:image/png;base64,{图}"}},
                ],
            }
        ]
    )
    return _拆两段(内容)


# ---------------- 复制图片到剪贴板（CF_DIB，W 版没有 pywin32） ----------------
def 复制图片到剪贴板(图: Image.Image) -> None:
    import struct

    user32 = ctypes.windll.user32
    kernel32 = ctypes.windll.kernel32
    CF_DIB = 8

    # x64 上必须声明原型，否则句柄会被截成 32 位
    kernel32.GlobalAlloc.restype = ctypes.c_void_p
    kernel32.GlobalAlloc.argtypes = [ctypes.c_uint, ctypes.c_size_t]
    kernel32.GlobalLock.restype = ctypes.c_void_p
    kernel32.GlobalLock.argtypes = [ctypes.c_void_p]
    kernel32.GlobalUnlock.restype = ctypes.c_int
    kernel32.GlobalUnlock.argtypes = [ctypes.c_void_p]
    user32.OpenClipboard.restype = ctypes.c_int
    user32.OpenClipboard.argtypes = [ctypes.c_void_p]
    user32.EmptyClipboard.restype = ctypes.c_int
    user32.SetClipboardData.restype = ctypes.c_void_p
    user32.SetClipboardData.argtypes = [ctypes.c_uint, ctypes.c_void_p]
    user32.CloseClipboard.restype = ctypes.c_int

    样本 = 图.convert("RGB")
    宽, 高 = 样本.size
    像素 = 样本.tobytes("raw", "BGRX")
    头部 = struct.pack("<IiiHHIIiiII", 40, 宽, 高, 1, 32, 0, 0, 0, 0, 0, 0)

    def _自底向上(数据: bytes) -> bytes:
        行宽 = 宽 * 4
        return b"".join(数据[i * 行宽:(i + 1) * 行宽] for i in range(高 - 1, -1, -1))

    全量 = 头部 + _自底向上(像素)

    GMEM_MOVEABLE = 0x0002
    句柄 = kernel32.GlobalAlloc(GMEM_MOVEABLE, len(全量))
    if not 句柄:
        raise RuntimeError("分配剪贴板内存失败")
    指针 = kernel32.GlobalLock(句柄)
    if not 指针:
        raise RuntimeError("锁定剪贴板内存失败")
    ctypes.memmove(指针, 全量, len(全量))
    kernel32.GlobalUnlock(句柄)

    for _ in range(10):
        if user32.OpenClipboard(None):
            break
        threading.Event().wait(0.08)
    else:
        raise RuntimeError("剪贴板被别的程序占着")
    try:
        user32.EmptyClipboard()
        if not user32.SetClipboardData(CF_DIB, 句柄):
            raise RuntimeError("写入剪贴板失败")
    finally:
        user32.CloseClipboard()


# ---------------- 界面：框选层 ----------------
class 框选层:
    def __init__(self, 主根: tk.Tk, 完成) -> None:
        self.完成 = 完成
        self.屏 = ImageGrab.grab()
        self.宽, self.高 = self.屏.size
        self.根 = tk.Toplevel(主根)
        self.根.overrideredirect(True)
        self.根.geometry(f"{self.宽}x{self.高}+0+0")
        self.根.attributes("-topmost", True)
        self.根.configure(bg="black")
        try:
            self.根.grab_set()
        except tk.TclError:
            pass
        self.显示图 = ImageTk.PhotoImage(self.屏, master=self.根)
        self.画布 = tk.Canvas(self.根, highlightthickness=0, cursor="crosshair")
        self.画布.pack(fill="both", expand=True)
        self.画布.create_image(0, 0, anchor="nw", image=self.显示图)
        self.画布.create_text(
            self.宽 // 2, 46,
            text="按住鼠标拖出要翻译的范围（Esc 取消）",
            fill="#ffffff", font=("Microsoft YaHei UI", 16, "bold"),
        )
        self.起点 = None
        self.矩形 = None
        self.画布.bind("<ButtonPress-1>", self._按下)
        self.画布.bind("<B1-Motion>", self._拖动)
        self.画布.bind("<ButtonRelease-1>", self._松开)
        self.根.bind("<Escape>", lambda _e: self.根.destroy())

    def _按下(self, 事件) -> None:
        self.起点 = (事件.x, 事件.y)
        if self.矩形:
            self.画布.delete(self.矩形)
            self.矩形 = None

    def _拖动(self, 事件) -> None:
        if not self.起点:
            return
        if self.矩形:
            self.画布.delete(self.矩形)
        self.矩形 = self.画布.create_rectangle(
            self.起点[0], self.起点[1], 事件.x, 事件.y,
            outline="#22d3ee", width=3, fill="#0ea5e9", stipple="gray25",
        )

    def _松开(self, 事件) -> None:
        if not self.起点:
            self.根.destroy()
            return
        x1, y1 = self.起点
        x2, y2 = 事件.x, 事件.y
        左, 上 = min(x1, x2), min(y1, y2)
        右, 下 = max(x1, x2), max(y1, y2)
        self.根.destroy()
        if 右 - 左 < 8 or 下 - 上 < 8:
            return
        裁 = self.屏.crop((左, 上, 右, 下))
        缓冲 = io.BytesIO()
        裁.save(缓冲, format="PNG")
        self.完成(裁, 缓冲.getvalue())


# ---------------- 界面：结果小窗 ----------------
class 译文窗:
    def __init__(self) -> None:
        self.根 = tk.Tk()
        self.根.title("舒格 · 翻译")
        self.根.attributes("-topmost", True)
        self.根.configure(bg="#f8fbff")
        self.根.geometry("640x470+240+140")
        self.根.protocol("WM_DELETE_WINDOW", self.根.withdraw)

        self.截图: Image.Image | None = None
        self.原文 = ""
        self.译文 = ""

        self.状态 = tk.StringVar(value="Alt+A 框选翻译 · Alt+Q 翻译页面 · Alt+S 剪贴板")
        tk.Label(self.根, textvariable=self.状态, anchor="w", bg="#f8fbff", fg="#475569",
                 font=("Microsoft YaHei UI", 10, "bold")).pack(fill="x", padx=12, pady=(8, 4))

        tk.Label(self.根, text="原文", anchor="w", bg="#f8fbff", fg="#64748b",
                 font=("Microsoft YaHei UI", 9)).pack(fill="x", padx=12)
        self.原文框 = tk.Text(self.根, height=5, wrap="word", relief="flat", bg="#ffffff",
                              font=("Microsoft YaHei UI", 12), padx=10, pady=8)
        self.原文框.pack(fill="both", expand=True, padx=12)

        tk.Label(self.根, text="译文", anchor="w", bg="#f8fbff", fg="#64748b",
                 font=("Microsoft YaHei UI", 9)).pack(fill="x", padx=12, pady=(6, 0))
        self.译文框 = tk.Text(self.根, height=5, wrap="word", relief="flat", bg="#ffffff",
                              fg="#0f172a", font=("Microsoft YaHei UI", 12), padx=10, pady=8)
        self.译文框.pack(fill="both", expand=True, padx=12)

        按钮行 = tk.Frame(self.根, bg="#f8fbff")
        按钮行.pack(fill="x", padx=12, pady=8)
        tk.Button(按钮行, text="复制原文", width=9, command=self.复制原文).pack(side="left", padx=(0, 6))
        tk.Button(按钮行, text="复制译文", width=9, command=self.复制译文).pack(side="left", padx=(0, 6))
        self.截图钮 = tk.Button(按钮行, text="复制截图", width=9, command=self.复制截图)
        self.截图钮.pack(side="left", padx=(0, 6))
        tk.Button(按钮行, text="原文/译文", width=9, command=self.复制两样).pack(side="left", padx=(0, 6))
        tk.Button(按钮行, text="关上", width=7, command=self.根.withdraw).pack(side="right")

        self.根.withdraw()

    # --- 写内容 ---
    def 显示(self, 标题: str, 原文: str = "", 译文: str = "", 截图: Image.Image | None = None) -> None:
        self.状态.set(标题)
        self.原文, self.译文, self.截图 = 原文, 译文, 截图
        for 框, 内容 in ((self.原文框, 原文), (self.译文框, 译文)):
            框.configure(state="normal")
            框.delete("1.0", "end")
            框.insert("1.0", 内容)
            框.configure(state="disabled")
        self.截图钮.configure(state=("normal" if 截图 is not None else "disabled"))
        self.根.deiconify()
        self.根.lift()

    # --- 复制 ---
    def _写文字(self, 内容: str, 提示: str) -> None:
        self.根.clipboard_clear()
        self.根.clipboard_append(内容)
        self.状态.set(提示)

    def 复制原文(self) -> None:
        if self.原文.strip():
            self._写文字(self.原文, "已复制原文")

    def 复制译文(self) -> None:
        if self.译文.strip():
            self._写文字(self.译文, "已复制译文")

    def 复制两样(self) -> None:
        合并 = f"{self.原文}\n\n{self.译文}".strip()
        if 合并:
            self._写文字(合并, "已复制原文+译文")

    def 复制截图(self) -> None:
        if self.截图 is None:
            return
        try:
            复制图片到剪贴板(self.截图)
            self.状态.set("已复制截图（可以直接粘到聊天里）")
        except Exception as 错:  # noqa: BLE001
            self.状态.set(f"复制截图失败：{错}")


# ---------------- 热键 ----------------
MOD_ALT = 0x0001
WM_HOTKEY = 0x0312
热键表 = {1: "截图翻译", 2: "快捷翻译", 3: "收窗", 4: "翻译页面"}


def 注册热键(事件队: "queue.Queue[str]") -> None:
    import ctypes.wintypes as wt

    user32 = ctypes.windll.user32
    可用 = []
    for 编号, 键码 in ((1, ord("A")), (2, ord("S")), (3, ord("D")), (4, ord("Q"))):
        if user32.RegisterHotKey(None, 编号, MOD_ALT, 键码):
            可用.append(编号)
    print("已注册热键:", [热键表[i] for i in 可用], flush=True)
    消息 = wt.MSG()
    while user32.GetMessageW(ctypes.byref(消息), None, 0, 0) != 0:
        if 消息.message == WM_HOTKEY:
            事件队.put(热键表.get(消息.wParam, ""))


def main() -> None:
    import ctypes.wintypes  # noqa: F401

    事件队: "queue.Queue[str]" = queue.Queue()
    窗 = 译文窗()

    def 后台图片(png: bytes, 图: Image.Image) -> None:
        try:
            原文, 译文 = 翻译图片(png)
            print(f"[图片翻译] 原文={原文[:60]} 译文={译文[:60]}", flush=True)
        except Exception as 错:  # noqa: BLE001
            原文, 译文 = "", f"出错了：{错}"
        窗.根.after(0, lambda: 窗.显示("截图翻译", 原文, 译文, 图))

    def 后台文字(文字: str) -> None:
        try:
            原文, 译文 = 翻译文本(文字)
            print(f"[文字翻译] {译文[:60]}", flush=True)
        except Exception as 错:  # noqa: BLE001
            原文, 译文 = 文字, f"出错了：{错}"
        窗.根.after(0, lambda: 窗.显示("快捷翻译", 原文, 译文, None))

    def 截图翻译() -> None:
        def 处理(图: Image.Image, png: bytes) -> None:
            窗.显示("框选翻译 · 识别中…", "", "正在读图并翻译，请稍等。", 图)
            threading.Thread(target=后台图片, args=(png, 图), daemon=True).start()

        框选层(窗.根, 处理)

    def 翻译页面() -> None:
        图 = ImageGrab.grab()
        缓冲 = io.BytesIO()
        图.save(缓冲, format="PNG")
        窗.显示("翻译页面 · 识别中…", "", "正在读整页并翻译，请稍等。", 图)
        threading.Thread(target=后台图片, args=(缓冲.getvalue(), 图), daemon=True).start()

    def 快捷翻译() -> None:
        try:
            文字 = 窗.根.clipboard_get()
        except Exception:  # noqa: BLE001
            文字 = ""
        if not 文字.strip():
            窗.显示("快捷翻译", "", "剪贴板里没有文字。先复制一段，再按 Alt+S。")
            return
        窗.显示("快捷翻译 · 翻译中…", 文字, "", None)
        threading.Thread(target=后台文字, args=(文字,), daemon=True).start()

    threading.Thread(target=注册热键, args=(事件队,), daemon=True).start()

    def 处理事件() -> None:
        try:
            while True:
                事件 = 事件队.get_nowait()
                if 事件 == "截图翻译":
                    截图翻译()
                elif 事件 == "翻译页面":
                    翻译页面()
                elif 事件 == "快捷翻译":
                    快捷翻译()
                elif 事件 == "收窗":
                    窗.根.withdraw()
        except queue.Empty:
            pass
        窗.根.after(120, 处理事件)

    窗.根.after(200, 处理事件)
    窗.根.mainloop()


if __name__ == "__main__":
    main()
