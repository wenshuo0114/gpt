# 管理控制台独立子域名

工作台与管理后台分离，避免主站 2FA / 引导 / 崩溃影响运营入口。

## 域名（compose 已预留）

| 主机 | 用途 |
|------|------|
| `ai.shuogpt.com` | 用户工作台 |
| `api.shuogpt.com` | API |
| **`studio.shuogpt.com`** | **管理控制台（推荐）** |
| `admin.shuogpt.com` | 可选别名 |

DNS：将 `studio`（及可选 `admin`）A/AAAA 指到与 `ai` 相同的 VPS / CF。

## 前端行为

- 主机为 `studio.*` / `admin.*` 时：`TotpSecurityGate` 对**已是 admin 的会话**不拦截（走 `/admin/login` 专用登录）。
- 本地：`http://localhost:8083/admin/login` → `http://localhost:8083/admin`
- 生产：`https://studio.shuogpt.com/admin/login`

## Caddy 示例（与现有 api 反代并列）

在 `/root/shuogpt-api/Caddyfile` 中增加（按你实际前端托管调整 upstream）：

```caddy
# 管理控制台 — 与工作台同一前端产物时，反代到前端；仅路径 /admin*
{$PUBLIC_STUDIO_HOST:studio.shuogpt.com} {
  encode gzip
  # 若 studio 与 ai 同站静态资源，可 reverse_proxy 到同一 frontend
  # reverse_proxy frontend:3000
  # 若仍由 Lovable / 同一 CF Pages 托管，在 CF 绑域名即可，无需改 Caddy
  respond / "Redirect to console" 302 {
    # 或直接服务 SPA
  }
}
```

若前端仍在 **Lovable / Cloudflare Pages**：

1. 控制台绑定自定义域 `studio.shuogpt.com`
2. SSL 自动签发
3. 无需改 API 容器

API 的 `CORS_ORIGINS` 增加：

```env
CORS_ORIGINS=...,https://studio.shuogpt.com,https://admin.shuogpt.com
```

然后：

```bash
cd /root/shuogpt-api
# 编辑 .env 的 CORS_ORIGINS
docker compose up -d api
```

## 管理员账号

```bash
docker exec shuogpt-api-api-1 python -c "import sqlite3;c=sqlite3.connect('/data/app.db');print(c.execute(\"select id,email,is_admin,email_verified,totp_enabled from users where email like '%laurie%'\").fetchall())"
```

确认登录用的邮箱与 `is_admin=1` 那一行**完全一致**。
