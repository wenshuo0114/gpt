"""验证：登录后联系人底库是否渲染真实号码（只导航一次）。"""

import json
import time
import urllib.request

import webview

站点 = "http://127.0.0.1:8081"


def _post(path, body):
    req = urllib.request.Request(站点 + path, method="POST")
    req.add_header("content-type", "application/json")
    with urllib.request.urlopen(req, data=json.dumps(body).encode(), timeout=30) as r:
        return json.loads(r.read().decode())


登录 = _post("/api/shuogpt/auth/login", {"email": "laurie@local.sh", "password": "700520"})
token = 登录["access_token"]
真实号码 = "+8613800138000"
记录 = [{
    "phoneNumber": 真实号码,
    "name": "实测客户",
    "status": "未添加",
    "progress": "无进展",
    "importDate": "2026-12-06",
    "platform": "whatsapp",
}]

已导航 = {"n": 0}


def 载入后() -> None:
    if 已导航["n"]:
        return
    已导航["n"] = 1
    time.sleep(0.5)
    窗口.evaluate_js("localStorage.setItem('shuogpt.access_token', %s);" % json.dumps(token))
    窗口.evaluate_js("localStorage.setItem('shuogpt.ops.numbers.v1', %s);" % json.dumps(记录, ensure_ascii=True))
    窗口.evaluate_js("location.href='/contact'")


窗口 = webview.create_window("验证", url=站点 + "/", width=1280, height=860)
窗口.events.loaded += 载入后
webview.start(debug=False)
time.sleep(0.5)
for i in range(4):
    time.sleep(4)
    try:
        正文 = 窗口.evaluate_js("document.body ? document.body.innerText.slice(0,1500) : ''") or ""
    except Exception as e:
        正文 = "JSERR " + str(e)[:80]
    含号码 = 真实号码 in 正文
    含墙 = "只登录一次" in 正文
    print(f"[{i}] 号码={含号码} 墙={含墙}")
    print("   " + 正文[:300].replace("\n", " | "))
    if 含号码:
        break
窗口.destroy()
print("DONE")
