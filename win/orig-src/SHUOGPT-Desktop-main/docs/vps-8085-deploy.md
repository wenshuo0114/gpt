# VPS 8085 并行栈（阶段 A 已部署）

日期：2026-07-23

## 现网双轨

| 轨道 | 地址 | 用途 |
|------|------|------|
| **生产 API（公网）** | Caddy → messiah `api:8000` · 环回 `127.0.0.1:18080` | `https://api.shuogpt.com` 登录/人设/支付… |
| **新栈（本机环回）** | `shuogpt-backend` · **`127.0.0.1:8085`** | 迁移/演练；**尚未**接公网 |

工作台：`ai.shuogpt.com` 登录 `/auth` 与业务页**平行**，不依赖 8085。

## 服务器路径

```text
/root/shuogpt-backend-8085/
  Dockerfile
  backend/
  .env.min          # 运行中使用
  .env.full         # 完整变量模板（可后填）
```

## 启动命令（已跑过）

```bash
cd /root/shuogpt-backend-8085
docker build -t shuogpt-backend .
docker run -d --name shuogpt-backend --restart unless-stopped \
  -p 127.0.0.1:8085:8000 \
  --env-file .env.min \
  shuogpt-backend

curl -sS http://127.0.0.1:8085/health
# {"status":"ok"}
```

## 阶段 B：公网切到 8085（未执行，需确认）

**仅当 8085 已具备完整 API 时**，改 Caddy `api.shuogpt.com` 块：

```caddy
api.shuogpt.com {
    reverse_proxy 127.0.0.1:8085
}
```

或 Nginx：

```nginx
server {
    listen 80;
    server_name api.shuogpt.com;
    location / {
        proxy_pass http://127.0.0.1:8085;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_read_timeout 300;
    }
}
```

先备份 Caddyfile，reload 后立刻测 `https://api.shuogpt.com/health`，失败回滚。

## .env 两套

见仓库：

- `.env.vps.min.example` — 只 `SHUOGPT_CHAT_*`
- `.env.vps.full.example` — + Supabase / Admin / Stripe
