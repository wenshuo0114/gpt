"""用本机 Gtk 与 WebKit 打开桌面页面。不监听端口。翻译只把原文发到你填的接口。"""

from __future__ import annotations

import json
import re
import threading
from pathlib import Path
from urllib.parse import unquote, urlsplit

import gi

gi.require_version("Gdk", "3.0")
gi.require_version("Gtk", "3.0")
gi.require_version("WebKit2", "4.1")
from gi.repository import Gdk, GLib, Gtk, WebKit2

from cabinet.store import Cabinet, CabinetError, UnlockError
from desktop.登录 import 官方地址, 电报地址, 电报这场, 是官方资源, 登录数据目录
from desktop.页面翻译 import 忘掉脚本, 放弃脚本, 对上脚本, 草稿脚本, 收集脚本, 电报收集脚本, 显示脚本
from desktop.语音 import 识别语音
from desktop.截图 import 打开框选, 对照层, 复制图片, 复制文字, 截取, 替换层

目录 = Path(__file__).resolve().parent
界面文件 = 目录 / "界面.html"
选择文件 = 目录 / "界面.json"
柜子文件 = 目录.parent / "cabinet" / "数据柜.cabinet"

允许主题 = ("浅色", "深色")
允许字号 = ("小", "适中", "大")
允许套 = ("冰川", "蒂芙尼", "海洋", "青瓷", "紫罗兰", "赛博", "马卡龙", "鼠尾草", "Kali", "香芋", "Arch")
默认选择 = {"主题": "浅色", "字号": "适中", "套": "冰川"}


def 是本机界面(地址: str) -> bool:
    if not 地址:
        return False
    try:
        部分 = urlsplit(地址)
    except ValueError:
        return False
    if 部分.scheme != "file" or 部分.query or 部分.netloc not in ("", "localhost"):
        return False
    try:
        路径 = Path(unquote(部分.path)).resolve()
    except OSError:
        return False
    return 路径 == 界面文件.resolve()


def _写下选择(选择: dict) -> None:
    正文 = json.dumps(
        {"主题": 选择["主题"], "字号": 选择["字号"], "套": 选择["套"], "色": 选择.get("色") or {}},
        ensure_ascii=False,
        indent=2,
    ) + "\n"
    临时 = 选择文件.with_name("界面.json.tmp")
    临时.write_text(正文, encoding="utf-8")
    临时.replace(选择文件)


def 读取选择() -> dict:
    try:
        原文 = json.loads(选择文件.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError, UnicodeError):
        原文 = {}
    if not isinstance(原文, dict):
        原文 = {}
    主题 = 原文.get("主题")
    字号 = 原文.get("字号")
    套 = 原文.get("套")
    结果 = {
        "主题": 主题 if 主题 in 允许主题 else 默认选择["主题"],
        "字号": 字号 if 字号 in 允许字号 else 默认选择["字号"],
        "套": 套 if 套 in 允许套 else 默认选择["套"],
        "色": _干净色(原文.get("色")),
    }
    干净 = json.dumps(结果, ensure_ascii=False, indent=2) + "\n"
    try:
        现有 = 选择文件.read_text(encoding="utf-8")
    except (OSError, UnicodeError):
        现有 = None
    if 现有 != 干净:
        _写下选择(结果)
    return 结果


def _干净色(值: object) -> dict:
    if not isinstance(值, dict):
        return {}
    结果 = {}
    for 键 in ("底", "字", "栏", "主", "选"):
        色 = 值.get(键)
        if isinstance(色, str) and re.fullmatch(r"#[0-9a-fA-F]{6}", 色):
            结果[键] = 色.lower()
    return 结果


def 保存选择(原文: str) -> dict | None:
    if not isinstance(原文, str) or len(原文) > 800:
        return None
    try:
        数据 = json.loads(原文)
    except json.JSONDecodeError:
        return None
    if not isinstance(数据, dict):
        return None
    主题 = 数据.get("主题")
    字号 = 数据.get("字号")
    套 = 数据.get("套")
    if 主题 not in 允许主题 or 字号 not in 允许字号 or 套 not in 允许套:
        return None
    结果 = {"主题": 主题, "字号": 字号, "套": 套, "色": _干净色(数据.get("色"))}
    _写下选择(结果)
    return 结果


class 舒格窗口(Gtk.Window):
    __gtype_name__ = "ShugeWindow"

    def __init__(self) -> None:
        super().__init__(title="舒格")
        self.set_default_size(1040, 680)
        self.connect("destroy", Gtk.main_quit)
        self.connect("notify::title", self._固定标题)
        self.connect("key-press-event", self._按键)
        self.选择 = 读取选择()
        self.地址 = 界面文件.resolve().as_uri()
        self._拉回次数 = 0
        self._联系人待办 = None
        self._翻译进行中 = False
        self._截图像 = None
        self._截图原文 = ""
        self._截图译文 = ""
        self._替换层 = None
        self._对照层 = None
        self._框选口令 = ""
        self._框选恢复 = None
        self._框选目标 = "中文"
        self._对话进行中 = False

        上下文 = WebKit2.WebContext.new_ephemeral()
        上下文.set_cache_model(WebKit2.CacheModel.DOCUMENT_VIEWER)
        上下文.set_spell_checking_enabled(False)

        浏览设置 = WebKit2.Settings()
        浏览设置.set_enable_javascript(True)
        浏览设置.set_javascript_can_open_windows_automatically(False)
        浏览设置.set_javascript_can_access_clipboard(False)
        浏览设置.set_allow_file_access_from_file_urls(False)
        浏览设置.set_allow_universal_access_from_file_urls(False)
        浏览设置.set_enable_dns_prefetching(False)
        浏览设置.set_enable_offline_web_application_cache(False)
        浏览设置.set_enable_page_cache(False)
        浏览设置.set_enable_plugins(False)
        浏览设置.set_enable_java(False)
        浏览设置.set_enable_webgl(False)
        浏览设置.set_enable_media(False)
        浏览设置.set_enable_media_stream(False)
        浏览设置.set_enable_developer_extras(False)
        浏览设置.set_media_playback_requires_user_gesture(True)

        内容 = WebKit2.UserContentManager()
        内容.register_script_message_handler("ui")
        内容.register_script_message_handler("contacts")
        内容.register_script_message_handler("translate")
        内容.register_script_message_handler("talk")
        内容.connect("script-message-received::ui", self._收到界面)
        内容.connect("script-message-received::contacts", self._收到联系人)
        内容.connect("script-message-received::translate", self._收到翻译)
        内容.connect("script-message-received::talk", self._收到对话)
        内容.add_script(
            WebKit2.UserScript.new(
                self._早期脚本(),
                WebKit2.UserContentInjectedFrames.TOP_FRAME,
                WebKit2.UserScriptInjectionTime.START,
                None,
                None,
            )
        )

        self.页面 = WebKit2.WebView(
            web_context=上下文,
            settings=浏览设置,
            user_content_manager=内容,
            default_content_security_policy=(
                "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'"
            ),
        )
        self.页面.connect("decide-policy", self._决定是否打开)
        self.页面.connect("create", self._不建新窗口)
        self.页面.connect("permission-request", self._拒绝权限)
        self.页面.connect("resource-load-started", self._拦资源)
        self.页面.connect("load-changed", self._载入变化)
        self.页面.connect("notify::title", self._固定标题)
        self.页面.connect("key-press-event", self._按键)
        self._登录已打开 = False
        self._翻译页面 = False
        self._页面层 = {}
        self._页面关掉 = set()
        self._页面缓存 = {}
        self._已译句 = {}
        self._页面定时 = 0
        self._会话口令 = ""
        self._会话恢复 = None
        self._页口令 = ""
        self._页恢复 = None
        self._页语言 = "中文"
        self._页面译进行中 = False
        self._登录页 = self._建登录页()
        self._分割 = Gtk.Paned(orientation=Gtk.Orientation.HORIZONTAL)
        self._分割.pack1(self.页面, True, False)
        self._分割.pack2(self._登录页, True, False)
        self.add(self._分割)
        self.页面.load_uri(self.地址)

    def _早期脚本(self) -> str:
        主题 = json.dumps(self.选择["主题"], ensure_ascii=False)
        字号 = json.dumps(self.选择["字号"], ensure_ascii=False)
        套 = json.dumps(self.选择["套"], ensure_ascii=False)
        色 = json.dumps(self.选择.get("色") or {}, ensure_ascii=True)
        return (
            "(function(){"
            f"window.__界面={{主题:{主题},字号:{字号},套:{套},色:{色}}};"
            "var apply=function(){"
            "var root=document.documentElement;"
            "if(!root){return;}"
            f"root.setAttribute('data-主题',{主题});"
            f"root.setAttribute('data-字号',{字号});"
            f"root.setAttribute('data-套',{套});"
            "};"
            "apply();"
            "document.addEventListener('readystatechange',apply);"
            "})();"
        )

    def _固定标题(self, *_args) -> None:
        if self.get_title() != "舒格":
            self.set_title("舒格")

    def _按键(self, _控件, 事件) -> bool:
        if 事件.keyval == Gdk.KEY_Escape and self._关掉浮层():
            return True
        状态 = 事件.state & Gtk.accelerator_get_default_mod_mask()
        if 状态 != Gdk.ModifierType.MOD1_MASK:
            return False
        if Gdk.KEY_1 <= 事件.keyval <= Gdk.KEY_6:
            序号 = int(事件.keyval - Gdk.KEY_1 + 1)
            self.页面.run_javascript(
                f"window.切换页面&&window.切换页面({序号})",
                None,
                None,
                None,
            )
            return True
        return False

    def _决定是否打开(self, _页面, 决定, 类型) -> bool:
        if 类型 in (
            WebKit2.PolicyDecisionType.NAVIGATION_ACTION,
            WebKit2.PolicyDecisionType.RESPONSE,
        ):
            地址 = 决定.get_request().get_uri()
            if 是本机界面(地址):
                return False
            决定.ignore()
            return True
        if 类型 == WebKit2.PolicyDecisionType.NEW_WINDOW_ACTION:
            决定.ignore()
            return True
        return False

    def _不建新窗口(self, *_args):
        return None

    def _拒绝权限(self, _页面, 请求) -> bool:
        请求.deny()
        return True

    def _拦资源(self, _页面, _资源, 请求) -> None:
        地址 = 请求.get_uri()
        if 是本机界面(地址) or 地址 == "about:blank":
            return
        请求.set_uri("about:blank")

    def _载入变化(self, 页面, 事件) -> None:
        if 事件 != WebKit2.LoadEvent.FINISHED:
            return
        地址 = 页面.get_uri() or ""
        if not 是本机界面(地址):
            self._拉回次数 += 1
            if self._拉回次数 <= 3:
                页面.load_uri(self.地址)
            return
        self._拉回次数 = 0
        主题 = json.dumps(self.选择["主题"], ensure_ascii=False)
        字号 = json.dumps(self.选择["字号"], ensure_ascii=False)
        套 = json.dumps(self.选择["套"], ensure_ascii=False)
        色 = json.dumps(self.选择.get("色") or {}, ensure_ascii=True)
        页面.run_javascript(
            f"window.应用界面&&window.应用界面({主题},{字号},{色},{套})",
            None,
            None,
            None,
        )

    def _收到界面(self, _管理, 结果) -> None:
        值 = 结果.get_js_value()
        if not 值.is_string():
            return
        原文 = 值.to_string()
        if len(原文) > 2000:
            return
        try:
            数据 = json.loads(原文)
        except json.JSONDecodeError:
            return
        if isinstance(数据, dict) and 数据.get("动作") == "打开柜子":
            口令 = 数据.get("口令") if isinstance(数据.get("口令"), str) else ""
            恢复码 = 数据.get("恢复码") if isinstance(数据.get("恢复码"), str) else ""
            数据.clear()
            if 口令 == "" and self._会话口令:
                口令 = self._会话口令
            if 口令 == "":
                self._回传开柜({"status": "请填写口令"})
                return
            宽, 高, 时区 = self._当前环境()
            threading.Thread(
                target=self._开柜线程,
                args=(口令, 恢复码 or None, 宽, 高, 时区),
                daemon=True,
            ).start()
            return
        if isinstance(数据, dict) and 数据.get("动作") in ("读取记录", "备份", "查看保护"):
            备份码 = 数据.get("备份码") if isinstance(数据.get("备份码"), str) else ""
            动作 = 数据.get("动作")
            数据.clear()
            会话 = self._使用会话()
            if 会话 is None:
                self._回传设置({"status": "请先填写口令并打开。"})
                return
            口令, 恢复码 = 会话
            if 动作 == "备份":
                if 备份码 == "":
                    self._回传设置({"status": "请填写备份码"})
                    return
                GLib.idle_add(self._选择备份, 口令, 备份码)
                return
            宽, 高, 时区 = self._当前环境()
            线程 = self._保护线程 if 动作 == "查看保护" else self._记录线程
            threading.Thread(
                target=线程,
                args=(口令, 恢复码, 宽, 高, 时区),
                daemon=True,
            ).start()
            return
        if isinstance(数据, dict) and 数据.get("动作") == "官方登录":
            GLib.idle_add(self._执行官方登录, "whatsapp")
            return
        if isinstance(数据, dict) and 数据.get("动作") == "打开电报":
            GLib.idle_add(self._执行官方登录, "telegram")
            return
        if isinstance(数据, dict) and 数据.get("动作") in ("最近对话", "打开最近"):
            对话 = 数据.get("对话") if isinstance(数据.get("对话"), str) else ""
            动作 = 数据.get("动作")
            数据.clear()
            会话 = self._使用会话()
            if 会话 is None:
                self._回传登录({"status": "请先填写口令并打开。"})
                return
            口令, 恢复码 = 会话
            宽, 高, 时区 = self._当前环境()
            threading.Thread(
                target=self._最近线程,
                args=(动作, 口令, 恢复码 or None, 对话, 宽, 高, 时区),
                daemon=True,
            ).start()
            return
        if isinstance(数据, dict) and 数据.get("动作") == "翻译页面":
            语言 = 数据.get("我的语言") if isinstance(数据.get("我的语言"), str) else "中文"
            数据.clear()
            会话 = self._使用会话()
            if 会话 is None:
                self._回传登录({"status": "请先填写口令并打开。"})
                return
            if not self._登录已打开:
                self._回传登录({"status": "请先点「在本窗口扫码」，再用手机扫。"})
                return
            self._页口令, self._页恢复 = 会话
            self._页语言 = 语言.strip() or "中文"
            self._翻译页面 = True
            for 序号, 层 in list(self._页面层.items()):
                self._页面关掉.add(序号)
                层.destroy()
            self._页面层.clear()
            self._页面关掉.clear()
            self._回传登录({"status": "译文会写在右边原句下面。同一句不再重复发送。发送仍由你自己点。"})
            self._登录页.run_javascript(self._当前收集脚本(), None, self._收集完成, True)
            if not self._页面定时:
                self._页面定时 = GLib.timeout_add_seconds(3, self._再读右边)
            return
        已存 = 保存选择(原文)
        if 已存 is not None:
            self.选择 = 已存

    def _使用会话(self):
        if not self._会话口令:
            return None
        return self._会话口令, self._会话恢复

    def _回传开柜(self, 数据: dict) -> None:
        正文 = json.dumps(数据, ensure_ascii=True)
        self.页面.run_javascript(
            f"window.显示开柜&&window.显示开柜({正文})",
            None,
            None,
            None,
        )

    def _开柜线程(self, 口令: str, 恢复码, 宽: int, 高: int, 时区: str) -> None:
        try:
            回复 = Cabinet(柜子文件).open(口令, 宽, 高, 时区, 恢复码)
        except UnlockError:
            self._会话口令 = ""
            self._会话恢复 = None
            GLib.idle_add(self._回传开柜, {"status": "无法打开柜子"})
            return
        except CabinetError as exc:
            GLib.idle_add(self._回传开柜, {"status": str(exc)})
            return
        except Exception:
            GLib.idle_add(self._回传开柜, {"status": "没有打开。"})
            return
        if 回复.get("status") == "需要二次验证":
            self._会话口令 = 口令
            self._会话恢复 = None
            GLib.idle_add(self._回传开柜, self._二次验证说明(宽, 高, 时区))
            return
        self._会话口令 = 口令
        self._会话恢复 = 恢复码
        GLib.idle_add(self._回传开柜, {"status": "已打开。这次不用再填。关掉窗口后，下次再填一次。"})

    def _回传设置(self, 数据: dict) -> None:
        正文 = json.dumps(数据, ensure_ascii=True)
        self.页面.run_javascript(
            f"window.显示设置&&window.显示设置({正文})",
            None,
            None,
            None,
        )

    def _选择备份(self, 口令: str, 恢复码) -> bool:
        对话框 = Gtk.FileChooserDialog(
            title="备份柜子",
            parent=self,
            action=Gtk.FileChooserAction.SAVE,
        )
        对话框.set_modal(True)
        对话框.set_current_folder(str(目录.parent))
        对话框.set_current_name("数据柜-备份.cabinet")
        对话框.add_button("取消", Gtk.ResponseType.CANCEL)
        对话框.add_button("确定", Gtk.ResponseType.ACCEPT)
        结果 = 对话框.run()
        路径 = 对话框.get_filename() if 结果 == Gtk.ResponseType.ACCEPT else None
        对话框.destroy()
        if not 路径:
            self._回传设置({"status": "已取消"})
            return False
        宽, 高, 时区 = self._当前环境()
        threading.Thread(
            target=self._备份线程,
            args=(口令, 恢复码, 路径, 宽, 高, 时区),
            daemon=True,
        ).start()
        return False

    def _保护线程(self, 口令: str, 恢复码, 宽: int, 高: int, 时区: str) -> None:
        try:
            回复 = Cabinet(柜子文件).security_status(口令, 宽, 高, 时区, 恢复码)
        except UnlockError:
            回复 = {"status": "无法打开柜子"}
        except CabinetError as exc:
            回复 = {"status": str(exc)}
        except Exception:
            回复 = {"status": "没有读到保护状态。"}
        if 回复.get("status") == "需要二次验证":
            回复 = self._二次验证说明(宽, 高, 时区)
        elif 回复.get("lines"):
            回复 = dict(回复)
            行 = list(回复["lines"])
            会话 = 目录 / "登录会话"
            if 会话.is_dir():
                行.append("扫码登录留在本机这个窗口里，不抄进柜子。")
            else:
                行.append("还没有留下扫码登录。")
            回复["lines"] = 行
        GLib.idle_add(self._回传设置, 回复)

    def _记录线程(self, 口令: str, 恢复码, 宽: int, 高: int, 时区: str) -> None:
        try:
            回复 = Cabinet(柜子文件).recent_audit(口令, 宽, 高, 时区, 恢复码)
        except UnlockError:
            回复 = {"status": "无法打开柜子"}
        except CabinetError as exc:
            回复 = {"status": str(exc)}
        except Exception:
            回复 = {"status": "没有读到记录。"}
        if 回复.get("status") == "需要二次验证":
            回复 = self._二次验证说明(宽, 高, 时区)
        GLib.idle_add(self._回传设置, 回复)

    def _备份线程(self, 口令: str, 恢复码, 路径: str, 宽: int, 高: int, 时区: str) -> None:
        try:
            回复 = Cabinet(柜子文件).export_backup(口令, 宽, 高, 时区, 路径, 恢复码)
        except UnlockError:
            回复 = {"status": "无法打开柜子"}
        except CabinetError as exc:
            回复 = {"status": str(exc)}
        except Exception:
            回复 = {"status": "没有备份。"}
        if 回复.get("status") == "需要二次验证":
            回复 = self._二次验证说明(宽, 高, 时区)
        GLib.idle_add(self._回传设置, 回复)

    def _回传登录(self, 数据: dict) -> None:
        正文 = json.dumps(数据, ensure_ascii=True)
        self.页面.run_javascript(
            f"window.显示登录&&window.显示登录({正文})",
            None,
            None,
            None,
        )

    def _建登录页(self) -> WebKit2.WebView:
        数据目录 = 登录数据目录()
        数据目录.mkdir(parents=True, exist_ok=True)
        数据管理 = WebKit2.WebsiteDataManager(base_data_directory=str(数据目录))
        上下文 = WebKit2.WebContext.new_with_website_data_manager(数据管理)
        上下文.set_cache_model(WebKit2.CacheModel.DOCUMENT_VIEWER)
        上下文.set_spell_checking_enabled(False)
        浏览设置 = WebKit2.Settings()
        浏览设置.set_enable_javascript(True)
        浏览设置.set_javascript_can_open_windows_automatically(False)
        浏览设置.set_javascript_can_access_clipboard(False)
        浏览设置.set_allow_file_access_from_file_urls(False)
        浏览设置.set_allow_universal_access_from_file_urls(False)
        浏览设置.set_enable_dns_prefetching(False)
        浏览设置.set_enable_offline_web_application_cache(False)
        浏览设置.set_enable_page_cache(False)
        浏览设置.set_enable_plugins(False)
        浏览设置.set_enable_java(False)
        浏览设置.set_enable_developer_extras(False)
        页面 = WebKit2.WebView(web_context=上下文, settings=浏览设置)
        页面.connect("decide-policy", self._登录是否打开)
        页面.connect("create", self._不建新窗口)
        页面.connect("permission-request", self._拒绝权限)
        页面.connect("resource-load-started", self._拦登录资源)
        页面.connect("notify::title", self._固定标题)
        return 页面

    def _登录是否打开(self, _页面, 决定, 类型) -> bool:
        if 类型 == WebKit2.PolicyDecisionType.NEW_WINDOW_ACTION:
            决定.ignore()
            return True
        if 类型 in (
            WebKit2.PolicyDecisionType.NAVIGATION_ACTION,
            WebKit2.PolicyDecisionType.RESPONSE,
        ):
            地址 = 决定.get_request().get_uri()
            if 是官方资源(地址):
                return False
            决定.ignore()
            return True
        return False

    def _拦登录资源(self, _页面, _资源, 请求) -> None:
        if 是官方资源(请求.get_uri()):
            return
        请求.set_uri("about:blank")

    def 收起登录页(self) -> None:
        self._登录页.hide()

    def _最近线程(self, 动作: str, 口令: str, 恢复码, 对话: str, 宽: int, 高: int, 时区: str) -> None:
        柜子 = Cabinet(柜子文件)
        try:
            if 动作 == "最近对话":
                回复 = 柜子.recent_peers(口令, 宽, 高, 时区, 恢复码)
                if 回复.get("status") == "需要二次验证":
                    GLib.idle_add(self._回传登录, self._二次验证说明(宽, 高, 时区))
                    return
                GLib.idle_add(self._回传登录, {"status": 回复.get("status") or "已列出", "最近": 回复.get("chats") or []})
                return
            目标 = 柜子.peer_target(口令, 宽, 高, 时区, 对话, 恢复码)
        except UnlockError:
            GLib.idle_add(self._回传登录, {"status": "无法打开柜子"})
            return
        except CabinetError as exc:
            GLib.idle_add(self._回传登录, {"status": str(exc)})
            return
        except Exception:
            GLib.idle_add(self._回传登录, {"status": "没有列出最近对话。"})
            return
        if 目标.get("status") == "需要二次验证":
            GLib.idle_add(self._回传登录, self._二次验证说明(宽, 高, 时区))
            return
        地址 = 电报这场(目标.get("peer") or "")
        if 地址:
            GLib.idle_add(self._打开这场, "telegram", 地址, 目标.get("title") or "")
        else:
            GLib.idle_add(self._打开这场, "whatsapp", 官方地址, 目标.get("title") or "")

    def _打开这场(self, 哪边: str, 地址: str, 标题: str) -> bool:
        self._登录页.show()
        self._分割.set_position(420)
        self._登录页.load_uri(地址)
        self._当前官方 = 哪边
        self._登录已打开 = True
        if 哪边 != "whatsapp":
            self._翻译页面 = False
        名字 = "电报" if 哪边 == "telegram" else "WhatsApp"
        self._回传登录({"status": f"已打开{名字}里的「{标题}」。登录留在本机。"})
        return False

    def _执行官方登录(self, 哪边: str = "whatsapp") -> bool:
        self._登录页.show()
        self._分割.set_position(420)
        地址 = 电报地址 if 哪边 == "telegram" else 官方地址
        名字 = "电报" if 哪边 == "telegram" else "WhatsApp"
        if getattr(self, "_当前官方", "") != 哪边:
            self._登录页.load_uri(地址)
            self._当前官方 = 哪边
        self._登录已打开 = True
        if 哪边 != "whatsapp":
            self._翻译页面 = False
        self._回传登录(
            {
                "status": f"右边是{名字}自己的页面。登录留在这台电脑。口令和恢复码不写进这里。聊天不抄进柜子。"
            }
        )
        return False

    def _当前收集脚本(self) -> str:
        if getattr(self, "_当前官方", "") == "telegram":
            return 电报收集脚本
        return 收集脚本

    def _再读右边(self) -> bool:
        if not self._翻译页面:
            self._页面定时 = 0
            return False
        if not self._页面译进行中:
            self._登录页.run_javascript(self._当前收集脚本(), None, self._收集完成, False)
        return True

    def _框数(self, 值) -> int | None:
        if isinstance(值, bool) or not isinstance(值, (int, float)):
            return None
        数 = int(值)
        if 数 < -4000 or 数 > 8000:
            return None
        return 数

    def _摆译文(self, 序号: str, 左: int, 上: int, 宽: int, 高: int, 原文: str, 译文: str, 可见: bool = True) -> None:
        if 序号 in self._页面关掉:
            return
        窗 = self._登录页.get_window()
        if 窗 is None:
            return
        原点 = 窗.get_origin()
        原点左, 原点上 = int(原点[-2]), int(原点[-1])
        层 = self._页面层.get(序号)
        if not 可见:
            if 层 is not None:
                层.hide()
            return
        屏左 = 原点左 + 左
        屏上 = 原点上 + 上
        if 层 is None:
            层 = 替换层(屏左, 屏上, max(宽, 80), max(高, 28), 原文, 译文)
            层.connect("destroy", self._页面层没了, 序号)
            self._页面层[序号] = 层
            层.显示(False)
            return
        层.show()
        层.move(屏左, 屏上)
        层.resize(max(宽, 80), max(高, 28))

    def _页面层没了(self, 层, 序号: str) -> None:
        if self._页面层.get(序号) is 层:
            self._页面层.pop(序号, None)
        self._页面关掉.add(序号)

    def _挪已有译文(self, 位置) -> None:
        if not isinstance(位置, list):
            return
        for 项 in 位置:
            if not isinstance(项, dict):
                continue
            号 = 项.get("序号")
            缓存 = self._页面缓存.get(号) if isinstance(号, str) else None
            左, 上 = self._框数(项.get("左")), self._框数(项.get("上"))
            宽, 高 = self._框数(项.get("宽")), self._框数(项.get("高"))
            if 缓存 is None or None in (左, 上, 宽, 高):
                continue
            self._摆译文(号, 左, 上, 宽, 高, 缓存[0], 缓存[1], bool(项.get("可见", True)))

    def _收集完成(self, 页面, 异步, 手动) -> None:
        try:
            结果 = 页面.run_javascript_finish(异步)
            值 = 结果.get_js_value() if 结果 is not None else None
        except Exception:
            self._回传登录({"status": "右边页面没有读到字。请先点开一场聊天再点一次。"})
            return
        if 值 is None or not 值.is_string():
            self._回传登录({"status": "右边页面没有读到字。请先点开一场聊天再点一次。"})
            return
        原文 = 值.to_string()
        if len(原文) > 20000:
            return
        try:
            数据 = json.loads(原文)
        except json.JSONDecodeError:
            self._回传登录({"status": "右边页面没有读到字。请先点开一场聊天再点一次。"})
            return
        if not isinstance(数据, dict):
            return
        if not 数据.get("主栏"):
            if 手动:
                self._回传登录({"status": "右边还没有打开聊天。先点开一场，看到对方的话再点一次。"})
            return
        句子 = 数据.get("句子") if isinstance(数据.get("句子"), list) else []
        待译 = []
        for 项 in 句子[:8]:
            if not isinstance(项, dict):
                continue
            号 = 项.get("序号")
            文 = 项.get("文字")
            左, 上 = self._框数(项.get("左")), self._框数(项.get("上"))
            框宽, 框高 = self._框数(项.get("宽")), self._框数(项.get("高"))
            if not isinstance(号, str) or not 号.isdigit():
                continue
            if not isinstance(文, str) or not 文.strip() or len(文) > 4000:
                continue
            if None in (左, 上, 框宽, 框高):
                continue
            谁 = 项.get("谁") if 项.get("谁") in ("我", "对方") else "对方"
            文 = 文.strip()
            编号 = 项.get("编号") if isinstance(项.get("编号"), str) else ""
            键 = 编号.strip() or 文
            已有 = self._已译句.get(键)
            if 已有:
                self._登录页.run_javascript(
                    显示脚本(json.dumps([{"序号": 号, "沿用": 已有[0], "译文": 已有[2]}], ensure_ascii=True)),
                    None, None, None,
                )
                continue
            待译.append({"序号": 号, "文字": 文, "谁": 谁, "键": 键, "左": 左, "上": 上, "宽": 框宽, "高": 框高})
        if not 待译:
            if 手动 and not 数据.get("块数") and not self._页面层:
                self._回传登录({"status": "聊天开着，但没对上对方的字。"})
            return
        if self._页面译进行中:
            return
        self._页面译进行中 = True
        宽, 高, 时区 = self._当前环境()
        threading.Thread(
            target=self._译页面线程,
            args=(待译, self._页口令, self._页恢复, self._页语言, 宽, 高, 时区),
            daemon=True,
        ).start()

    def _译页面线程(self, 待译: list, 口令: str, 恢复码, 语言: str, 宽: int, 高: int, 时区: str) -> None:
        柜子 = Cabinet(柜子文件)
        译出 = []
        失败 = []
        状态 = "已把右边看见的字译出。没有写入柜子，也没有代发。"
        try:
            for 项 in 待译:
                回复 = 柜子.translate(
                    口令,
                    宽,
                    高,
                    时区,
                    项["文字"],
                    "自动",
                    语言 or "中文",
                    恢复码,
                    remember=False,
                )
                if 回复.get("status") == "需要二次验证":
                    失败 = [项["序号"] for 项 in 待译]
                    译出 = []
                    状态 = ""
                    GLib.idle_add(self._页面译结束, [], 失败, self._二次验证说明(宽, 高, 时区))
                    return
                译文 = 回复.get("translation") or ""
                译出.append({
                    "序号": 项["序号"],
                    "键": 项["键"],
                    "谁": 项.get("谁") or "对方",
                    "文字": 项["文字"],
                    "译文": 译文,
                    "into": 语言 or "中文",
                    "左": 项["左"],
                    "上": 项["上"],
                    "宽": 项["宽"],
                    "高": 项["高"],
                })
        except UnlockError:
            失败 = [项["序号"] for 项 in 待译]
            译出 = []
            状态 = "无法打开柜子"
        except CabinetError as exc:
            失败 = [项["序号"] for 项 in 待译 if 项["序号"] not in {行["序号"] for 行 in 译出}]
            状态 = str(exc)
        except Exception:
            失败 = [项["序号"] for 项 in 待译 if 项["序号"] not in {行["序号"] for 行 in 译出}]
            状态 = "没有译出。请再点一次。"
        GLib.idle_add(self._页面译结束, 译出, 失败, {"status": 状态} if 状态 else None)

    def _页面译结束(self, 译出: list, 失败: list, 状态: dict | None) -> bool:
        self._页面译进行中 = False
        if 译出:
            self._登录页.run_javascript(显示脚本(json.dumps(译出, ensure_ascii=True)), None, None, None)
            for 项 in 译出:
                if 项.get("键"):
                    self._已译句[项["键"]] = (项["序号"], 项["文字"], 项["译文"])
                    while len(self._已译句) > 30:
                        self._已译句.pop(next(iter(self._已译句)))
                self._页面缓存[项["序号"]] = (项["文字"], 项["译文"])
        if 失败:
            self._登录页.run_javascript(放弃脚本(json.dumps(失败, ensure_ascii=True)), None, None, None)
        if 状态 and 状态.get("status") == "需要二次验证":
            self._回传登录(self._二次验证说明(*self._当前环境()))
            return False
        if 状态 is None:
            状态 = {}
        if 译出:
            状态 = dict(状态)
            状态["status"] = "译文已写在原句下面。只发了文字，没有写入柜子。发送仍由你自己点。"
            状态["句子"] = [
                {
                    "who": 项["谁"],
                    "text": 项["文字"],
                    "translation": 项["译文"],
                    "into": 项["into"],
                }
                for 项 in 译出
            ]
        if 状态.get("status"):
            self._回传登录(状态)
        return False

    def _当前环境(self) -> tuple[int, int, str]:
        屏 = self.get_screen()
        宽 = int(屏.get_width())
        高 = int(屏.get_height())
        try:
            时区 = Path("/etc/timezone").read_text(encoding="utf-8").strip()
        except OSError:
            时区 = "Asia/Shanghai"
        if not 时区:
            时区 = "Asia/Shanghai"
        return 宽, 高, 时区

    def _回传联系人(self, 数据: dict) -> None:
        正文 = json.dumps(数据, ensure_ascii=True)
        self.页面.run_javascript(
            f"window.显示联系人&&window.显示联系人({正文})",
            None,
            None,
            None,
        )

    def _二次验证说明(self, 宽: int, 高: int, 时区: str) -> dict:
        return {
            "status": (
                f"需要二次验证。这台电脑现在是 {宽}×{高}，时区 {时区}。"
                "和开柜时记下的不一样。把恢复码填进第二个框，再点一次。"
            )
        }

    def _选择文件(self, 保存: bool) -> str | None:
        动作 = Gtk.FileChooserAction.SAVE if 保存 else Gtk.FileChooserAction.OPEN
        对话框 = Gtk.FileChooserDialog(
            title="导出联系人" if 保存 else "导入联系人",
            parent=self,
            action=动作,
        )
        对话框.set_modal(True)
        对话框.set_current_folder(str(目录.parent))
        表格 = Gtk.FileFilter()
        表格.set_name("csv")
        表格.add_pattern("*.csv")
        对话框.add_filter(表格)
        全部 = Gtk.FileFilter()
        全部.set_name("全部")
        全部.add_pattern("*")
        对话框.add_filter(全部)
        对话框.add_button("取消", Gtk.ResponseType.CANCEL)
        对话框.add_button("确定", Gtk.ResponseType.ACCEPT)
        if 保存:
            对话框.set_current_name("联系人.csv")
        结果 = 对话框.run()
        路径 = 对话框.get_filename() if 结果 == Gtk.ResponseType.ACCEPT else None
        对话框.destroy()
        return 路径

    def _收到联系人(self, _管理, 结果) -> None:
        值 = 结果.get_js_value()
        if not 值.is_string():
            return
        原文 = 值.to_string()
        if len(原文) > 8000:
            return
        try:
            数据 = json.loads(原文)
        except json.JSONDecodeError:
            return
        if not isinstance(数据, dict):
            return
        动作名 = 数据.get("动作")
        数据.clear()
        会话 = self._使用会话()
        if 会话 is None:
            self._回传联系人({"status": "请先填写口令并打开。"})
            return
        口令, 恢复码 = 会话
        if 动作名 not in ("导入", "导出"):
            return
        if self._联系人待办 is not None:
            return
        self._联系人待办 = (口令, 恢复码, 动作名)
        GLib.idle_add(self._执行联系人)

    def _执行联系人(self) -> bool:
        待办 = self._联系人待办
        self._联系人待办 = None
        if 待办 is None:
            return False
        口令, 恢复码, 动作名 = 待办
        宽, 高, 时区 = self._当前环境()
        柜子 = Cabinet(柜子文件)
        try:
            if 动作名 == "导入":
                预检 = 柜子.open(口令, 宽, 高, 时区, 恢复码)
                if 预检.get("status") == "需要二次验证":
                    self._回传联系人(self._二次验证说明(宽, 高, 时区))
                    return False
                路径 = self._选择文件(False)
                if not 路径:
                    self._回传联系人({"status": "已取消", "contacts": 预检.get("contacts", [])})
                    return False
                文本 = Path(路径).read_text(encoding="utf-8")
                回复 = 柜子.import_csv(口令, 宽, 高, 时区, 文本, 恢复码)
            else:
                回复 = 柜子.export_csv(口令, 宽, 高, 时区, 恢复码)
                if 回复.get("status") == "需要二次验证":
                    self._回传联系人(self._二次验证说明(宽, 高, 时区))
                    return False
                if 回复.get("status") == "已导出":
                    路径 = self._选择文件(True)
                    if not 路径:
                        self._回传联系人({"status": "已取消", "contacts": 回复.get("contacts", [])})
                        return False
                    Path(路径).write_text(回复["csv"], encoding="utf-8")
                    回复 = {
                        "status": "已导出",
                        "count": 回复["count"],
                        "contacts": 回复["contacts"],
                    }
        except UnlockError:
            self._回传联系人({"status": "无法打开柜子"})
            return False
        except CabinetError as exc:
            self._回传联系人({"status": str(exc)})
            return False
        except OSError:
            self._回传联系人({"status": "文件没有读写成功"})
            return False
        if 回复.get("status") == "需要二次验证":
            self._回传联系人(self._二次验证说明(宽, 高, 时区))
            return False
        self._回传联系人(回复)
        return False

    def _回传翻译(self, 数据: dict) -> None:
        正文 = json.dumps(数据, ensure_ascii=True)
        self.页面.run_javascript(
            f"window.显示翻译&&window.显示翻译({正文})",
            None,
            None,
            None,
        )

    def _做出翻译(self, 待办: tuple) -> dict:
        口令, 恢复码, 动作名, 地址, 钥匙, 原文内容, 源语言, 目标语言, 宽, 高, 时区, 语气 = 待办
        柜子 = Cabinet(柜子文件)
        if 动作名 == "读取":
            回复 = 柜子.read_translate(口令, 宽, 高, 时区, 恢复码)
        elif 动作名 == "保存接口":
            回复 = 柜子.save_translate_api(口令, 宽, 高, 时区, 地址, 钥匙, 恢复码)
        else:
            回复 = 柜子.translate(
                口令,
                宽,
                高,
                时区,
                原文内容,
                源语言,
                目标语言,
                恢复码,
                tone=语气,
            )
        if 回复.get("status") == "需要二次验证":
            return self._二次验证说明(宽, 高, 时区)
        return 回复

    def _翻译线程(self, 待办: tuple) -> None:
        try:
            回复 = self._做出翻译(待办)
        except UnlockError:
            回复 = {"status": "无法打开柜子"}
        except CabinetError as exc:
            回复 = {"status": str(exc)}
        except Exception:
            回复 = {"status": "没有完成。请再点一次。"}
        GLib.idle_add(self._翻译结束, 回复)

    def _翻译结束(self, 回复: dict) -> bool:
        self._翻译进行中 = False
        if 回复.get("status") == "已保存":
            回复 = dict(回复)
            回复["status"] = "已保存。钥匙只在柜子里，这里不再显示。"
        elif 回复.get("status") == "已读取" and 回复.get("has_key"):
            回复 = dict(回复)
            回复["status"] = "已读取。接口已保存在柜子里。"
        elif 回复.get("status") == "已读取":
            回复 = dict(回复)
            回复["status"] = "已读取。还没有填写接口。"
        self._回传翻译(回复)
        return False

    def _收到翻译(self, _管理, 结果) -> None:
        值 = 结果.get_js_value()
        if not 值.is_string():
            return
        原文 = 值.to_string()
        if len(原文) > 20000:
            return
        try:
            数据 = json.loads(原文)
        except json.JSONDecodeError:
            return
        if not isinstance(数据, dict):
            return
        动作名 = 数据.get("动作")
        地址 = 数据.get("地址") if isinstance(数据.get("地址"), str) else ""
        钥匙 = 数据.get("钥匙") if isinstance(数据.get("钥匙"), str) else ""
        原文内容 = 数据.get("原文") if isinstance(数据.get("原文"), str) else ""
        源语言 = 数据.get("源语言") if isinstance(数据.get("源语言"), str) else ""
        目标语言 = 数据.get("目标语言") if isinstance(数据.get("目标语言"), str) else ""
        语气 = 数据.get("语气") if isinstance(数据.get("语气"), str) else ""
        if len(语气) > 20:
            语气 = ""
        数据.clear()
        if 动作名 in ("并排", "复制原文", "复制译文", "复制截图"):
            self._处理截图本机(动作名)
            return
        会话 = self._使用会话()
        if 会话 is None:
            self._回传翻译({"status": "请先填写口令并打开。"})
            return
        口令, 恢复码 = 会话
        if 动作名 not in ("读取", "保存接口", "翻译", "框选"):
            return
        if 动作名 == "框选":
            if self._翻译进行中:
                self._回传翻译({"status": "还在处理上一笔，请稍等。"})
                return
            self._框选口令 = 口令
            self._框选恢复 = 恢复码
            self._框选目标 = 目标语言 or "中文"
            self.hide()
            打开框选(self._框选完成, self._框选取消)
            return
        if self._翻译进行中:
            self._回传翻译({"status": "还在处理上一笔，请稍等。"})
            return
        self._翻译进行中 = True
        宽, 高, 时区 = self._当前环境()
        待办 = (口令, 恢复码, 动作名, 地址, 钥匙, 原文内容, 源语言, 目标语言, 宽, 高, 时区, 语气)
        threading.Thread(target=self._翻译线程, args=(待办,), daemon=True).start()

    def _框选取消(self) -> None:
        self._框选口令 = ""
        self.show()
        self.present()
        self._回传翻译({"status": "已取消框选"})

    def _框选完成(self, x: int, y: int, 宽: int, 高: int) -> None:
        while Gtk.events_pending():
            Gtk.main_iteration_do(False)
        口令 = self._框选口令
        self._框选口令 = ""
        try:
            图, png = 截取(x, y, 宽, 高)
        except CabinetError as exc:
            self.show()
            self.present()
            self._回传翻译({"status": str(exc)})
            return
        self._截图像 = 图
        self.show()
        self.present()
        self._翻译进行中 = True
        self._回传翻译({"status": "正在识别框里的字，请稍等。这一小块图会发给你保存的接口。"})
        屏宽, 屏高, 时区 = self._当前环境()
        待办 = (口令, self._框选恢复, png, self._框选目标, 屏宽, 屏高, 时区, (x, y, 宽, 高))
        threading.Thread(target=self._截图线程, args=(待办,), daemon=True).start()

    def _截图线程(self, 待办: tuple) -> None:
        口令, 恢复码, png, 目标, 屏宽, 屏高, 时区, 框 = 待办
        try:
            回复 = Cabinet(柜子文件).translate_image(口令, 屏宽, 屏高, 时区, png, 目标, 恢复码)
        except UnlockError:
            回复 = {"status": "无法打开柜子"}
        except CabinetError as exc:
            回复 = {"status": str(exc)}
        except Exception:
            回复 = {"status": "没有完成。请再点一次。"}
        GLib.idle_add(self._截图结束, 回复, 框)

    def _截图结束(self, 回复: dict, 框: tuple) -> bool:
        self._翻译进行中 = False
        if 回复.get("status") == "需要二次验证":
            self._回传翻译(self._二次验证说明(*self._当前环境()))
            return False
        if 回复.get("status") == "已翻译":
            self._截图原文 = 回复.get("原文") or ""
            self._截图译文 = 回复.get("translation") or ""
            self._显示替换(框)
            回复 = dict(回复)
            if self._截图原文.strip() == self._截图译文.strip():
                回复["status"] = "框里只认出这一小段，译文仍和原文一样。请把框拖大，框住完整的一行后再试。"
            else:
                回复["status"] = "译文已盖住框内。点文字换回原文。按 Esc 或点关闭去掉这层。"
        self._回传翻译(回复)
        return False

    def _关掉浮层(self) -> bool:
        关了 = False
        for 序号, 层 in list(self._页面层.items()):
            self._页面关掉.add(序号)
            层.destroy()
            关了 = True
        self._页面层.clear()
        if self._替换层 is not None:
            self._替换层.destroy()
            关了 = True
        if self._对照层 is not None:
            self._对照层.destroy()
            self._对照层 = None
            关了 = True
        return 关了

    def _替换层没了(self, 层) -> None:
        if self._替换层 is not 层:
            return
        self._替换层 = None
        self._回传翻译(
            {
                "status": "已关掉框内译文。",
                "原文": self._截图原文,
                "translation": self._截图译文,
            }
        )

    def _显示替换(self, 框: tuple) -> None:
        if self._替换层 is not None:
            旧层 = self._替换层
            self._替换层 = None
            旧层.destroy()
        x, y, 宽, 高 = 框
        self._替换层 = 替换层(x, y, 宽, 高, self._截图原文, self._截图译文)
        self._替换层.connect("destroy", self._替换层没了)
        self._替换层.显示()

    def _处理截图本机(self, 动作名: str) -> None:
        if self._截图像 is None:
            self._回传翻译({"status": "请先框选"})
            return
        if 动作名 == "复制原文":
            复制文字(self._截图原文)
            self._回传翻译({"status": "已复制原文", "原文": self._截图原文, "translation": self._截图译文})
            return
        if 动作名 == "复制译文":
            复制文字(self._截图译文)
            self._回传翻译({"status": "已复制译文", "原文": self._截图原文, "translation": self._截图译文})
            return
        if 动作名 == "复制截图":
            复制图片(self._截图像)
            self._回传翻译({"status": "已复制截图", "原文": self._截图原文, "translation": self._截图译文})
            return
        if self._对照层 is not None:
            self._对照层.destroy()
        self._对照层 = 对照层(self._截图像, self._截图原文, self._截图译文)
        self._对照层.show_all()
        self._回传翻译({"status": "已打开并排对照", "原文": self._截图原文, "translation": self._截图译文})

    def _回传对话(self, 数据: dict) -> None:
        正文 = json.dumps(数据, ensure_ascii=True)
        self.页面.run_javascript(
            f"window.显示对话&&window.显示对话({正文})",
            None,
            None,
            None,
        )

    def _收到对话(self, _管理, 结果) -> None:
        值 = 结果.get_js_value()
        if not 值.is_string():
            return
        原文 = 值.to_string()
        if len(原文) > 20000:
            return
        try:
            数据 = json.loads(原文)
        except json.JSONDecodeError:
            return
        if not isinstance(数据, dict):
            return
        动作名 = 数据.get("动作") if isinstance(数据.get("动作"), str) else ""
        其余 = {
            "搜索词": 数据.get("搜索词") if isinstance(数据.get("搜索词"), str) else "",
            "标题": 数据.get("标题") if isinstance(数据.get("标题"), str) else "",
            "参与人": 数据.get("参与人") if isinstance(数据.get("参与人"), str) else "",
            "对话": 数据.get("对话") if isinstance(数据.get("对话"), str) else "",
            "谁": 数据.get("谁") if isinstance(数据.get("谁"), str) else "",
            "内容": 数据.get("内容") if isinstance(数据.get("内容"), str) else "",
            "人设": 数据.get("人设") if isinstance(数据.get("人设"), str) else "",
            "人设名": 数据.get("人设名") if isinstance(数据.get("人设名"), str) else "",
            "人设说明": 数据.get("人设说明") if isinstance(数据.get("人设说明"), str) else "",
            "回复给": 数据.get("回复给") if isinstance(数据.get("回复给"), str) else "",
            "我的语言": 数据.get("我的语言") if isinstance(数据.get("我的语言"), str) else "中文",
            "对方语言": 数据.get("对方语言") if isinstance(数据.get("对方语言"), str) else "",
            "压缩": 数据.get("压缩") is True,
        }
        数据.clear()
        会话 = self._使用会话()
        if 会话 is None:
            self._回传对话({"status": "请先填写口令并打开。"})
            return
        口令, 恢复码 = 会话
        if 动作名 not in ("读取", "读取人设", "新增人设", "搜索", "新建", "打开", "记下", "自动回复", "语音"):
            return
        if self._对话进行中:
            self._回传对话({"status": "还在处理上一笔，请稍等。"})
            return
        if 动作名 == "语音":
            self._对话进行中 = True
            GLib.idle_add(self._执行语音)
            return
        if 动作名 == "自动回复":
            if not self._登录已打开:
                self._回传对话({"status": "请先在工作台打开右边，并点开一场聊天。"})
                return
            self._对话进行中 = True
            self._回复待办 = (口令, 恢复码, 其余, *self._当前环境())
            self._登录页.run_javascript(对上脚本, None, self._对上完成, None)
            return
        self._对话进行中 = True
        宽, 高, 时区 = self._当前环境()
        待办 = (口令, 恢复码, 动作名, 其余, 宽, 高, 时区)
        threading.Thread(target=self._对话线程, args=(待办,), daemon=True).start()

    def _对上完成(self, 页面, 异步, _数据) -> None:
        待办 = getattr(self, "_回复待办", None)
        self._回复待办 = None
        if 待办 is None:
            self._对话进行中 = False
            return
        try:
            结果 = 页面.run_javascript_finish(异步)
            值 = 结果.get_js_value() if 结果 is not None else None
            原文 = 值.to_string() if 值 is not None and 值.is_string() else ""
            数据 = json.loads(原文) if 原文 and len(原文) <= 20000 else {}
        except Exception:
            数据 = {}
        if not isinstance(数据, dict) or not 数据.get("开了"):
            self._对话进行中 = False
            self._回传对话({"status": "右边还没有打开一场聊天。点开之后再点快捷回复。"})
            return
        threading.Thread(target=self._对上回复线程, args=(待办, 数据), daemon=True).start()

    def _对上回复线程(self, 待办: tuple, 数据: dict) -> None:
        口令, 恢复码, 其余, 宽, 高, 时区 = 待办
        柜子 = Cabinet(柜子文件)
        try:
            标题 = 数据.get("标题") if isinstance(数据.get("标题"), str) else ""
            标题 = 标题.strip()[:40]
            对话号 = 数据.get("对话号") if isinstance(数据.get("对话号"), str) else ""
            对话号 = 对话号.strip()[:80] or 标题
            句子 = 数据.get("句子") if isinstance(数据.get("句子"), list) else []
            行 = []
            for 项 in 句子:
                if not isinstance(项, dict):
                    continue
                谁 = "我" if 项.get("谁") == "我" else 标题
                文 = 项.get("文字") if isinstance(项.get("文字"), str) else ""
                号 = 项.get("编号") if isinstance(项.get("编号"), str) else ""
                行.append({"who": 谁, "text": 文, "ref": 号 or 文[:40]})
            记下 = 柜子.remember_peer(口令, 宽, 高, 时区, 标题, 对话号, 行, 恢复码)
            if 记下.get("status") == "需要二次验证":
                GLib.idle_add(self._对话结束, self._二次验证说明(宽, 高, 时区))
                return
            对话 = 记下.get("chat") if isinstance(记下.get("chat"), dict) else {}
            人设 = 其余.get("人设") or ""
            if not 人设:
                人设页 = 柜子.read_studio(口令, 宽, 高, 时区, 恢复码)
                名单 = 人设页.get("personas") if isinstance(人设页, dict) else []
                if isinstance(名单, list) and 名单 and isinstance(名单[0], dict):
                    人设 = 名单[0].get("name") or ""
            回复 = 柜子.auto_reply(
                口令,
                宽,
                高,
                时区,
                对话.get("id") or "",
                标题,
                人设,
                其余.get("对方语言") or "",
                恢复码,
                compress=bool(其余.get("压缩")),
            )
            if isinstance(回复, dict):
                回复 = dict(回复)
                原状 = 回复.get("status") if isinstance(回复.get("status"), str) else ""
                if 原状.startswith("已写入这场对话"):
                    压缩说明 = "更早的内容已压成短记。" if 其余.get("压缩") else "未压缩，最近内容按原文带上。"
                    回复["status"] = f"已写入这场对话。已对上「{标题}」，只留在本机，不发到制作者那边。{压缩说明}"
        except UnlockError:
            回复 = {"status": "无法打开柜子"}
        except CabinetError as exc:
            回复 = {"status": str(exc)}
        except Exception:
            回复 = {"status": "没有对上右边这场对话。请点开聊天再试一次。"}
        GLib.idle_add(self._对话结束, 回复)

    def _选择语音(self) -> str | None:
        对话框 = Gtk.FileChooserDialog(
            title="选择语音",
            parent=self,
            action=Gtk.FileChooserAction.OPEN,
        )
        对话框.set_modal(True)
        对话框.set_current_folder(str(目录.parent))
        对话框.add_button("取消", Gtk.ResponseType.CANCEL)
        对话框.add_button("确定", Gtk.ResponseType.ACCEPT)
        结果 = 对话框.run()
        路径 = 对话框.get_filename() if 结果 == Gtk.ResponseType.ACCEPT else None
        对话框.destroy()
        return 路径

    def _执行语音(self) -> bool:
        try:
            路径 = self._选择语音()
            if not 路径:
                self._回传对话({"status": "已取消"})
                return False
            try:
                文字 = 识别语音(路径)
            except CabinetError as exc:
                self._回传对话({"status": str(exc)})
                return False
            self._回传对话({"status": "已转成文字", "文字": 文字})
            return False
        finally:
            self._对话进行中 = False

    def _对话线程(self, 待办: tuple) -> None:
        口令, 恢复码, 动作名, 其余, 宽, 高, 时区 = 待办
        柜子 = Cabinet(柜子文件)
        try:
            if 动作名 in ("读取", "读取人设"):
                回复 = 柜子.read_studio(口令, 宽, 高, 时区, 恢复码)
            elif 动作名 == "新增人设":
                回复 = 柜子.add_persona(口令, 宽, 高, 时区, 其余["人设名"], 其余["人设说明"], 恢复码)
            elif 动作名 == "搜索":
                回复 = 柜子.search_chats(口令, 宽, 高, 时区, 其余["搜索词"], 恢复码)
            elif 动作名 == "新建":
                回复 = 柜子.add_chat(口令, 宽, 高, 时区, 其余["标题"], 其余["参与人"], 恢复码)
            elif 动作名 == "打开":
                回复 = 柜子.open_chat(口令, 宽, 高, 时区, 其余["对话"], 恢复码)
            elif 动作名 == "记下":
                回复 = 柜子.add_line(
                    口令,
                    宽,
                    高,
                    时区,
                    其余["对话"],
                    其余["谁"],
                    其余["内容"],
                    恢复码,
                    mine_lang=其余["我的语言"] or "中文",
                    their_lang=其余["对方语言"],
                )
            else:
                回复 = 柜子.auto_reply(
                    口令,
                    宽,
                    高,
                    时区,
                    其余["对话"],
                    其余["回复给"],
                    其余["人设"],
                    其余["对方语言"],
                    恢复码,
                )
        except UnlockError:
            回复 = {"status": "无法打开柜子"}
        except CabinetError as exc:
            回复 = {"status": str(exc)}
        except Exception:
            回复 = {"status": "没有完成。请再点一次。"}
        GLib.idle_add(self._对话结束, 回复)

    def _对话结束(self, 回复: dict) -> bool:
        self._对话进行中 = False
        if 回复.get("status") == "需要二次验证":
            self._回传对话(self._二次验证说明(*self._当前环境()))
            return False
        if 回复.get("status") == "已读取":
            回复 = dict(回复)
            回复["status"] = "已读取。预设和对话都在本机柜子里。"
        elif 回复.get("status") == "已新增":
            回复 = dict(回复)
            回复["status"] = "已新增人设。"
        self._回传对话(回复)
        self._放进输入框(回复)
        return False

    def _放进输入框(self, 回复: dict) -> None:
        状态 = 回复.get("status")
        if not isinstance(状态, str) or not 状态.startswith("已写入这场对话"):
            return
        if not self._登录已打开:
            self._回传对话({"status": "草稿在左边这场对话里。请先在工作台打开右边，并点开一场聊天。"})
            return
        对话 = 回复.get("chat") if isinstance(回复.get("chat"), dict) else {}
        消息 = 对话.get("messages") if isinstance(对话.get("messages"), list) else []
        草稿 = ""
        for 项 in reversed(消息):
            if isinstance(项, dict) and 项.get("who") == "我" and isinstance(项.get("text"), str):
                草稿 = 项["text"].strip()
                break
        if not 草稿 or len(草稿) > 4000:
            return
        self._登录页.run_javascript(
            草稿脚本(json.dumps(草稿, ensure_ascii=True)),
            None,
            self._草稿完成,
            None,
        )

    def _草稿完成(self, 页面, 异步, _数据) -> None:
        try:
            结果 = 页面.run_javascript_finish(异步)
            值 = 结果.get_js_value() if 结果 is not None else None
            回执 = 值.to_string() if 值 is not None and 值.is_string() else ""
        except Exception:
            回执 = ""
        if 回执 == "已写":
            说明 = {"status": "草稿已放进右边输入框。发送请你自己点，程序不会代发。"}
        elif 回执 == "无框":
            说明 = {"status": "草稿在左边这场对话里。右边还没有输入框，请先点开一场聊天。"}
        else:
            说明 = {"status": "草稿在左边这场对话里。右边输入框没有接上，没有代发。"}
        self._回传对话(说明)
        self._回传登录(说明)


def main() -> int:
    if not 界面文件.is_file():
        raise SystemExit("找不到本机页面")
    窗口 = 舒格窗口()
    窗口.show_all()
    窗口.收起登录页()
    Gtk.main()
    return 0
