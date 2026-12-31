"""端到端测试截图翻译：摆一段英文 → Alt+A → 鼠标框选 → 看译文。"""

import ctypes
import ctypes.wintypes as wt
import threading
import time
import tkinter as tk

from PIL import Image

user32 = ctypes.windll.user32
gdi32 = ctypes.windll.gdi32

MOD_ALT = 0x0001
MOUSEEVENTF_LEFTDOWN = 0x0002
MOUSEEVENTF_LEFTUP = 0x0004

框 = {"x1": 0, "y1": 0, "x2": 0, "y2": 0}


def 摆窗口() -> None:
    根 = tk.Tk()
    根.title("SOURCE")
    根.geometry("520x180+60+60")
    根.configure(bg="white")
    tk.Label(
        根,
        text="Invoice total: 1,280 USD\nDue date: 2026-12-20\nShip to: Hangzhou warehouse",
        font=("Consolas", 18),
        bg="white",
        justify="left",
    ).pack(padx=16, pady=16)
    threading.Thread(target=_按热键和拖选, daemon=True).start()
    根.after(20000, 根.destroy)
    根.mainloop()


def _按热键和拖选() -> None:
    time.sleep(1.5)
    # Alt+A
    user32.keybd_event(0x12, 0, 0, 0)  # Alt down
    user32.keybd_event(ord("A"), 0, 0, 0)
    user32.keybd_event(ord("A"), 0, 2, 0)
    user32.keybd_event(0x12, 0, 2, 0)
    time.sleep(2.0)
    # 在框选层上拖一个矩形（覆盖 SOURCE 窗口文字区）
    x1, y1, x2, y2 = 70, 80, 560, 230
    框.update(x1=x1, y1=y1, x2=x2, y2=y2)
    user32.SetCursorPos(x1, y1)
    time.sleep(0.3)
    user32.mouse_event(MOUSEEVENTF_LEFTDOWN, 0, 0, 0, 0)
    for i in range(1, 11):
        user32.SetCursorPos(x1 + (x2 - x1) * i // 10, y1 + (y2 - y1) * i // 10)
        time.sleep(0.05)
    user32.mouse_event(MOUSEEVENTF_LEFTUP, 0, 0, 0, 0)


def 抓翻译窗(路径: str) -> bool:
    目标 = []
    EnumProc = ctypes.WINFUNCTYPE(ctypes.c_bool, wt.HWND, wt.LPARAM)

    def cb(h, _):
        n = user32.GetWindowTextLengthW(h)
        if n:
            b = ctypes.create_unicode_buffer(n + 1)
            user32.GetWindowTextW(h, b, n + 1)
            if "翻译" in b.value:
                目标.append(h)
        return True

    for _ in range(20):
        user32.EnumWindows(EnumProc(cb), 0)
        if 目标:
            break
        time.sleep(1)
    if not 目标:
        return False
    h = 目标[-1]
    time.sleep(6)  # 等翻译结果
    r = wt.RECT()
    user32.GetWindowRect(h, ctypes.byref(r))
    w, ht = r.right - r.left, r.bottom - r.top
    hdc = user32.GetWindowDC(h)
    mem = gdi32.CreateCompatibleDC(hdc)
    bmp = gdi32.CreateCompatibleBitmap(hdc, w, ht)
    gdi32.SelectObject(mem, bmp)
    user32.PrintWindow(h, mem, 2)

    class BIH(ctypes.Structure):
        _fields_ = [
            ("biSize", wt.DWORD), ("biWidth", wt.LONG), ("biHeight", wt.LONG),
            ("biPlanes", wt.WORD), ("biBitCount", wt.WORD), ("biCompression", wt.DWORD),
            ("biSizeImage", wt.DWORD), ("biXPelsPerMeter", wt.LONG),
            ("biYPelsPerMeter", wt.LONG), ("biClrUsed", wt.DWORD), ("biClrImportant", wt.DWORD),
        ]

    class BI(ctypes.Structure):
        _fields_ = [("bmiHeader", BIH), ("bmiColors", wt.DWORD * 3)]

    info = BI()
    i = info.bmiHeader
    i.biSize = ctypes.sizeof(BIH)
    i.biWidth = w
    i.biHeight = -ht
    i.biPlanes = 1
    i.biBitCount = 32
    i.biCompression = 0
    buf = ctypes.create_string_buffer(w * ht * 4)
    gdi32.GetDIBits(mem, bmp, 0, ht, buf, ctypes.byref(info), 0)
    Image.frombuffer("RGB", (w, ht), buf, "raw", "BGRX", 0, 1).save(路径)
    return True


摆窗口()
time.sleep(1)
from PIL import ImageGrab
ImageGrab.grab().save(r"E:\shuo-beifen\shuogpt\_tools\shot-full.png")
print("full saved")
