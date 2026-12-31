"""诊断：页面里能不能用 token 拉到 /users/me。"""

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


def 载入后() -> None:
    time.sleep(1.5)
    窗口.evaluate_js("localStorage.setItem('shuogpt.access_token', %s);" % json.dumps(token))
    time.sleep(0.5)
    脚本 = """
    (function(){
      var t = localStorage.getItem('shuogpt.access_token');
      window.__tok = t ? t.slice(0,8) : null;
      fetch('/api/shuogpt/users/me', {headers:{authorization:'Bearer '+(t||'')}})
        .then(function(r){ return r.text().then(function(b){ window.__me = r.status + ' ' + b.slice(0,200); }); })
        .catch(function(e){ window.__me = 'ERR ' + e; });
    })();
    """
    窗口.evaluate_js(脚本)
    time.sleep(3)
    print("token前8位:", 窗口.evaluate_js("window.__tok"))
    print("me结果:", 窗口.evaluate_js("window.__me"))
    窗口.destroy()


窗口 = webview.create_window("诊断", url=站点 + "/", width=900, height=600)
窗口.events.loaded += 载入后
webview.start(debug=False)
