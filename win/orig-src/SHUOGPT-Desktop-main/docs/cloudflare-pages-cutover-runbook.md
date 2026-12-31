# Cloudflare Pages 迁出 Lovable 切换手册

目标：让 `ai.shuogpt.com` / `www.shuogpt.com` / `studio.shuogpt.com` 从 Lovable 产物切到 GitHub 仓库 `lauriescher68-hub/SHUOGPT-Desktop` 的 Cloudflare 部署。

> 关键口径：本仓库是 TanStack Start + Nitro Cloudflare Module，不是纯静态 SPA。生产验收依赖 `/api/shuogpt/*` 和服务端路由，因此只上传 `.output/public` 会缺 API。正确发布目标是 `.output/server/wrangler.json` 指向的 Worker + `.output/public` assets。

当前证据（2026-07-22 13:20 CST）：

- GitHub `main` 已推送成功，最新 CI 为绿色。
- `bun audit` 为 `No vulnerabilities found`。
- 本地 `bun run build` 通过，输出 `.output/public` + `.output/server`。
- `api.shuogpt.com` 对 `https://ai.shuogpt.com` 的 CORS 预检已通过。
- `ai.shuogpt.com` 已由 Cloudflare Worker `lauriescher68-hub-shuogpt-desktop` 承载，并已通过 `bun run verify:routes https://ai.shuogpt.com`。
- `api.shuogpt.com` / `studio.shuogpt.com` 由门卫 Worker **`shuogpt-api-guard`** 承载（限流 + 回源 VPS；studio 308 → ai）。**勿**用 `deploy:cf` 覆盖这两条路由。
- GitHub 自动部署仍缺 `production` environment secret：`CLOUDFLARE_API_TOKEN`。缺它不影响本机手动发布，但会让 Actions 部署 workflow 在前置检查停下。

## 0. 本机登录 Cloudflare

```powershell
cd C:\Users\zheng\Desktop\SHUOGPT-Desktop
npx wrangler login
npx wrangler whoami
```

如果你不想网页登录，也可以临时注入 `CLOUDFLARE_API_TOKEN`，但不要写进 `.env`、命令历史截图或仓库。

## 1. 推荐方式：Cloudflare Worker 连接 GitHub / CI 发布

这是长期最稳的方式。当前仓库提供了手动发布 workflow：

```text
.github/workflows/deploy-cloudflare.yml
```

先手动发布，等生产稳定后再决定是否改成 `git push main` 自动发布。

1. Cloudflare Dashboard → Workers & Pages → Create application → Worker / Import repository（或用 GitHub Actions + `wrangler deploy`）。
2. 选择仓库：`lauriescher68-hub/SHUOGPT-Desktop`。
3. Production branch：`main`。
4. Build command：

   ```bash
   bun run build
   ```

5. Deploy command / publish command：

   ```bash
   wrangler deploy --config .output/server/wrangler.json --name lauriescher68-hub-shuogpt-desktop --route "ai.shuogpt.com/*" --keep-vars
   ```

6. Node version / compatibility：

   ```text
   NODE_VERSION=24
   ```

7. Cloudflare 环境变量（**勿再填 Edge 对话**；`api-v1-chat` / `messiah-v1` 已停用）：

   ```env
   VITE_PUBLIC_WORKBENCH_HOST=ai.shuogpt.com
   VITE_PUBLIC_WWW_HOST=www.shuogpt.com
   VITE_PUBLIC_API_HOST=api.shuogpt.com
   VITE_PUBLIC_STUDIO_HOST=studio.shuogpt.com
   VITE_PUBLIC_ADMIN_HOST=admin.shuogpt.com
   # 对话走 BYOK 正规厂商；不要 SHUOGPT_CHAT_URL=messiah-v1 / Supabase Edge
   ```

   Secret（不要加 `VITE_`，不要提交）：

   ```env
   # 用户自备正规厂商密钥，由产品面 BYOK 注入，不写进仓库
   ```

   如果使用 GitHub Actions 发布，需在仓库 `production` environment 中配置：

   Secrets：

   ```env
   CLOUDFLARE_API_TOKEN=...
   CLOUDFLARE_ACCOUNT_ID=...
   ```

   Variables：

   ```env
   VITE_PUBLIC_WORKBENCH_HOST=ai.shuogpt.com
   VITE_PUBLIC_WWW_HOST=www.shuogpt.com
   VITE_PUBLIC_API_HOST=api.shuogpt.com
   VITE_PUBLIC_STUDIO_HOST=studio.shuogpt.com
   VITE_PUBLIC_ADMIN_HOST=admin.shuogpt.com
   ```

8. 触发首次部署，拿到 Worker / preview URL 后先验证：

   ```powershell
   bun run verify:routes https://你的预览域名
   ```

9. 绑定自定义域名：

   ```text
   ai.shuogpt.com
   www.shuogpt.com
   studio.shuogpt.com
   admin.shuogpt.com
   ```

10. 域名切换后验证：

    ```powershell
    bun run verify:p0
    bun run verify:routes https://ai.shuogpt.com
    curl.exe -i --max-time 20 https://api.shuogpt.com/health
    curl.exe -i --max-time 20 -X OPTIONS https://api.shuogpt.com/users/me `
      -H "Origin: https://ai.shuogpt.com" `
      -H "Access-Control-Request-Method: GET" `
      -H "Access-Control-Request-Headers: authorization,content-type"
    ```

验收口径：`verify:routes` 全部 OK，且 `OPTIONS` 返回 `access-control-allow-origin: https://ai.shuogpt.com`。

## 2. 临时方式：Wrangler 直接发布

这适合先拿一个 Worker 部署看效果；长期仍建议连接 GitHub/CI。

```powershell
cd C:\Users\zheng\Desktop\SHUOGPT-Desktop
bun install
bun run test
bun run build

npx wrangler login
bun run deploy:cf
```

当前生产 route：

| 主机 | Worker | 说明 |
|------|--------|------|
| `ai.shuogpt.com/*` | `lauriescher68-hub-shuogpt-desktop` | 本仓 `bun run deploy:cf` |
| `api.shuogpt.com/*` | `shuogpt-api-guard` | 单独部署，见下 |
| `studio.shuogpt.com/*` | `shuogpt-api-guard` | 308 → `ai.shuogpt.com` |

**门卫单独发布**（与前端 Worker 分开，避免误覆盖 API 路由）：

```powershell
cd C:\Users\zheng\SHUOGPT-Desktop\scripts\cf-shuogpt-api-guard
npx wrangler deploy
curl -sS -D - -o NUL https://api.shuogpt.com/health | findstr /I "HTTP X-Shuogpt-Edge"
```

部署后直接跑：

```powershell
bun run verify:routes https://ai.shuogpt.com
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/verify-p0.ps1
```

## 3. R2 上传 release scaffold / 正式安装包

当前仓库里的 `public/downloads/shuogpt-desktop-*-0.1.0.tar.gz` 是 scaffold，不是正式签名安装包。正式上线前应替换为真实 EXE/DMG/AppImage，并重新计算 `sha256` 与 `size_bytes`。

R2 上传命令：

```powershell
npx wrangler r2 object put shuogpt-releases/desktop/0.1.0/shuogpt-desktop-win-0.1.0.tar.gz --file public/downloads/shuogpt-desktop-win-0.1.0.tar.gz
npx wrangler r2 object put shuogpt-releases/desktop/0.1.0/shuogpt-desktop-mac-0.1.0.tar.gz --file public/downloads/shuogpt-desktop-mac-0.1.0.tar.gz
npx wrangler r2 object put shuogpt-releases/desktop/0.1.0/shuogpt-desktop-linux-0.1.0.tar.gz --file public/downloads/shuogpt-desktop-linux-0.1.0.tar.gz
npx wrangler r2 object put shuogpt-releases/desktop/latest.json --file public/releases/latest.json
```

## 4. Lovable 只读 / 断开确认

切换完成后再处理 Lovable：

- 推荐：Lovable 保留只读参考，不再作为生产部署来源。
- 若继续双写，会导致 GitHub / Lovable / Cloudflare 三边状态漂移。
- 断开前必须确认 `ai.shuogpt.com` 已经由本仓库 Pages 提供，且 `bun run verify:routes https://ai.shuogpt.com` 全部 OK。

## 5. 回滚

如果 Pages 切换后核心路由失败：

1. Cloudflare Pages 回滚到上一条可用 deployment，或临时把 DNS 指回旧 Lovable 目标。
2. 保持 `api.shuogpt.com` 不动，避免影响登录/支付。
3. 记录失败路由与响应，修复后重新部署。
