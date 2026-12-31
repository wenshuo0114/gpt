"""验证 Windows 版的桥：页面 → pywebview.api.rpc → 柜子 → 回调。"""

import json
import time

import webview

import app as appmod

后端实例 = appmod.后端()
窗口 = webview.create_window(
    "舒格（自检）",
    url=str(appmod.界面文件),
    js_api=后端实例,
    width=1200,
    height=780,
)
后端实例._窗口 = 窗口


def 检查() -> None:
    time.sleep(1.5)
    窗口.evaluate_js(
        """
        window.__结果 = 'START';
        window.显示开柜 = function (d) { window.__结果 = 'CALLBACK ' + JSON.stringify(d); };
        try {
          window.pywebview.api.rpc('ui', JSON.stringify({动作: '打开柜子', 口令: '700520'}))
            .then(function (r) { window.__结果 = (window.__结果 === 'START' ? 'RPC_OK_NO_CALLBACK' : window.__结果) + ' | rpc=' + r; })
            .catch(function (e) { window.__结果 = 'RPC_ERR ' + e; });
        } catch (e) { window.__结果 = 'THROW ' + e; }
        """
    )
    time.sleep(4)
    结果 = 窗口.evaluate_js("window.__结果")
    print("SELFTEST:", 结果, flush=True)
    with open("selftest.txt", "w", encoding="utf-8") as fh:
        fh.write(str(结果))
    窗口.destroy()


窗口.events.loaded += 检查
webview.start(debug=False)
print("DONE", flush=True)
