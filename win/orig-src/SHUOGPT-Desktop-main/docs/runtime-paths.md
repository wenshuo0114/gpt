# SHUOGPT 运行时数据目录约定

本项目当前仓库是 **Web 前端 (React + TanStack Start)**，运行时数据由用户浏览器 + Lovable Cloud (Supabase) 托管，因此仓库内没有 Python 后端文件。以下约定用于配套的 SHUOGPT Core 后端 / 桌面壳（另仓库或后续加入本仓库时）。前端已经严格禁止写入当前工作目录或桌面。

## 目录解析规则（后端 / 桌面壳统一实现）

优先级：

1. 环境变量 `SHUOGPT_CACHE_DIR`（绝对路径）。
2. Windows：`%LOCALAPPDATA%\SHUOGPT\runtime`
3. macOS / Linux：`~/.shuo_gpt_runtime`

启动时必须：

- `os.makedirs(runtime_dir, exist_ok=True)`；失败时向 stderr 报错并退出。
- 拒绝把 `runtime_dir` 解析为当前工作目录 (`os.getcwd()`)、用户桌面 (`~/Desktop`) 或系统根。

## 集中生成的文件

| 用途       | 路径                              |
| ---------- | --------------------------------- |
| 会话数据库 | `${runtime_dir}/shuo_sessions.db` |
| 运行日志   | `${runtime_dir}/app.log`          |
| 临时缓存   | `${runtime_dir}/cache/`           |

## Python 参考片段（后端引入时使用）

```python
import os, sys
from pathlib import Path

def resolve_runtime_dir() -> Path:
    env = os.environ.get("SHUOGPT_CACHE_DIR")
    if env:
        p = Path(env).expanduser().resolve()
    elif sys.platform == "win32":
        base = os.environ.get("LOCALAPPDATA") or str(Path.home() / "AppData" / "Local")
        p = Path(base) / "SHUOGPT" / "runtime"
    else:
        p = Path.home() / ".shuo_gpt_runtime"

    forbidden = {Path.cwd().resolve(), (Path.home() / "Desktop").resolve()}
    if p in forbidden:
        raise RuntimeError(f"Refusing to use runtime dir at {p}")
    p.mkdir(parents=True, exist_ok=True)
    return p

RUNTIME_DIR = resolve_runtime_dir()
DB_PATH = RUNTIME_DIR / "shuo_sessions.db"
LOG_PATH = RUNTIME_DIR / "app.log"
```

## 桌面壳构建输出

- Web 构建产物只允许落在项目内 `.output/`（静态资源 `.output/public`，Nitro/Cloudflare worker `.output/server`）。
- 桌面/Electron/Tauri/PyInstaller 构建产物只允许落在项目内 `dist/` / `build/` / `out/` 等项目内目录，不能写到桌面或用户主目录。
- 严禁把 PyInstaller / Electron / Tauri 的 `--distpath` 指向桌面或用户主目录。
- 开发使用 `bun run dev`；生产使用 `bun run build`，输出位于 `.output/public` + `.output/server`。
