"""打开柜子后停在工作台，用来截图看界面。"""

import time

import webview

import app as appmod

后端实例 = appmod.后端()
窗口 = webview.create_window(
    "舒格",
    url=str(appmod.界面文件),
    js_api=后端实例,
    width=1320,
    height=880,
    x=20,
    y=20,
    maximized=True,
)
后端实例._窗口 = 窗口


def 开柜() -> None:
    time.sleep(1.0)
    窗口.evaluate_js(
        "window.pywebview.api.rpc('ui', JSON.stringify({动作:'打开柜子', 口令:'700520'}))"
    )


窗口.events.loaded += 开柜
webview.start(debug=False)
