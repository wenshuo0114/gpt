# 舒格（SHUO GPT）· Windows 本地版

多语言跨境翻译 / 联系人管理 / 官方渠道接入 的本机软件。
界面是原版 Web 界面（React + TanStack Start），跑在本机服务上；外壳是 WebView2 窗口（Python + pywebview），
数据与密钥都留在本机。

## 目录

| 路径 | 说明 |
|---|---|
| `win/app.py` | 启动器：起本地界面服务 + 开窗口 + 自动登录 + 官方页/桥接桥接 |
| `win/桌面工具.py` | 桌面热键：`Alt+A` 框选翻译、`Alt+Q` 整页翻译、`Alt+S` 剪贴板翻译 |
| `win/本地OCR.py` | 本机 OCR（Windows.Media.Ocr，图片不出本机） |
| `win/截图一次.py` | 框选 → 本机 OCR → 翻译 → JSON（翻译页「翻译页面」按钮用） |
| `win/telegram同步.py` | Telegram 官方 API 同步（MTProto/Telethon）：好友列表、历史、实时 |
| `win/ui-src/` | 原版界面源码（React + TanStack Start，服务器那套保留） |
| `win/orig-src/` | 完整原仓库（参考/补缺用） |
| `win/保姆教程.md` | 手把手使用教程 |
| `shuogpt-clean/` | 原 Linux 桌面版与界面副本（历史留档） |

## 启动

1. 安装 Node/Bun、Python 3.12，以及 `pip install pywebview cryptography pillow winsdk telethon`。
2. 在 `win/` 下准备 `.env.local`（模板见 `win/ui-src/.env.example`）：
   ```
   SHUOGPT_CHAT_URL=https://api.deepseek.com/v1
   SHUOGPT_CHAT_API_KEY=sk-...
   SHUOGPT_CHAT_MODEL=deepseek-v4-flash
   ELEVENLABS_API_KEY=brz_...
   ELEVENLABS_BASE_URL=https://api.breeze.blue
   ELEVENLABS_MODEL=breeze-tts-2-multilingual
   ```
3. 双击 `win/启动舒格.bat`（或桌面「舒格」快捷方式），等 20–40 秒。

## 安全

- `.env.local`、`win/数据/`、`*.session`、`*.cabinet` 都已在 `.gitignore` 中排除，**不会**进仓库。
- 翻译、语音、视觉接口全部是本机调用；截图 OCR 在本机完成，图片不上传。
