"""框选屏幕上的一块。图片只在本进程里，识字由柜子去调用已经保存的接口。"""

from __future__ import annotations

import gi

gi.require_version("Gdk", "3.0")
gi.require_version("Gtk", "3.0")
from gi.repository import Gdk, GLib, Gtk

from cabinet.store import CabinetError


class 框选层(Gtk.Window):
    __gtype_name__ = "ShugeSelectLayer"

    def __init__(self, 完成, 取消) -> None:
        super().__init__(type=Gtk.WindowType.TOPLEVEL)
        self.完成 = 完成
        self.取消 = 取消
        self.画起点 = None
        self.画终点 = None
        self.根起点 = None
        self.根终点 = None
        self.set_title("框选")
        self.set_decorated(False)
        self.set_keep_above(True)
        self.set_app_paintable(True)
        屏 = self.get_screen()
        视觉 = 屏.get_rgba_visual()
        if 视觉 is not None:
            self.set_visual(视觉)
        self.fullscreen()
        self.add_events(
            Gdk.EventMask.BUTTON_PRESS_MASK
            | Gdk.EventMask.BUTTON_RELEASE_MASK
            | Gdk.EventMask.POINTER_MOTION_MASK
            | Gdk.EventMask.KEY_PRESS_MASK
        )
        self.set_can_focus(True)
        提示 = Gtk.Label(label="按住鼠标拖出范围，松开后识别。")
        取消 = Gtk.Button(label="取消")
        取消.connect("clicked", self._按取消)
        行 = Gtk.Box(orientation=Gtk.Orientation.HORIZONTAL, spacing=8)
        行.set_margin_top(16)
        行.set_margin_start(16)
        行.pack_start(提示, False, False, 0)
        行.pack_start(取消, False, False, 0)
        盒 = Gtk.Box(orientation=Gtk.Orientation.VERTICAL)
        盒.pack_start(行, False, False, 0)
        self.add(盒)
        self.connect("draw", self._画)
        self.connect("button-press-event", self._按下)
        self.connect("motion-notify-event", self._移动)
        self.connect("button-release-event", self._松开)
        self.connect("key-press-event", self._按键)
        self.connect("destroy", self._松开键盘)

    def 显示(self) -> None:
        self.show_all()
        self.present()
        GLib.idle_add(self._拿键盘)

    def _拿键盘(self) -> bool:
        self.grab_focus()
        窗口 = self.get_window()
        if 窗口 is not None:
            座位 = Gdk.Display.get_default().get_default_seat()
            座位.grab(窗口, Gdk.SeatCapabilities.KEYBOARD, True, None, None, None)
        return False

    def _松开键盘(self, *_参数) -> None:
        显示 = Gdk.Display.get_default()
        if 显示 is not None:
            显示.get_default_seat().ungrab()

    def _按取消(self, *_参数) -> None:
        self.destroy()
        GLib.idle_add(self._调用, self.取消)

    def _按下(self, _窗, 事件):
        if 事件.button != 1:
            return False
        self.画起点 = (事件.x, 事件.y)
        self.画终点 = self.画起点
        self.根起点 = (int(事件.x_root), int(事件.y_root))
        self.根终点 = self.根起点
        self.queue_draw()
        return True

    def _移动(self, _窗, 事件):
        if self.画起点 is None:
            return False
        self.画终点 = (事件.x, 事件.y)
        self.根终点 = (int(事件.x_root), int(事件.y_root))
        self.queue_draw()
        return True

    def _松开(self, _窗, 事件):
        if 事件.button != 1 or self.根起点 is None or self.根终点 is None:
            return False
        self.根终点 = (int(事件.x_root), int(事件.y_root))
        左 = min(self.根起点[0], self.根终点[0])
        上 = min(self.根起点[1], self.根终点[1])
        宽 = abs(self.根终点[0] - self.根起点[0])
        高 = abs(self.根终点[1] - self.根起点[1])
        self.destroy()
        if 宽 < 8 or 高 < 8:
            GLib.idle_add(self._调用, self.取消)
            return True
        GLib.idle_add(self._调用, self.完成, 左, 上, 宽, 高)
        return True

    def _按键(self, _窗, 事件):
        if 事件.keyval == Gdk.KEY_Escape:
            self.destroy()
            GLib.idle_add(self._调用, self.取消)
            return True
        return False

    def _调用(self, 函数, *参数) -> bool:
        函数(*参数)
        return False

    def _画(self, _窗, 笔):
        宽 = self.get_allocated_width()
        高 = self.get_allocated_height()
        笔.set_source_rgba(0, 0, 0, 0.35)
        笔.rectangle(0, 0, 宽, 高)
        笔.fill()
        if self.画起点 and self.画终点:
            左 = min(self.画起点[0], self.画终点[0])
            上 = min(self.画起点[1], self.画终点[1])
            框宽 = abs(self.画终点[0] - self.画起点[0])
            框高 = abs(self.画终点[1] - self.画起点[1])
            笔.set_source_rgba(1, 1, 1, 0.15)
            笔.rectangle(左, 上, 框宽, 框高)
            笔.fill()
            笔.set_source_rgba(0.2, 0.45, 0.95, 1)
            笔.set_line_width(2)
            笔.rectangle(左, 上, 框宽, 框高)
            笔.stroke()
        return False


def 打开框选(完成, 取消) -> None:
    框选层(完成, 取消).显示()


def 截取(x: int, y: int, 宽: int, 高: int):
    根 = Gdk.get_default_root_window()
    图 = Gdk.pixbuf_get_from_window(根, x, y, 宽, 高)
    if 图 is None:
        raise CabinetError("没有截到画面")
    成功, 缓冲 = 图.save_to_bufferv("png", [], [])
    if not 成功:
        raise CabinetError("没有截到画面")
    return 图, bytes(缓冲)


class 替换层(Gtk.Window):
    __gtype_name__ = "ShugeReplaceLayer"

    def __init__(self, x: int, y: int, 宽: int, 高: int, 原文: str, 译文: str) -> None:
        super().__init__(type=Gtk.WindowType.TOPLEVEL)
        self.原文 = 原文
        self.译文 = 译文
        self.正在看译文 = True
        self.set_title("框内译文")
        self.set_decorated(False)
        self.set_keep_above(True)
        self.set_can_focus(True)
        self.move(x, y)
        self.set_default_size(max(宽, 220), max(高, 72))
        self.字 = Gtk.Label(label=译文 or 原文)
        self.字.set_line_wrap(True)
        self.字.set_max_width_chars(48)
        self.字.set_margin_top(8)
        self.字.set_margin_bottom(8)
        self.字.set_margin_start(8)
        self.字.set_margin_end(8)
        提示 = Gtk.Label(label="点文字切换原文。Esc 或关闭去掉这层。")
        关闭 = Gtk.Button(label="关闭")
        关闭.connect("clicked", lambda *_参数: self.destroy())
        顶 = Gtk.Box(orientation=Gtk.Orientation.HORIZONTAL, spacing=8)
        顶.pack_start(提示, False, False, 0)
        顶.pack_end(关闭, False, False, 0)
        事件盒 = Gtk.EventBox()
        事件盒.add(self.字)
        事件盒.connect("button-press-event", self._点)
        盒 = Gtk.Box(orientation=Gtk.Orientation.VERTICAL, spacing=4)
        盒.set_margin_top(6)
        盒.set_margin_start(6)
        盒.set_margin_end(6)
        盒.set_margin_bottom(6)
        盒.pack_start(顶, False, False, 0)
        盒.pack_start(事件盒, True, True, 0)
        self.add(盒)
        self.connect("key-press-event", self._按键)

    def 显示(self, 抢焦点: bool = True) -> None:
        self.show_all()
        if not 抢焦点:
            return
        self.present()
        self.grab_focus()

    def _按键(self, _窗, 事件):
        if 事件.keyval == Gdk.KEY_Escape:
            self.destroy()
            return True
        return False

    def _点(self, *_参数):
        self.正在看译文 = not self.正在看译文
        self.字.set_text(self.译文 if self.正在看译文 else self.原文)
        return True


class 对照层(Gtk.Window):
    __gtype_name__ = "ShugeCompareLayer"

    def __init__(self, 图, 原文: str, 译文: str) -> None:
        super().__init__(title="并排对照")
        self.set_default_size(760, 420)
        self.set_can_focus(True)
        self.connect("key-press-event", self._按键)
        图框 = Gtk.Image.new_from_pixbuf(图)
        左文 = Gtk.Label(label=原文)
        左文.set_line_wrap(True)
        右文 = Gtk.Label(label=译文)
        右文.set_line_wrap(True)
        左文.set_selectable(True)
        右文.set_selectable(True)
        行 = Gtk.Box(orientation=Gtk.Orientation.HORIZONTAL, spacing=12)
        行.set_margin_top(12)
        行.set_margin_bottom(12)
        行.set_margin_start(12)
        行.set_margin_end(12)
        行.pack_start(图框, False, False, 0)
        文字 = Gtk.Box(orientation=Gtk.Orientation.VERTICAL, spacing=8)
        文字.pack_start(Gtk.Label(label="原文"), False, False, 0)
        文字.pack_start(左文, False, False, 0)
        文字.pack_start(Gtk.Label(label="译文"), False, False, 0)
        文字.pack_start(右文, False, False, 0)
        行.pack_start(文字, True, True, 0)
        self.add(行)

    def _按键(self, _窗, 事件):
        if 事件.keyval == Gdk.KEY_Escape:
            self.destroy()
            return True
        return False


def 复制文字(文字: str) -> None:
    Gtk.Clipboard.get(Gdk.SELECTION_CLIPBOARD).set_text(文字 or "", -1)


def 复制图片(图) -> None:
    Gtk.Clipboard.get(Gdk.SELECTION_CLIPBOARD).set_image(图)
