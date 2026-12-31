"""验证：/history 显示本机真实历史（不是示例）。"""

import json
import threading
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

历史 = [{
    "id": "t_demo_real_1",
    "user_id": "local",
    "source_text": "你好，仓库有几台机器？",
    "translated_text": "Hello, how many machines in the warehouse?",
    "source_lang": "zh",
    "target_lang": "en",
    "tone": None,
    "created_at": "2026-12-06T10:00:00.000Z",
}]

已导航 = {"n": 0}
窗口 = None


def 轮询() -> None:
    time.sleep(14)
    for i in range(3):
        try:
            正文 = 窗口.evaluate_js("document.body ? document.body.innerText.slice(0,1600) : ''") or ""
        except Exception as e:
            正文 = "JSERR " + str(e)[:80]
        有原文 = "仓库有几台机器" in 正文
        有译文 = "how many machines" in 正文
        有本机 = "本机保存" in 正文
        print(f"[{i}] 原文={有原文} 译文={有译文} 本机保存={有本机}", flush=True)
        print("   " + 正文[:260].replace("\n", " | "), flush=True)
        if 有原文 and 有译文:
            break
        time.sleep(4)
    窗口.destroy()
    print("DONE", flush=True)


def 载入后() -> None:
    global 窗口
    if 已导航["n"]:
        return
    已导航["n"] = 1
    time.sleep(0.5)
    窗口.evaluate_js("localStorage.setItem('shuogpt.access_token', %s);" % json.dumps(token))
    窗口.evaluate_js("localStorage.setItem('shuogpt.translations.local.v1', %s);" % json.dumps(历史, ensure_ascii=True))
    窗口.evaluate_js("location.href='/history'")
    threading.Thread(target=轮询, daemon=True).start()


窗口 = webview.create_window("验证", url=站点 + "/", width=1280, height=860)
窗口.events.loaded += 载入后
webview.start(debug=False)
