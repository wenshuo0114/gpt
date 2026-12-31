# Partner API（自有 · api.shuogpt.com）

日期更新：2026-08-26  
原则：只认自有 CF/DNS + 本 VPS Partner API；**不用**对方 KEY / messiah.de / Lovable / 边缘通道。

## 公网基址


| 用途     | 基址                                                | 说明                                           |
| ------ | ------------------------------------------------- | -------------------------------------------- |
| API    | `https://api.shuogpt.com`                         | Caddy → 容器 `api:8000`（宿主机 `127.0.0.1:18080`） |
| 工作台    | `https://ai.shuogpt.com`                          | 产品部署（CF Pages 等），**不**由本 API VPS 托管          |
| 官网     | `https://www.shuogpt.com` / `https://shuogpt.com` | 若打到本 VPS 会 301 到 ai                          |
| Studio | `https://studio.shuogpt.com`                      | 跳转 ai（运营台策略以现网为准）                            |


```bash
curl -sS https://api.shuogpt.com/health
# {"status":"ok"}
```

## 常用路径（base = `https://api.shuogpt.com`）


| 能力    | 方法             | 路径                               |
| ----- | -------------- | -------------------------------- |
| 健康    | GET            | `/health`                        |
| 当前用户  | GET            | `/users/me`                      |
| 人设    | POST/GET       | `/personas`                      |
| 人设单条  | GET/PUT/DELETE | `/personas/{item_id}`            |
| 子账号   | POST/GET       | `/team/members`                  |
| 翻译    | POST           | `/translate`                     |
| 注册/登录 | POST           | `/auth/register` · `/auth/login` |


人设/子账号档位硬限仍以 **VPS API 为权威**（与工作台闸门同表）。

## VPS 现网（2026-08-26 改名后）


| 项              | 值                                                             |
| -------------- | ------------------------------------------------------------- |
| 主机             | `racknerd-0b43308`（`198.46.198.20`）                           |
| 栈目录            | `/root/shuogpt-api`（原 `messiah-ai-fanyi` 已改名）                 |
| Compose 项目名    | `shuogpt-api`                                                 |
| 镜像             | `shuogpt-api:1.0.0`                                           |
| 容器             | `shuogpt-api-api-1` / `worker-1` / `caddy-1`                  |
| 环回             | `127.0.0.1:18080`                                             |
| 数据卷（物理名仍旧，防丢库） | `messiah-ai-fanyi_app_data` 等四卷，compose 以 `external: true` 钉住 |


运维：

```bash
cd /root/shuogpt-api
docker compose ps
docker compose logs -f api --tail=100
```

**不要**在未钉卷的情况下改目录名或 `docker compose down -v`。

## 数据库备份（Partner · SQLite）


| 项         | 说明                                                                                                                   |
| --------- | -------------------------------------------------------------------------------------------------------------------- |
| **备份什么**  | 容器内 `/data/app.db`（SQLite）整库快照：**用户/认证**（`users`、`refresh_sessions`）、**人设/团队**（`personas`）、**支付**（`payment_orders`、`transactions`）、**联盟/历史商品表**（`partner_products`、`partner_inventory_events`、`partner_orders`；本仓前台默认空、库存壳已拆，**未授权不改 VPS 表**）等 |
| **不备份什么** | 慧明联系人名单（浏览器 **localStorage**）；CF Worker 进程内存（旧内存商品店已删） |
| **存放位置**  | VPS `/root/backups/app-YYYYMMDD-HHMMSS.db` |
| **保留份数**  | 默认 **最近 14 份**（约两周），更旧自动删；**建议保留**（每份约 512KB 起）。可调 `SHUOGPT_BACKUP_KEEP` |
| **你怎么查看** | SSH 上机：`ls -lh /root/backups/`；需要时可 `scp` 拉到本机用 [DB Browser for SQLite](https://sqlitebrowser.org/) 打开（**勿把库文件贴聊天**） |


脚本（本仓 + VPS 已同步）：

```bash
# VPS
/root/shuogpt-api/scripts/backup-app-db.sh
# 手动跑一次
chmod +x /root/shuogpt-api/scripts/backup-app-db.sh
/root/shuogpt-api/scripts/backup-app-db.sh
```

定时（cron 示例，每日 03:15 UTC）：

```cron
15 3 * * * /root/shuogpt-api/scripts/backup-app-db.sh >> /var/log/shuogpt-backup.log 2>&1
```

恢复（仅 disaster 时、需你点名授权）：停 api → 替换 `/data/app.db` → 再起 api。