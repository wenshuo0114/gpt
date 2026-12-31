"""测试框选翻译新窗口：摆英文 → Alt+A → 拖选 → 抓结果窗。"""

import ctypes
import ctypes.wintypes as wt
import threading
import time
import tkinter as tk

from PIL import ImageGrab

user32 = ctypes.windll.user32


def 摆窗口() -> None:
    根 = tk.Tk()
    根.title("SOURCE")
    根.geometry("560x200+60+60")
    根.configure(bg="white")
    tk.Label(
        根,
        text="Order #A-7781\nQty: 12 cartons\nShip to: Ningbo port\nETA: 2026-12-24",
        font=("Consolas", 20),
        bg="white",
        justify="left",
    ).pack(padx=18, pady=18)
    threading.Thread(target=_热键加拖选, daemon=True).start()
    根.after(25000, 根.destroy)
    根.mainloop()


def _热键加拖选() -> None:
    time.sleep(2)
    user32.keybd_event(0x12, 0, 0, 0)
    user32.keybd_event(ord("A"), 0, 0, 0)
    user32.keybd_event(ord("A"), 0, 2, 0)
    user32.keybd_event(0x12, 0, 2, 0)
    time.sleep(2.5)
    x1, y1, x2, y2 = 70, 70, 620, 260
    user32.SetCursorPos(x1, y1)
    time.sleep(0.3)
    user32.mouse_event(0x0002, 0, 0, 0, 0)
    for i in range(1, 11):
        user32.SetCursorPos(x1 + (x2 - x1) * i // 10, y1 + (y2 - y1) * i // 10)
        time.sleep(0.05)
    user32.mouse_event(0x0004, 0, 0, 0, 0)


def 抓结果窗(路径: str) -> None:
    P = ctypes.WINFUNCTYPE(ctypes.c_bool, wt.HWND, wt.LPARAM)
    for _ in range(30):
        out = []

        def cb(h, _l):
            n = user32.GetWindowTextLengthW(h)
            if n:
                b = ctypes.create_unicode_buffer(n + 1)
                user32.GetWindowTextW(h, b, n + 1)
                if b.value == "舒格 · 翻译" and user32.IsWindowVisible(h):
                    out.append(h)
            return True

        user32.EnumWindows(P(cb), 0)
        if out:
            h = out[-1]
            r = wt.RECT()
            user32.GetWindowRect(h, ctypes.byref(r))
            if r.right - r.left > 100:
                ImageGrab.grab(bbox=(r.left, r.top, r.right, r.bottom)).save(路径)
                print("saved", (r.left, r.top, r.right, r.bottom))
                return
        time.sleep(1)
    print("没抓到结果窗")


摆窗口()
time.sleep(1)
抓结果窗(r"E:\shuo-beifen\shuogpt\_tools\bubble-shot.png")
