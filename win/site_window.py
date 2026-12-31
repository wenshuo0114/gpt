"""用 WebView2 窗口打开原版界面（本地 dev 服务器 8081）。"""

import webview

webview.create_window(
    "舒格",
    url="http://127.0.0.1:8081/",
    width=1440,
    height=900,
    maximized=True,
)
webview.start(debug=False)
