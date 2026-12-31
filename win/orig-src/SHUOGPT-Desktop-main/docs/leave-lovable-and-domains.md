# 域名与部署（Lovable 已迁出）

**状态（2026-08-26）：** Lovable 项目已删；品牌/Logo 只在本仓做。本文件只留域名与部署口径。

## 域名（代码默认，均可改）

| 角色 | 域名 | 用途 |
|------|------|------|
| 工作台 | **ai.shuogpt.com** | 产品主站 / 客户端加载页 |
| 官网 | **www.shuogpt.com** | 品牌落地（可跳转工作台） |
| API | **api.shuogpt.com** | 账号 / 充值 / 管理 API（Partner；只做 API） |
| 运营台 | **studio.shuogpt.com** | 管理控制台 |
| 运营别名 | **admin.shuogpt.com** | 可选别名，与 studio 等价 |

环境变量见根目录 `.env.example`：

```env
VITE_PUBLIC_WORKBENCH_HOST=ai.shuogpt.com
VITE_PUBLIC_WWW_HOST=www.shuogpt.com
VITE_PUBLIC_API_HOST=api.shuogpt.com
VITE_PUBLIC_STUDIO_HOST=studio.shuogpt.com
VITE_PUBLIC_ADMIN_HOST=admin.shuogpt.com
```

### 桌面客户端

| 环境变量 | 默认 | 说明 |
|----------|------|------|
| `SHUOGPT_WORKBENCH_URL` | `https://ai.shuogpt.com` | 壳内 loadURL |
| `SHUOGPT_API_ORIGIN` | `https://api.shuogpt.com` | SSO / API |

构建或 VPS 启动脚本注入即可，**不要把域名写死进源码再发布**。

## 发布面

- **GitHub + Cloudflare Pages / VPS** 为主。
- 本仓产品 MCP（`/mcp`、`@lovable.dev/mcp-js`）已卸；Cursor IDE 自用 MCP 与产品无关。
- 构建仍依赖 `@lovable.dev/vite-tanstack-config`（Vite/TanStack 壳）；换壳另开活。

## 历史说明

- `messiahgpt.de` 仅迁移 allowlist / 改写器可出现，不作默认上游。
- Messiah **Edge** 对话通道已停用。**VPS Partner** 现目录为 `/root/shuogpt-api`（原 messiah-ai-fanyi 已改名）。
