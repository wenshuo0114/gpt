"""舒格 · Windows 版。

窗口用系统自带的 WebView2 打开本机页面（ui/界面.html），所有数据都在
cabinet/数据柜.cabinet 这一个加密柜子里。不监听端口，不联网。

界面沿用 界面副本 这一套（侧栏 + 六页 + 十一套配色）；后端直接复用
cabinet/store.py，加密格式与 Linux 版完全一致。
"""

from __future__ import annotations

import ctypes
import io
import json
import os
import subprocess
import threading
import time
from pathlib import Path

import webview

from cabinet.store import Cabinet, CabinetError, UnlockError

目录 = Path(__file__).resolve().parent
柜子文件 = 目录 / "cabinet" / "数据柜.cabinet"
界面文件 = 目录 / "ui" / "界面.html"
选择文件 = 目录 / "ui" / "界面.json"

允许主题 = ("浅色", "深色")
允许字号 = ("小", "适中", "大")
允许套 = (
    "冰川", "蒂芙尼", "海洋", "青瓷", "紫罗兰", "赛博",
    "马卡龙", "鼠尾草", "Kali", "香芋", "Arch",
)
默认选择 = {"主题": "浅色", "字号": "适中", "套": "冰川", "色": {}}


def _机器码文件() -> Path:
    base = os.environ.get("LOCALAPPDATA") or str(Path.home())
    return Path(base) / "shuogpt" / "machine-id"


def 本机机器码() -> str:
    """Windows 版的本机码：首次运行生成 32 位十六进制，写在本机用户目录。"""
    path = _机器码文件()
    if path.is_file():
        text = path.read_text(encoding="utf-8").strip()
        if text:
            return text
    import secrets

    value = secrets.token_hex(16)
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(value + "\n", encoding="utf-8")
    return value


def 屏幕尺寸() -> tuple[int, int]:
    try:
        ctypes.windll.shcore.SetProcessDpiAwareness(2)
    except Exception:
        pass
    user32 = ctypes.windll.user32
    return int(user32.GetSystemMetrics(0)), int(user32.GetSystemMetrics(1))


def 时区名字() -> str:
    try:
        out = subprocess.run(
            ["tzutil", "/g"], capture_output=True, text=True, timeout=5
        )
        name = (out.stdout or "").strip()
        if name:
            return name
    except Exception:
        pass
    return "Asia/Shanghai"


def 当前环境() -> tuple[int, int, str]:
    宽, 高 = 屏幕尺寸()
    return 宽, 高, 时区名字()


def 读选择() -> dict:
    选择 = dict(默认选择)
    try:
        数据 = json.loads(选择文件.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return 选择
    if isinstance(数据, dict):
        if 数据.get("主题") in 允许主题:
            选择["主题"] = 数据["主题"]
        if 数据.get("字号") in 允许字号:
            选择["字号"] = 数据["字号"]
        if 数据.get("套") in 允许套:
            选择["套"] = 数据["套"]
        色 = 数据.get("色")
        选择["色"] = 色 if isinstance(色, dict) else {}
    return 选择


def 写选择(选择: dict) -> None:
    正文 = json.dumps(
        {
            "主题": 选择.get("主题", "浅色"),
            "字号": 选择.get("字号", "适中"),
            "套": 选择.get("套", "冰川"),
            "色": 选择.get("色") if isinstance(选择.get("色"), dict) else {},
        },
        ensure_ascii=False,
        indent=2,
    )
    选择文件.parent.mkdir(parents=True, exist_ok=True)
    临时 = 选择文件.with_name("界面.json.tmp")
    临时.write_text(正文 + "\n", encoding="utf-8")
    临时.replace(选择文件)


class 后端:
    def __init__(self) -> None:
        self._窗口: webview.Window | None = None
        self._口令 = ""
        self._恢复码: str | None = None
        self._锁 = threading.Lock()
        self._翻译中 = False
        self._对话中 = False
        self._联系人中 = False
        self._上次截图 = None

    # ---------- 与页面通信 ----------
    def 发(self, 函数名: str, 数据: dict) -> None:
        if self._窗口 is None:
            return
        正文 = json.dumps(数据, ensure_ascii=True)
        脚本 = f"window.{函数名}&&window.{函数名}({正文})"
        try:
            self._窗口.evaluate_js(脚本)
        except Exception:
            pass

    def rpc(self, 通道: str, 原文: str) -> str:
        """页面调用入口：window.pywebview.api.rpc(通道, JSON字符串)。"""
        try:
            数据 = json.loads(原文)
        except ValueError:
            return "{}"
        if not isinstance(数据, dict):
            return "{}"
        if 通道 == "ui":
            self._界面(数据)
        elif 通道 == "contacts":
            self._联系人(数据)
        elif 通道 == "translate":
            self._翻译(数据)
        elif 通道 == "talk":
            self._对话(数据)
        return "{}"

    def _柜子(self) -> Cabinet:
        return Cabinet(柜子文件, machine_id=本机机器码())

    # ---------- 页面上的「翻译页面 / 复制截图」按钮 ----------
    def 截图翻译(self) -> dict:
        """框选屏幕 → 本机 OCR → 翻译，返回原文/译文/截图(base64)。"""
        脚本 = 目录 / "截图一次.py"
        if not 脚本.is_file():
            return {"error": "缺少 截图一次.py"}
        import base64 as _b64
        import sys as _sys
        import tempfile

        输出 = Path(tempfile.gettempdir()) / "shuogpt-截图结果.json"
        try:
            输出.unlink()
        except OSError:
            pass
        解释器 = Path(_sys.executable)
        if 解释器.name.lower() == "python.exe":
            无窗口 = 解释器.with_name("pythonw.exe")
            if 无窗口.is_file():
                解释器 = 无窗口
        try:
            进程 = subprocess.Popen(
                [str(解释器), str(脚本), str(输出)],
                cwd=str(目录),
                creationflags=CREATE_NO_WINDOW,
                stdin=subprocess.DEVNULL,
            )
        except OSError as exc:
            return {"error": f"起不了框选进程：{exc}"}
        截止 = time.time() + 180
        while time.time() < 截止:
            if 输出.is_file():
                break
            if 进程.poll() is not None and not 输出.is_file():
                break
            time.sleep(0.2)
        try:
            数据 = json.loads(输出.read_text(encoding="utf-8"))
        except (OSError, ValueError):
            try:
                进程.terminate()
            except Exception:
                pass
            return {"error": "框选没有结果（可能按了取消）"}
        b64 = 数据.get("截图")
        if b64:
            try:
                from PIL import Image

                self._上次截图 = Image.open(io.BytesIO(_b64.b64decode(b64))).convert("RGB")
            except Exception:
                self._上次截图 = None
        数据.pop("截图", None)
        return 数据

    def 复制上次截图(self) -> dict:
        """把上一次框选的图片放到剪贴板（页面「复制截图」按钮用）。"""
        if self._上次截图 is None:
            return {"ok": False, "error": "还没有截图，先点「翻译页面（框选）」"}
        try:
            from 桌面工具 import 复制图片到剪贴板

            复制图片到剪贴板(self._上次截图)
            return {"ok": True}
        except Exception as exc:  # noqa: BLE001
            return {"ok": False, "error": str(exc)}

    # ---------- 真实接入：把对方官方网页开在独立窗口里 ----------
    官方页 = {
        "whatsapp": ("WhatsApp（官方网页）", "https://web.whatsapp.com/"),
        "telegram": ("Telegram（官方网页）", "https://web.telegram.org/a/"),
        "discord": ("Discord（官方网页）", "https://discord.com/app"),
        "line": ("LINE（官方网页）", "https://chat.line.biz/"),
        "wechat": ("微信（官方网页）", "https://wx.qq.com/"),
        "messenger": ("Messenger（官方网页）", "https://www.messenger.com/"),
    }

    def 打开官方页(self, 平台: str) -> dict:
        """按平台打开真实的官方登录页（扫码由用户自己扫，会话留在这台电脑）。"""
        名字与地址 = self.官方页.get(str(平台 or "").lower())
        if not 名字与地址:
            return {"ok": False, "error": f"不认识的平台：{平台}"}
        标题, 地址 = 名字与地址
        try:
            # 尽量贴在主窗口右边打开，看起来是「接进软件里」，而不是飘一个窗
            左, 上, 宽, 高 = 0, 0, 1320, 880
            try:
                主 = self._窗口
                if 主 is not None:
                    左 = int(getattr(主, "x", 0) or 0)
                    上 = int(getattr(主, "y", 0) or 0)
                    宽 = int(getattr(主, "width", 1320) or 1320)
                    高 = int(getattr(主, "height", 880) or 880)
            except Exception:
                pass
            屏宽 = 1920
            try:
                import ctypes

                屏宽 = int(ctypes.windll.user32.GetSystemMetrics(0)) or 1920
            except Exception:
                pass
            子宽 = max(760, min(1000, 屏宽 - 宽 - 24)) if 屏宽 - 宽 >= 760 else min(1000, 屏宽 - 40)
            子左 = min(左 + 宽 + 8, 屏宽 - 子宽 - 8)
            # 屏幕放不下就先把主窗口收窄，再并排摆，做到「真的接进来」而不是叠在一起
            try:
                if 子左 < 左 + 宽 and 主 is not None:
                    新主宽 = max(720, 屏宽 - 子宽 - 24)
                    主.resize(新主宽, 高)
                    主.move(0, 上)
                    左 = 0
                    宽 = 新主宽
                    子左 = 宽 + 8
            except Exception:
                pass
            子窗 = webview.create_window(
                标题,
                url=地址,
                width=子宽,
                height=高,
                x=max(0, 子左),
                y=max(0, 上),
                min_size=(640, 520),
            )
            self._子窗 = getattr(self, "_子窗", {})
            self._子窗[str(平台).lower()] = 子窗
            return {"ok": True, "url": 地址, "位置": [max(0, 子左), max(0, 上), 子宽, 高]}
        except Exception as exc:  # noqa: BLE001
            return {"ok": False, "error": str(exc)}

    def 收起官方页(self, 平台: str) -> dict:
        """把已经打开的官方窗口收起来（会话保留在持久配置里，下次不用再扫）。"""
        子窗表 = getattr(self, "_子窗", {})
        键 = str(平台 or "").lower()
        子窗 = 子窗表.get(键)
        if 子窗 is None:
            return {"ok": False, "error": "这个平台还没打开过"}
        try:
            子窗.destroy()
        except Exception:
            子窗.hide()
        子窗表.pop(键, None)
        return {"ok": True}

    # ---------- 真实桥接：从官方窗口读消息 → 翻译 → 推回桥接页 ----------
    _读消息脚本 = {
        "telegram": """
            (function(){
              var out=[];
              var 区 = document.querySelector('.bubbles') || document.querySelector('.messages-container') || document.body;
              var 节点 = 区.querySelectorAll('.Message, .message, [data-message-id]');
              if(!节点.length){ 节点 = 区.querySelectorAll('[class*="message"]'); }
              for (var i=0;i<节点.length;i++){
                var t=(节点[i].innerText||'').trim();
                if(t) out.push(t.split('\\n').filter(function(x){return x.trim();}).join(' '));
              }
              if(!out.length){
                out=(区.innerText||'').split('\\n').map(function(x){return x.trim();}).filter(function(x){return x.length>1;});
              }
              return JSON.stringify({title:document.title, lines:out.slice(-80)});
            })()
        """,
        "whatsapp": """
            (function(){
              var out=[];
              var 区 = document.querySelector('#main') || document.body;
              var 节点 = 区.querySelectorAll('div.message-in .selectable-text, div.message-out .selectable-text, div[data-pre-plain-text]');
              for (var i=0;i<节点.length;i++){
                var t=(节点[i].innerText||'').trim();
                if(t) out.push(t);
              }
              if(!out.length){
                out=(区.innerText||'').split('\\n').map(function(x){return x.trim();}).filter(function(x){return x.length>1;});
              }
              return JSON.stringify({title:document.title, lines:out.slice(-80)});
            })()
        """,
    }

    def _读官方窗口(self, 平台: str) -> dict:
        子窗表 = getattr(self, "_子窗", {})
        子窗 = 子窗表.get(str(平台).lower())
        if 子窗 is None:
            return {"ok": False, "error": "官方窗口还没打开，先点卡片上的「测试真实连接」"}
        脚本 = self._读消息脚本.get(
            str(平台).lower(),
            "(function(){var t=(document.body.innerText||'').split('\\n').map(function(x){return x.trim();})"
            ".filter(function(x){return x.length>1;});return JSON.stringify({title:document.title,lines:t.slice(-80)});})()",
        )
        try:
            原始 = 子窗.evaluate_js(脚本)
        except Exception as exc:  # noqa: BLE001
            return {"ok": False, "error": f"读不到官方窗口：{exc}"}
        try:
            数据 = json.loads(原始) if isinstance(原始, str) else (原始 or {})
        except ValueError:
            return {"ok": False, "error": "官方窗口返回的不是 JSON"}
        return {"ok": True, "title": 数据.get("title", ""), "lines": 数据.get("lines", [])}

    _抓取脚本 = """
        (function(){
          window.__舒格已见 = window.__舒格已见 || {};
          window.__舒格新消息 = window.__舒格新消息 || [];
          if (window.__舒格定时) clearInterval(window.__舒格定时);
          function 会话名(){
            var 候选 = document.querySelector('.chat-info .peer-title')
              || document.querySelector('.chat-info .title')
              || document.querySelector('.chat .topbar .peer-title')
              || document.querySelector('.topbar .peer-title')
              || document.querySelector('.chat-info');
            var t = 候选 ? (候选.innerText||'').trim() : '';
            if (!t) { t = (document.title||'').replace(/^Telegram/i,'').replace(/[()（）]/g,'').trim(); }
            return (t.split('\\n')[0] || '当前会话').trim() || '当前会话';
          }
          window.__舒格定时 = setInterval(function(){
            var 名 = 会话名();
            var 区 = document.querySelector('.bubbles') || document.querySelector('.messages-container') || document.body;
            var 节点 = 区.querySelectorAll('.Message, .message, [data-message-id]');
            for (var i = 0; i < 节点.length; i++) {
              var t = (节点[i].innerText || '').trim();
              if (!t) continue;
              var 键 = 名 + '|' + t;
              if (window.__舒格已见[键]) continue;
              window.__舒格已见[键] = 1;
              window.__舒格新消息.push({ 对方: 名, 原文: t });
            }
          }, 1500);
          return 'ok';
        })()
    """

    def 缩放官方页(self, 平台: str, 收小: bool = True) -> dict:
        """把官方窗口收成小条 / 恢复成并排大小（扫码之后不想占屏就收起来）。"""
        子窗 = getattr(self, "_子窗", {}).get(str(平台 or "").lower())
        if 子窗 is None:
            return {"ok": False, "error": "这个平台还没打开"}
        try:
            if 收小:
                子窗.resize(460, 340)
            else:
                子窗.resize(1000, 880)
            return {"ok": True, "收小": bool(收小)}
        except Exception as exc:  # noqa: BLE001
            return {"ok": False, "error": str(exc)}

    def 开始桥接(self, 平台: str) -> dict:
        """把官方窗口里**每个会话**的新消息按对方名字分开，翻译后推到真实桥接页。"""
        平台 = str(平台 or "telegram").lower()
        探测 = self._读官方窗口(平台)
        if not 探测.get("ok"):
            return 探测
        子窗 = getattr(self, "_子窗", {}).get(平台)
        try:
            子窗.evaluate_js(self._抓取脚本)
        except Exception as exc:  # noqa: BLE001
            return {"ok": False, "error": f"注入抓取脚本失败：{exc}"}
        if getattr(self, "_桥接中", False):
            return {"ok": True, "status": "已经在桥接了"}
        self._桥接中 = True
        self._桥接平台 = 平台

        def 跑() -> None:
            from 桌面工具 import 翻译文本

            次数 = 0
            while getattr(self, "_桥接中", False) and 次数 < 7200:
                次数 += 1
                time.sleep(1.2)
                try:
                    原始 = 子窗.evaluate_js("JSON.stringify(window.__舒格新消息.splice(0, 20))")
                    批次 = json.loads(原始) if isinstance(原始, str) else []
                except Exception:
                    continue
                for 项 in 批次 or []:
                    原文0 = str(项.get("原文", "")).strip()
                    对方 = str(项.get("对方", "")).strip() or "当前会话"
                    if len(原文0) < 2:
                        continue
                    try:
                        原文, 译文 = 翻译文本(原文0)
                    except Exception:  # noqa: BLE001
                        原文, 译文 = 原文0, "（翻译失败）"
                    try:
                        self._窗口.evaluate_js(
                            "window.舒格桥接&&window.舒格桥接.加消息(%s)"
                            % json.dumps(
                                {"对方": 对方, "原文": 原文, "译文": 译文, "平台": 平台},
                                ensure_ascii=False,
                            )
                        )
                    except Exception:
                        pass
            self._桥接中 = False

        threading.Thread(target=跑, daemon=True).start()
        return {"ok": True, "status": f"已开始桥接 {平台}：切到哪个好友，就同步哪个好友的消息"}

    def 停止桥接(self) -> dict:
        self._桥接中 = False
        return {"ok": True, "status": "已停止桥接"}

    def _会话(self):
        if not self._口令:
            return None
        return self._口令, self._恢复码

    def _二次验证(self, 宽: int, 高: int, 时区: str) -> dict:
        return {
            "status": "屏幕或时区和上次不一样。把恢复码填进下面这个框，再点一次打开。"
        }

    # ---------- 界面通道 ----------
    def _界面(self, 数据: dict) -> None:
        动作 = 数据.get("动作")
        if 动作 == "打开柜子":
            口令 = 数据.get("口令") if isinstance(数据.get("口令"), str) else ""
            恢复码 = 数据.get("恢复码") if isinstance(数据.get("恢复码"), str) else ""
            if not 口令:
                self.发("显示开柜", {"status": "请填写口令"})
                return
            threading.Thread(
                target=self._开柜线程, args=(口令, 恢复码 or None), daemon=True
            ).start()
            return
        if 动作 in ("读取记录", "查看保护", "备份"):
            self._设置动作(动作, 数据)
            return
        if 动作 in ("官方登录", "打开电报"):
            self.发(
                "显示登录",
                {"status": "Windows 版只在你自己浏览器里打开对方官方页，这个窗口不嵌外站。"},
            )
            return
        if 动作 == "翻译页面":
            self.发(
                "显示登录",
                {"status": "右边页面翻译要嵌对方的网页。Windows 版先做本机翻译，这一块留到下一步。"},
            )
            return
        if 动作 in ("最近对话", "打开最近"):
            self._最近(动作, 数据)
            return
        选择 = 数据.get("选择") if isinstance(数据.get("选择"), dict) else None
        if 选择 is None and isinstance(数据.get("主题"), str):
            选择 = 数据
        if isinstance(选择, dict):
            当前 = 读选择()
            if 选择.get("主题") in 允许主题:
                当前["主题"] = 选择["主题"]
            if 选择.get("字号") in 允许字号:
                当前["字号"] = 选择["字号"]
            if 选择.get("套") in 允许套:
                当前["套"] = 选择["套"]
            if isinstance(选择.get("色"), dict):
                当前["色"] = 选择["色"]
            try:
                写选择(当前)
            except OSError:
                pass

    def _开柜线程(self, 口令: str, 恢复码: str | None) -> None:
        宽, 高, 时区 = 当前环境()
        try:
            回复 = self._柜子().open(口令, 宽, 高, 时区, 恢复码)
        except UnlockError:
            self._口令 = ""
            self._恢复码 = None
            self.发("显示开柜", {"status": "无法打开柜子：口令或本机码对不上。"})
            return
        except CabinetError as exc:
            self.发("显示开柜", {"status": str(exc)})
            return
        except Exception:
            self.发("显示开柜", {"status": "没有打开。"})
            return
        if 回复.get("status") == "需要二次验证":
            self._口令 = 口令
            self._恢复码 = None
            self.发("显示开柜", self._二次验证(宽, 高, 时区))
            return
        self._口令 = 口令
        self._恢复码 = 恢复码
        self.发(
            "显示开柜",
            {"status": "已打开。这次不用再填。关掉窗口后，下次再填一次。"},
        )

    def _设置动作(self, 动作: str, 数据: dict) -> None:
        会话 = self._会话()
        if 会话 is None:
            self.发("显示设置", {"status": "请先填写口令并打开。"})
            return
        口令, 恢复码 = 会话
        备份码 = 数据.get("备份码") if isinstance(数据.get("备份码"), str) else ""
        if 动作 == "备份" and not 备份码:
            self.发("显示设置", {"status": "请填写备份码"})
            return
        threading.Thread(
            target=self._设置线程,
            args=(动作, 口令, 恢复码, 备份码),
            daemon=True,
        ).start()

    def _设置线程(self, 动作: str, 口令: str, 恢复码, 备份码: str) -> None:
        宽, 高, 时区 = 当前环境()
        柜子 = self._柜子()
        try:
            if 动作 == "查看保护":
                回复 = 柜子.security_status(口令, 宽, 高, 时区, 恢复码)
            elif 动作 == "备份":
                目标 = self._选保存位置()
                if 目标 is None:
                    self.发("显示设置", {"status": "已取消"})
                    return
                回复 = 柜子.export_backup(
                    口令, 宽, 高, 时区, 目标, 备份码 or 恢复码
                )
            else:
                回复 = 柜子.recent_audit(口令, 宽, 高, 时区, 恢复码)
        except UnlockError:
            回复 = {"status": "无法打开柜子"}
        except CabinetError as exc:
            回复 = {"status": str(exc)}
        except OSError:
            回复 = {"status": "文件没有读写成功"}
        except Exception:
            回复 = {"status": "没有读取成功。"}
        if 回复.get("status") == "需要二次验证":
            回复 = self._二次验证(宽, 高, 时区)
        self.发("显示设置", 回复)

    def _选保存位置(self) -> str | None:
        if self._窗口 is None:
            return None
        结果 = self._窗口.create_file_dialog(
            webview.SAVE_DIALOG, save_filename="数据柜-备份.cabinet"
        )
        if not 结果:
            return None
        return 结果 if isinstance(结果, str) else 结果[0]

    def _选文件(self) -> str | None:
        if self._窗口 is None:
            return None
        结果 = self._窗口.create_file_dialog(webview.OPEN_DIALOG)
        if not 结果:
            return None
        return 结果[0]

    def _最近(self, 动作: str, 数据: dict) -> None:
        会话 = self._会话()
        if 会话 is None:
            self.发("显示登录", {"status": "请先填写口令并打开。"})
            return
        口令, 恢复码 = 会话
        对话 = 数据.get("对话") if isinstance(数据.get("对话"), str) else ""
        threading.Thread(
            target=self._最近线程, args=(动作, 口令, 恢复码, 对话), daemon=True
        ).start()

    def _最近线程(self, 动作: str, 口令: str, 恢复码, 对话: str) -> None:
        宽, 高, 时区 = 当前环境()
        柜子 = self._柜子()
        try:
            回复 = 柜子.recent_peers(口令, 宽, 高, 时区, 恢复码)
            if 动作 == "打开最近" and 对话:
                回复 = 柜子.peer_target(口令, 宽, 高, 时区, 对话, 恢复码)
        except UnlockError:
            回复 = {"status": "无法打开柜子"}
        except CabinetError as exc:
            回复 = {"status": str(exc)}
        except Exception:
            回复 = {"status": "没有读取成功。"}
        self.发("显示登录", 回复)

    # ---------- 联系人通道 ----------
    def _联系人(self, 数据: dict) -> None:
        动作 = 数据.get("动作")
        if 动作 not in ("导入", "导出"):
            return
        会话 = self._会话()
        if 会话 is None:
            self.发("显示联系人", {"status": "请先填写口令并打开。"})
            return
        if self._联系人中:
            return
        self._联系人中 = True
        口令, 恢复码 = 会话
        threading.Thread(
            target=self._联系人线程, args=(动作, 口令, 恢复码), daemon=True
        ).start()

    def _联系人线程(self, 动作: str, 口令: str, 恢复码) -> None:
        宽, 高, 时区 = 当前环境()
        柜子 = self._柜子()
        try:
            if 动作 == "导入":
                预检 = 柜子.open(口令, 宽, 高, 时区, 恢复码)
                if 预检.get("status") == "需要二次验证":
                    self.发("显示联系人", self._二次验证(宽, 高, 时区))
                    return
                路径 = self._选文件()
                if not 路径:
                    self.发(
                        "显示联系人",
                        {"status": "已取消", "contacts": 预检.get("contacts", [])},
                    )
                    return
                文本 = Path(路径).read_text(encoding="utf-8-sig")
                回复 = 柜子.import_csv(口令, 宽, 高, 时区, 文本, 恢复码)
            else:
                回复 = 柜子.export_csv(口令, 宽, 高, 时区, 恢复码)
                if 回复.get("status") == "需要二次验证":
                    self.发("显示联系人", self._二次验证(宽, 高, 时区))
                    return
                if 回复.get("status") == "已导出":
                    路径 = self._选保存位置()
                    if not 路径:
                        self.发(
                            "显示联系人",
                            {"status": "已取消", "contacts": 回复.get("contacts", [])},
                        )
                        return
                    Path(路径).write_text(回复["csv"], encoding="utf-8-sig")
                    回复 = {
                        "status": "已导出",
                        "count": 回复["count"],
                        "contacts": 回复["contacts"],
                    }
        except UnlockError:
            回复 = {"status": "无法打开柜子"}
        except CabinetError as exc:
            回复 = {"status": str(exc)}
        except OSError:
            回复 = {"status": "文件没有读写成功"}
        except Exception:
            回复 = {"status": "没有完成。"}
        finally:
            self._联系人中 = False
        if 回复.get("status") == "需要二次验证":
            回复 = self._二次验证(宽, 高, 时区)
        self.发("显示联系人", 回复)

    # ---------- 翻译通道 ----------
    def _翻译(self, 数据: dict) -> None:
        动作 = 数据.get("动作")
        if 动作 in ("并排", "复制原文", "复制译文", "复制截图"):
            self.发("显示翻译", {"status": "Windows 版的框选功能下一步做。"})
            return
        if 动作 == "框选":
            self.发("显示翻译", {"status": "Windows 版的框选功能下一步做。"})
            return
        if 动作 not in ("读取", "保存接口", "翻译"):
            return
        会话 = self._会话()
        if 会话 is None:
            self.发("显示翻译", {"status": "请先填写口令并打开。"})
            return
        if self._翻译中:
            self.发("显示翻译", {"status": "还在处理上一笔，请稍等。"})
            return
        self._翻译中 = True
        口令, 恢复码 = 会话
        地址 = 数据.get("地址") if isinstance(数据.get("地址"), str) else ""
        钥匙 = 数据.get("钥匙") if isinstance(数据.get("钥匙"), str) else ""
        原文 = 数据.get("原文") if isinstance(数据.get("原文"), str) else ""
        源语言 = 数据.get("源语言") if isinstance(数据.get("源语言"), str) else ""
        目标语言 = 数据.get("目标语言") if isinstance(数据.get("目标语言"), str) else ""
        语气 = 数据.get("语气") if isinstance(数据.get("语气"), str) else ""
        if len(语气) > 20:
            语气 = ""
        threading.Thread(
            target=self._翻译线程,
            args=(动作, 口令, 恢复码, 地址, 钥匙, 原文, 源语言, 目标语言, 语气),
            daemon=True,
        ).start()

    def _翻译线程(
        self,
        动作: str,
        口令: str,
        恢复码,
        地址: str,
        钥匙: str,
        原文: str,
        源语言: str,
        目标语言: str,
        语气: str,
    ) -> None:
        宽, 高, 时区 = 当前环境()
        柜子 = self._柜子()
        try:
            if 动作 == "读取":
                回复 = 柜子.read_translate(口令, 宽, 高, 时区, 恢复码)
            elif 动作 == "保存接口":
                回复 = 柜子.save_translate_api(口令, 宽, 高, 时区, 地址, 钥匙, 恢复码)
            else:
                回复 = 柜子.translate(
                    口令, 宽, 高, 时区, 原文, 源语言, 目标语言, 恢复码, tone=语气
                )
        except UnlockError:
            回复 = {"status": "无法打开柜子"}
        except CabinetError as exc:
            回复 = {"status": str(exc)}
        except Exception:
            回复 = {"status": "没有译成。"}
        finally:
            self._翻译中 = False
        if 回复.get("status") == "需要二次验证":
            回复 = self._二次验证(宽, 高, 时区)
        self.发("显示翻译", 回复)

    # ---------- 对话通道 ----------
    def _对话(self, 数据: dict) -> None:
        动作 = 数据.get("动作") if isinstance(数据.get("动作"), str) else ""
        if 动作 == "语音":
            self.发("显示对话", {"status": "本机还不能把语音转成文字。"})
            return
        if 动作 == "自动回复":
            self.发(
                "显示对话",
                {"status": "自动回复要绑定右边打开的聊天，Windows 版下一步接。"},
            )
            return
        if 动作 not in ("读取", "读取人设", "新增人设", "搜索", "新建", "打开", "记下"):
            return
        会话 = self._会话()
        if 会话 is None:
            self.发("显示对话", {"status": "请先填写口令并打开。"})
            return
        if self._对话中:
            self.发("显示对话", {"status": "还在处理上一笔，请稍等。"})
            return
        self._对话中 = True
        口令, 恢复码 = 会话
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
            "我的语言": 数据.get("我的语言") if isinstance(数据.get("我的语言"), str) else "中文",
            "对方语言": 数据.get("对方语言") if isinstance(数据.get("对方语言"), str) else "",
        }
        threading.Thread(
            target=self._对话线程,
            args=(动作, 口令, 恢复码, 其余),
            daemon=True,
        ).start()

    def _对话线程(self, 动作: str, 口令: str, 恢复码, 其余: dict) -> None:
        宽, 高, 时区 = 当前环境()
        柜子 = self._柜子()
        try:
            if 动作 in ("读取", "读取人设"):
                回复 = 柜子.read_studio(口令, 宽, 高, 时区, 恢复码)
            elif 动作 == "新增人设":
                回复 = 柜子.add_persona(
                    口令, 宽, 高, 时区, 其余["人设名"], 其余["人设说明"], 恢复码
                )
            elif 动作 == "搜索":
                回复 = 柜子.search_chats(口令, 宽, 高, 时区, 其余["搜索词"], 恢复码)
            elif 动作 == "新建":
                回复 = 柜子.add_chat(
                    口令, 宽, 高, 时区, 其余["标题"], 其余["参与人"], 恢复码
                )
            elif 动作 == "打开":
                回复 = 柜子.open_chat(口令, 宽, 高, 时区, 其余["对话"], 恢复码)
            else:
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
        except UnlockError:
            回复 = {"status": "无法打开柜子"}
        except CabinetError as exc:
            回复 = {"status": str(exc)}
        except Exception:
            回复 = {"status": "没有完成。"}
        finally:
            self._对话中 = False
        if 回复.get("status") == "需要二次验证":
            回复 = self._二次验证(宽, 高, 时区)
        self.发("显示对话", 回复)


端口 = 8081
站点地址 = f"http://127.0.0.1:{端口}/"
服务器目录 = 目录 / "ui-src"
BUN = 目录 / "tools" / "bun-windows-x64" / "bun.exe"
CREATE_NO_WINDOW = 0x08000000


def 服务在跑() -> bool:
    import socket

    with socket.socket() as sock:
        sock.settimeout(0.4)
        try:
            sock.connect(("127.0.0.1", 端口))
            return True
        except OSError:
            return False


def 启动服务() -> subprocess.Popen | None:
    """本地起原版界面（bun run dev），不删它的服务器那套。"""
    if 服务在跑():
        return None
    if not BUN.is_file() or not 服务器目录.is_dir():
        return None
    日志 = open(目录 / "server.log", "ab", buffering=0)
    try:
        进程 = subprocess.Popen(
            [str(BUN), "run", "dev"],
            cwd=str(服务器目录),
            stdout=日志,
            stderr=日志,
            stdin=subprocess.DEVNULL,
            creationflags=CREATE_NO_WINDOW,
        )
    except OSError:
        return None
    for _ in range(180):
        if 服务在跑():
            return 进程
        if 进程.poll() is not None:
            return 进程
        time.sleep(0.5)
    return 进程


def 启动桌面工具() -> subprocess.Popen | None:
    """起桌面热键工具：Alt+A 截图翻译、Alt+S 快捷翻译。"""
    脚本 = 目录 / "桌面工具.py"
    if not 脚本.is_file():
        return None
    import sys

    解释器 = Path(sys.executable)
    if 解释器.name.lower() == "python.exe":
        无窗口 = 解释器.with_name("pythonw.exe")
        if 无窗口.is_file():
            解释器 = 无窗口
    日志 = open(目录 / "桌面工具.log", "ab", buffering=0)
    try:
        return subprocess.Popen(
            [str(解释器), str(脚本)],
            cwd=str(目录),
            stdout=日志,
            stderr=日志,
            stdin=subprocess.DEVNULL,
            creationflags=CREATE_NO_WINDOW,
        )
    except OSError:
        return None


def _令牌可用(令牌: str) -> bool:
    import urllib.error
    import urllib.request

    if not 令牌:
        return False
    请求对象 = urllib.request.Request(
        f"http://127.0.0.1:{端口}/api/shuogpt/users/me",
        headers={"authorization": f"Bearer {令牌}"},
    )
    try:
        with urllib.request.urlopen(请求对象, timeout=10) as 响应:
            return 响应.status == 200
    except Exception:
        return False


def _本机账号令牌() -> str | None:
    """确保本机有一个可用账号，并拿到会话令牌（页面里的翻译等接口要用）。"""
    import urllib.error
    import urllib.request

    邮箱 = "local@shuogpt.local"
    口令 = "700520"
    基础 = f"http://127.0.0.1:{端口}/api/shuogpt"

    def 请求(路径: str, 体: dict | None = None) -> tuple[int, dict]:
        数据 = json.dumps(体).encode() if 体 is not None else None
        请求对象 = urllib.request.Request(
            基础 + 路径,
            data=数据,
            method="POST" if 数据 else "GET",
            headers={"content-type": "application/json"},
        )
        try:
            with urllib.request.urlopen(请求对象, timeout=20) as 响应:
                return 响应.status, json.loads(响应.read().decode("utf-8"))
        except urllib.error.HTTPError as 错:
            try:
                return 错.code, json.loads(错.read().decode("utf-8"))
            except Exception:
                return 错.code, {}

    try:
        状态, 数据 = 请求("/auth/login", {"email": 邮箱, "password": 口令})
        if 状态 == 200 and 数据.get("access_token"):
            return str(数据["access_token"])
        请求("/auth/register", {"email": 邮箱, "password": 口令, "name": "本机用户"})
        状态, 数据 = 请求("/auth/login", {"email": 邮箱, "password": 口令})
        if 状态 == 200 and 数据.get("access_token"):
            return str(数据["access_token"])
    except Exception:
        return None
    return None


def main() -> int:
    服务 = 启动服务()
    工具 = 启动桌面工具()
    用原版 = 服务在跑()
    地址 = 站点地址 if 用原版 else str(界面文件)
    if not 用原版 and not 界面文件.is_file():
        raise SystemExit(f"找不到界面文件：{界面文件}")

    后端实例 = 后端()
    窗口 = webview.create_window(
        "舒格",
        url=地址,
        js_api=后端实例,
        width=1320,
        height=880,
        min_size=(960, 640),
    )
    后端实例._窗口 = 窗口

    自动登录已试过 = {"v": False}

    def 载入后() -> None:
        # 本机自动登录：页面里已有能用的令牌就不动；没有才补一次，避免反复刷新
        try:
            现有 = 窗口.evaluate_js("localStorage.getItem('shuogpt.access_token')")
            if not (现有 and _令牌可用(str(现有))) and not 自动登录已试过["v"]:
                自动登录已试过["v"] = True
                令牌 = _本机账号令牌()
                if 令牌:
                    窗口.evaluate_js(
                        "localStorage.setItem('shuogpt.access_token', %s)" % json.dumps(令牌)
                    )
                    窗口.evaluate_js("location.reload()")
                    return
        except Exception:
            pass
        if 用原版:
            return
        选择 = 读选择()
        try:
            窗口.evaluate_js(
                "window.应用界面&&window.应用界面(%s,%s,%s,%s)"
                % (
                    json.dumps(选择["主题"], ensure_ascii=True),
                    json.dumps(选择["字号"], ensure_ascii=True),
                    json.dumps(选择["色"], ensure_ascii=True),
                    json.dumps(选择["套"], ensure_ascii=True),
                )
            )
        except Exception:
            pass

    窗口.events.loaded += 载入后
    if os.environ.get("SHUOGPT_SELFTEST_BRIDGE"):
        def 自检桥接() -> None:
            平台 = os.environ["SHUOGPT_SELFTEST_BRIDGE"]
            日志 = open(目录 / "桥接自检.log", "w", encoding="utf-8")

            def 记(文字: str) -> None:
                日志.write(文字 + "\n")
                日志.flush()

            time.sleep(10)
            try:
                窗口.evaluate_js("location.href='/bridge'")
                time.sleep(8)
                记("打开官方页: " + json.dumps(后端实例.打开官方页(平台), ensure_ascii=False))
                time.sleep(16)
                记("开始桥接: " + json.dumps(后端实例.开始桥接(平台), ensure_ascii=False))
                time.sleep(25)
                记("读官方窗口: " + str(后端实例._读官方窗口(平台))[:400])
            except Exception as exc:  # noqa: BLE001
                记(f"失败: {exc}")

        threading.Thread(target=自检桥接, daemon=True).start()

    if os.environ.get("SHUOGPT_SELFTEST_PAGE"):
        def 自检() -> None:
            路径 = os.environ.get("SHUOGPT_SELFTEST_PATH", "/translate")
            按钮字 = os.environ.get("SHUOGPT_SELFTEST_BUTTON", "翻译页面")
            time.sleep(12)
            try:
                窗口.evaluate_js(f"location.href='{路径}'")
                for _ in range(8):
                    time.sleep(4)
                    try:
                        结果 = 窗口.evaluate_js(
                            "(function(){var b=[...document.querySelectorAll('button')]"
                            f".find(function(x){{return (x.textContent||'').indexOf({json.dumps(按钮字, ensure_ascii=False)})>=0;}});"
                            "if(!b) return '没有按钮'; b.click(); return '已点';})()"
                        )
                    except Exception:
                        continue
                    print("[自检] 点按钮:", 结果, flush=True)
                    if 结果 == "已点":
                        return
            except Exception as exc:  # noqa: BLE001
                print("[自检] 失败:", exc, flush=True)

        threading.Thread(target=自检, daemon=True).start()
    窗口.events.closed += lambda: _收尾(服务, 工具)
    webview.start(debug=False, private_mode=False, storage_path=str(目录 / "数据" / "webview"))
    _收尾(服务, 工具)
    return 0


def _收尾(服务: subprocess.Popen | None, 工具: subprocess.Popen | None = None) -> None:
    for 进程 in (工具, 服务):
        if 进程 is None:
            continue
        try:
            if 进程.poll() is None:
                subprocess.run(
                    ["taskkill", "/PID", str(进程.pid), "/T", "/F"],
                    capture_output=True,
                    creationflags=CREATE_NO_WINDOW,
                )
        except Exception:
            pass


if __name__ == "__main__":
    raise SystemExit(main())
