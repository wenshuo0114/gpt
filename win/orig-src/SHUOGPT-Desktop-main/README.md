# SHUOGPT — Secure Multilingual Workbench

SHUOGPT is a professional multilingual translation workbench aimed at
individuals, VIP users and teams. The UI is built with **React 19 +
TypeScript + Tailwind CSS 4 + TanStack Start (Vite)** and ships two curated
themes: **Edna Light** (default) and **Noir Dark**.

## What's inside

- **Workbench home** (`/`) — greeting, plan, quota, today's usage, recent
  translations, quick actions.
- **Translation workbench** (`/translate`) — two-pane editor with auto
  detect, 100-language target picker, tone & persona presets, glossary
  drawer, drag-and-drop text/image files, copy, swap, clear, loading /
  retry / error / empty states.
- **Live chat** (`/chat`) — contact list, per-conversation send/receive
  language, persona, long-memory toggle, preview-before-send flow.
- **Integrations** (`/apps`) — official OAuth / QR authorization windows
  for WhatsApp, Telegram, LINE, WeChat, Signal, Messenger. Never stores
  passwords.
- **Plans & credits** (`/plans`) — Free / Starter / Pro / Elite comparison,
  character packs, official support links, and backend-driven partner product
  cards with live stock/channel state.
- **Settings** (`/settings`) — theme (Edna / Noir / system), interface
  language (zh, en, ja, ko, th, vi — falls back to English), font size,
  read-only production API endpoint, launch-at-startup.
- **Account ops** (`/accounts`) — personas (official API), sub-accounts
  (`/team/members`), devices, phone database, slow-add scheduler.

## Design system

All colors, radii, shadows and typography live in [`src/styles.css`](src/styles.css)
as `oklch` design tokens under `:root` / `.dark` blocks. Components
consume semantic tokens (`bg-surface`, `text-primary`, …) — never
hard-coded colors. Two custom utilities are provided:

- `panel` — the standard bordered / shadowed surface.
- `panel-inset` — a subtler variant used for nested cards.
- `text-eyebrow` — the small uppercase section labels.

## Interaction rules

- **Login shows exactly once.** After sign-in the session lives in
  `localStorage` and the translate page never asks again.
- API endpoints, plans, support and top-ups open as **drawers or full
  pages** inside the main window — no cascading modal dialogs.
- **Free tier sees the first 20 languages**; VIP / Team unlock all 100
  (the picker greys out and labels locked entries as `VIP`).
- Every API call has explicit `loading`, `timeout` (18s), `retry`, empty
  and error states. See `src/routes/translate.tsx` for the reference
  implementation.

## Mock API layer

All network calls are routed through [`src/lib/mock-api.ts`](src/lib/mock-api.ts).
The functions mirror the future FastAPI endpoints:

| Function             | Method | Endpoint            |
| -------------------- | ------ | ------------------- |
| `apiHealth`          | GET    | `/health`           |
| `apiLogin`           | POST   | `/auth/login`       |
| `apiLogout`          | POST   | `/auth/logout`      |
| `apiEntitlements`    | GET    | `/entitlements`     |
| `apiTranslate`       | POST   | `/translate`        |
| `apiApps`            | GET    | `/apps`             |
| `apiPersonas`        | GET    | `/personas`         |

### Wiring up FastAPI / VPS

Production account, billing, admin and product-catalog calls go through the
same-origin `/api/shuogpt/*` proxy, which forwards to
`VITE_PUBLIC_API_HOST` (default `api.shuogpt.com`). Do not put API keys or
gateway secrets in frontend code.

The partner-product contract is already scaffolded:

| Surface | Endpoint |
| ------- | -------- |
| Public product cards | `GET /api/shuogpt/catalog/products` |
| Partner order skeleton | `POST /api/shuogpt/catalog/orders` |
| Admin product inventory | `GET /api/shuogpt/admin/products` |
| Stock events | `POST /api/shuogpt/admin/products/:id/stock` |
| Publish / unpublish | `POST /api/shuogpt/admin/products/:id/publish` |

Current implementation is an in-memory Cloudflare/TanStack skeleton. The VPS
database migration should persist `products`, `inventory_events`, and
`partner_orders` without changing the frontend contract. See
[`backend/migrations/001_partner_catalog_inventory.sql`](backend/migrations/001_partner_catalog_inventory.sql)
and [`docs/partner-product-inventory-vps.md`](docs/partner-product-inventory-vps.md).

The temporary Cloudflare admin product endpoints are fail-closed unless a
server-only `SHUOGPT_ADMIN_API_TOKEN` is configured. This prevents public
inventory mutation while the real VPS admin guard is still being wired. Do not
ship merchant stock operations until the VPS verifies admin identity and
step-up MFA server-side.

## Interface language

Interface strings live in `src/lib/i18n.tsx` as flat dictionaries. Adding
a new language means:

1. Create a new dict (e.g. `de`) with the keys you can translate.
2. Add it to `DICTS` and `UI_LOCALES`.
3. Missing keys automatically fall back to English.

## Running

### 快速开始（本地一键复现）

本项目**强制 Node.js ≥ 24**（见 `.nvmrc` 与 `package.json` 的 `engines.node`）。首次在新机器上：

```bash
# 1. 克隆仓库
gh repo clone lauriescher68-hub/SHUOGPT-Desktop
cd SHUOGPT-Desktop

# 2. 切到 Node 24（如未装过：nvm install 24）
nvm use 24
node -v          # 应输出 v24.x

# 3. 安装 Bun（如未装过）
curl -fsSL https://bun.sh/install | bash            # macOS / Linux
# Windows PowerShell: powershell -c "irm bun.sh/install.ps1 | iex"

# 4. 安装依赖 & 启动
bun install
bun run dev      # http://localhost:8083
```

常用脚本：

```bash
bun run build    # TanStack/Nitro 生产产物写入 .output/public + .output/server
bun run test     # Vitest — API 迁移与 fetch rewriter 契约
bun run lint
bun run verify:prod
bun run verify:p0
bun run deploy:cf # 需要先 wrangler login；发布 .output/server Worker + .output/public assets
```

> Node 版本不匹配会在 `bun install` 阶段报 `EBADENGINE`。请务必先 `nvm use 24`。

### 相关仓库同步（Node 24）

以下仓库共享同一套构建 / 部署管线，必须同步升级到 Node 24：

| 仓库         | 用途                | 域名                |
| ------------ | ------------------- | ------------------- |
| 官网         | 品牌门户            | `www.shuogpt.com`   |
| 管理后台     | 运营 / 风控 / 支付  | 内部                |
| 桌面客户端   | Electron / Tauri    | 分发包              |

每个仓库仅需两处改动 —— 新增 `.nvmrc` (`24`) 与 `package.json` 的 `"engines": { "node": ">=24.0.0" }`。完整 patch、CI 调整（`actions/setup-node@v4` 读取 `.nvmrc`、Vercel/Netlify `NODE_VERSION=24`、Docker `node:24-alpine`）见 [`NODE_UPGRADE.md`](NODE_UPGRADE.md)。

### 构建输出约束

Web 构建输出必须留在项目根目录的 `.output/`：静态资源为
`.output/public`，Cloudflare/Nitro worker 为 `.output/server`。不要把
`--outDir` / `--distpath` / Electron / Tauri / PyInstaller 指向桌面或
`%USERPROFILE%`。运行时数据（数据库、日志、缓存）由后端 / 桌面壳按
[`docs/runtime-paths.md`](docs/runtime-paths.md) 约定写入
`SHUOGPT_CACHE_DIR` 或平台默认目录（Windows:
`%LOCALAPPDATA%\SHUOGPT\runtime`，其他系统: `~/.shuo_gpt_runtime`）。

Windows 用户可以双击项目根目录下的 `clean.bat` 清理 `__pycache__` / `*.pyc` / `dist` / `build` / `out` / `.vite` / `*.exe` / `*.msi` — 该脚本只清理项目目录内容，永远不会删除 `node_modules`、桌面或系统目录。

### Cloudflare 发布口径

本项目不是纯静态 SPA。`/api/shuogpt/*`、`/releases/latest.json` 等验收路由需要
TanStack/Nitro 生成的 Cloudflare Worker 入口。

```bash
bun run build
wrangler deploy --config .output/server/wrangler.json
```

也可以直接执行：

```bash
bun run deploy:cf
```

只把 `.output/public` 当静态目录上传会导致页面能打开、但 API/深链验收失败。

如果不想在本机登录 Cloudflare，可以在 GitHub 仓库配置 `production`
environment 后，手动运行 `.github/workflows/deploy-cloudflare.yml`。该 workflow
会 build、lint、typecheck、test，然后用
`wrangler deploy --config .output/server/wrangler.json` 发布 Worker。


## File map

```
src/
  components/
    app-shell.tsx          # sidebar + header layout
    login-panel.tsx        # single sign-in surface
    language-picker.tsx    # 100-language picker with free-tier lockouts
  lib/
    app-store.tsx          # user, entitlements, theme, endpoint (context)
    i18n.tsx               # UI language dictionaries + detection
    languages.ts           # 100 translation targets
    mock-api.ts            # mock endpoints — swap for FastAPI
    utils.ts               # cn()
  routes/
    __root.tsx             # providers, head metadata
    index.tsx              # workbench home
    translate.tsx          # translation workbench
    chat.tsx               # live chat
    apps.tsx               # software integrations
    plans.tsx              # membership & credits
    security.tsx           # security center
    settings.tsx           # settings
  styles.css               # Edna Light + Noir Dark design tokens
```
