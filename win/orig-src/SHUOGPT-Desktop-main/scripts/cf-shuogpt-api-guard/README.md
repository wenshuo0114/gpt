# 门卫 `shuogpt-api-guard`

口径：留下、加强、不整换。不是完整 WAF，也不代替 Partner 的 6 位动态码。

现网挡 `api.shuogpt.com`（限流后回源 VPS）、`studio.shuogpt.com`（跳到工作台）。

加强（本仓）：登录、注册、刷新、二次验证 `/auth/2fa*`、邮箱 `/auth/email*` 的 POST 走同一套认证限流。

发布（与前端 Worker 分开，勿用 `deploy:cf` 盖掉 API 路由）：

```text
在 scripts/cf-shuogpt-api-guard 目录执行 wrangler deploy
```

令牌不要写进仓库、不要贴进聊天。
