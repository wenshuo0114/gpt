"""本窗口只打开 WhatsApp 或电报自己的页面。不保存密码，不把聊天抄进柜子。"""

from __future__ import annotations

from pathlib import Path
from urllib.parse import urlsplit

官方地址 = "https://web.whatsapp.com/"
电报地址 = "https://web.telegram.org/a/"
_本目录 = Path(__file__).resolve().parent


def 登录数据目录() -> Path:
    目录 = (_本目录 / "登录会话").resolve()
    if _本目录 not in 目录.parents:
        raise RuntimeError("登录会话目录不能放到程序外面")
    return 目录


def 是官方登录(地址: str) -> bool:
    return isinstance(地址, str) and 地址 == 官方地址


def 是电报登录(地址: str) -> bool:
    return isinstance(地址, str) and 地址 == 电报地址


def 电报这场(peer: str) -> str | None:
    if not isinstance(peer, str) or not peer.startswith("tg:"):
        return None
    哈希 = peer[3:]
    if not 哈希 or len(哈希) > 74:
        return None
    if any(not (字.isalnum() or 字 in "@_-") for 字 in 哈希):
        return None
    return 电报地址 + "#" + 哈希


def 是官方资源(地址: str) -> bool:
    if not isinstance(地址, str) or not 地址:
        return False
    if 地址 in ("about:blank",):
        return True
    try:
        部分 = urlsplit(地址)
    except ValueError:
        return False
    if 部分.scheme in ("blob", "data"):
        return True
    if 部分.scheme not in ("https", "wss"):
        return False
    if 部分.username or 部分.password:
        return False
    主机 = (部分.hostname or "").lower().rstrip(".")
    if not 主机 or 主机.endswith(".evil") or 主机.endswith(".attacker"):
        return False
    if 主机 in ("whatsapp.com", "telegram.org"):
        return False
    是通讯 = (
        主机 == "web.whatsapp.com"
        or 主机.endswith(".whatsapp.net")
        or 主机.endswith(".whatsapp.com")
        or 主机 == "web.telegram.org"
        or 主机.endswith(".telegram.org")
    )
    return 是通讯
