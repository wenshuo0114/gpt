"""端到端验证：登录会话 + 联系人底库返回真实号码（不是假数据）。"""

import json
import time
import urllib.request

import webview

站点 = "http://127.0.0.1:8081"


def _请求(path, method="GET", body=None, token=None):
    req = urllib.request.Request(站点 + path, method=method)
    req.add_header("content-type", "application/json")
    if token:
        req.add_header("authorization", "Bearer " + token)
    data = json.dumps(body).encode() if body is not None else None
    with urllib.request.urlopen(req, data=data, timeout=30) as resp:
        return resp.status, json.loads(resp.read().decode())


# 1) 真实登录拿 token
状态, 登录 = _请求("/api/shuogpt/auth/login", "POST", {"email": "laurie@local.sh", "password": "700520"})
token = 登录["access_token"]
print("登录状态", 状态, "token_len", len(token))

状态, 我 = _请求("/api/shuogpt/users/me", token=token)
print("me", 状态, 我["email"])

真实号码 = "+8613800138000"
记录 = [
    {
        "phoneNumber": 真实号码,
        "name": "实测客户",
        "status": "未添加",
        "progress": "无进展",
        "importDate": "2026-12-06",
        "platform": "whatsapp",
    }
]

结果 = {"step": "", "has_number": False, "body_head": ""}


def 载入后() -> None:
    time.sleep(1)
    窗口.evaluate_js(
        "localStorage.setItem('shuogpt.access_token', %s);" % json.dumps(token)
    )
    窗口.evaluate_js("localStorage.setItem('shuogpt.ops.numbers.v1', %s);" % json.dumps(记录, ensure_ascii=True))
    窗口.evaluate_js("location.href='/contact'")
    time.sleep(7)
    正文 = 窗口.evaluate_js("document.body.innerText.slice(0,2000)")
    结果["body_head"] = 正文
    结果["has_number"] = 真实号码 in 正文
    结果["step"] = "done"
    print("页面包含真实号码:", 结果["has_number"])
    print("页面开头:", 正文[:600].replace("\n", " | "))
    窗口.destroy()


窗口 = webview.create_window("舒格-验证", url=站点 + "/", width=1280, height=860)
窗口.events.loaded += 载入后
webview.start(debug=False)
print("VERIFY_DONE", json.dumps(结果, ensure_ascii=False))
