# SHUOGPT 后端安全与未完成任务巡检

日期：2026-07-26
范围：`C:\Users\zheng\Desktop\SHUOGPT-Desktop` 本地仓库
方式：被动源码审查、依赖审计、本地构建与测试；未访问生产 VPS，未调用真实支付或 AI 上游，未输出任何密钥。

## 结论

当前仓库的 Web 页面和接口外壳已经较完整。本轮已在本地封住 AI 匿名盗刷与 BYOK 任意 URL SSRF，建立 Stripe 服务端订单/原子入账数据库契约，撤销支付事件公开读取，并移除 Mock 钱包与匿名内存库存写入路径。Docker 后端现可在 8085 真实启动并通过健康检查。

生产 VPS 上是否已经另有 FastAPI 实现，本次未验证。本报告只对当前仓库中的代码负责。

## 2026-07-26 本地修复结果

| 风险 | 当前状态 | 已落地内容 |
|---|---|---|
| 匿名 AI 盗刷 | 已封住本地入口 | `/api/chat` 与 `/api/partner/translate` 验证 SHUOGPT Bearer；请求大小限制；服务端 user+route 限流 |
| BYOK SSRF | 已封住任意目标 | HTTPS 域名白名单、拒绝凭据/IP/非 443 端口、禁止重定向；加入恶意地址测试 |
| Stripe 非原子入账 | 已重构，待执行迁移 | `payment_orders` + `process_stripe_credit()` 原子 RPC；失败事件可重试 |
| 客户端 metadata 控制额度 | 已移除 | Webhook 只提取 order ID、支付 ID、金额与币种；用户与字符数只读服务端订单 |
| 母账户唯一额度所有者 | 数据契约已建立，VPS 订单服务待接 | 账本只写 `payment_orders.owner_user_id`；该字段必须由可信后端解析 `users.parent_id` 后写入 |
| Stripe payload 越权 | 已写迁移 | 撤销 `authenticated` SELECT；只保留脱敏事件摘要与 body hash |
| 匿名库存锁定 | 已移除本地写入 | 合作订单和后台商品写操作统一代理到生产 API，缺少生产接口时安全失败 |
| Mock 钱包 | 已移除接口返回 | 钱包端点改为生产 API 代理，不再返回虚构地址、余额与交易 |
| Docker 不可运行 | 已修复并实测 | 非 root 用户、8085、真实 `/health`；容器状态 `healthy` |
| 依赖 High | 已清零 | Vite/TypeScript ESLint 更新并强制安全版 `postcss`、`brace-expansion`；`bun audit` 返回 `{}` |

注意：

- 当前服务端 AI 限流是单实例、内存型的防御层。Cloudflare 多实例发布前仍须接 Redis、Durable Object 或数据库原子计数器。
- Stripe 迁移尚未对远端 Supabase 执行；VPS 创建订单时必须先解析母账户，且禁止子账户行保存 `remaining_quota`。
- 下列 P0/P1 内容保留为“修复前基线与剩余验收项”，不能把本地代码通过等同于生产部署完成。

## P0：上线前必须处理

### P0-1 匿名用户可消耗服务器内置 AI Key

状态：确认。

证据：

- `src/routes/api/chat.ts:61-99`：匿名 POST 只验证消息数组，随后调用服务器上游。
- `src/routes/api/partner/translate.ts:238-272`：匿名 POST 只验证文本与目标语言，随后调用服务器上游。
- `src/lib/ai-rate-limit.ts:1-10,49-68`：所谓免费限流只存在浏览器 `localStorage`，直接请求接口即可绕过。

影响：攻击者可批量调用服务器配置的付费模型，耗尽共享额度并造成费用损失。

修复与验收：

- 两个 AI 路由都必须在服务端验证用户、会员、母账户额度与请求体大小。
- 使用 Redis/数据库做 user + IP + device 的原子限流；429 返回 `Retry-After`。
- 匿名试用必须是极低额度且不可通过清空浏览器存储或直接 `curl` 绕过。
- 并发请求必须先原子预留额度，失败后再安全释放或补偿。

### P0-2 `/api/chat` 存在服务端请求伪造（SSRF）

状态：确认。

证据：

- `src/routes/api/chat.ts:15-18,81-84`：客户端可提交 `provider.baseUrl`。
- `src/lib/ai-upstream.ts:100-139`：该地址未做协议、域名或私网校验，直接成为上游目标。
- `src/routes/api/chat.ts:22-41`：服务器对该目标执行 `fetch`。

影响：攻击者可诱导 Worker/服务器访问本地、私网、云元数据或任意外部地址。

修复与验收：

- 生产内置通道只允许服务器配置的固定上游。
- BYOK 使用明确域名 allowlist；拒绝 loopback、RFC1918、link-local、ULA 和云元数据地址。
- 限制 HTTPS，禁止凭据 URL，关闭或逐跳复核重定向，解析 DNS 后再次检查 IP。
- 覆盖 `127.0.0.1`、`169.254.169.254`、`[::1]`、私网域名、重定向和 DNS rebinding 测试。

### P0-3 Stripe 事件落库与额度入账不是一个事务

状态：确认。

证据：

- `src/routes/api/public/stripe-webhook.ts:68-84`：先写入 `stripe_events`。
- `src/routes/api/public/stripe-webhook.ts:103-114`：之后单独写 `credit_ledger`；失败只记日志。
- `src/routes/api/public/stripe-webhook.ts:124-127`：仍继续标记 `processed_at`。
- `src/routes/api/public/stripe-webhook.ts:74-80`：Stripe 重试会因重复事件直接返回 200。

影响：账本临时失败后，该事件可能永久丢账，用户付款成功却收不到额度。

修复与验收：

- 用数据库事务或安全数据库函数完成：锁定事件、校验订单、解析母账户、写账本、更新额度、标记完成。
- 增加 `processing / processed / failed`、`retry_count`、`last_error_code` 和补偿任务。
- 25 个并发重复事件只能入账一次；第一次写账失败后，重试能够完成补账。

### P0-4 Stripe metadata 可以决定用户和字符额度

状态：确认。

证据：

- `src/routes/api/public/stripe-webhook.ts:92-109`：直接使用 `metadata.user_id` 与 `metadata.chars`。
- 当前仓库未发现受信任的 Checkout Session 创建与服务端订单映射实现。

影响：一旦 metadata 的创建链路可被客户端影响，就可能修改入账用户、字符额度或绕开套餐价格。

修复与验收：

- Webhook 只接受服务端生成的订单 ID。
- 从服务端订单读取用户、套餐、价格、币种和字符量。
- 核验支付状态、金额、币种、provider session/payment ID。
- 篡改 metadata、金额、币种和用户 ID 的测试必须拒绝入账。

### P0-5 母账户唯一额度所有者尚未落到真实入账

状态：确认。

证据：

- `src/lib/account-contract.ts:8-21`：母子账户规则目前只是前端契约。
- `supabase/migrations/20260718151036_b1da62b7-9c70-4ace-a760-1c252188632e.sql:12-25`：账本只保存传入的 `user_id`。
- `src/routes/api/public/stripe-webhook.ts:98-108`：Webhook 没有解析 `users.parent_id`。

影响：子账户可能形成自己的额度或账本，违反“充值、扣减、退款和等级一律只认母账户”的硬规则。

修复与验收：

- 后端建立唯一的 `entitlement_owner(user_id)` / `quota_owner(user_id)`。
- 查询等级、充值、消费、退款和人工调整全部先解析母账户。
- 子账户记录不得冗余存储 `remaining_quota`。
- 增加子账户充值、消费、并发扣减、退款和管理员调整测试，确认只改变母账户。

### P0-6 普通登录用户可以读取全部 Stripe 原始事件

状态：确认。

证据：

- `supabase/migrations/20260718200819_dc4fec43-ef5d-4e59-accd-af380676b603.sql` 与本问题无关；SSO 表本身没有普通用户策略。
- `supabase/migrations/20260718180116_884a0ef9-782c-41f2-9a44-c2e1edd5e5cf.sql:1-6`：对所有 `authenticated` 用户授予 Stripe 事件 SELECT，策略为 `USING (true)`。
- `src/lib/webhook-audit-store.ts:35-54`：浏览器直接读取完整 `payload`。

影响：Stripe payload 可能包含邮箱、客户 ID、订单 metadata 和其他隐私字段；前端管理员页面不能替代数据库授权。

修复与验收：

- 撤销普通 `authenticated` 对 `stripe_events` 的 SELECT。
- 只允许服务端管理员 API 查询脱敏后的审计字段。
- 普通用户直接查询 Supabase 必须返回 403 或空集。

### P0-7 合作商品订单可被匿名刷请求锁死库存

状态：确认。

证据：

- `src/routes/api/shuogpt/catalog/orders.ts:13-29`：无登录、限流或幂等键。
- `src/lib/partner-products-store.ts:339-367`：创建订单立即减少可售库存并增加锁定库存。
- 当前商品、库存和订单保存在进程内数组，不是数据库事实源。

影响：攻击者可以反复创建订单耗尽库存；重启或多实例又会丢失状态并产生不一致。

修复与验收：

- 必须登录并绑定买家；要求幂等键。
- 使用数据库事务与 `SELECT ... FOR UPDATE` 锁定库存。
- 未支付订单定时释放；付款、取消、退款和履约写入不可变事件。
- 并发测试不得超卖或重复锁定。

### P0-8 生产接口公开返回演示钱包地址与虚构余额

状态：确认。

证据：

- `src/routes/api/shuogpt/payments/wallets.ts:3-5`：文件明确标记为 Mock。
- `src/routes/api/shuogpt/payments/wallets.ts:10-76`：硬编码地址、余额和交易记录。
- `src/routes/api/shuogpt/payments/wallets.ts:79-99`：公网 GET 直接返回上述数据。

影响：用户可能把演示地址误认为真实收款地址，或把虚构余额误认为平台资产。

修复与验收：

- 生产环境立即移除该路由或返回 503。
- 真实地址只来自服务端受控配置，必须绑定网络、资产/合约、状态和变更审计。
- 管理员改地址必须真实 RBAC + step-up MFA。

### P0-9 管理员高风险操作只有浏览器模拟验证

状态：确认。

证据：

- `src/lib/admin-api-guard.ts:23-49`：合作商品管理仅使用临时共享静态 Token。
- `src/routes/admin.tsx:91-107`：管理员解锁状态由浏览器 `sessionStorage` 决定。
- `src/components/admin/payments-section.tsx:912-920`：TOTP 只校验“6 位数字”，等待 300ms 后直接执行。
- `src/routes/api/shuogpt/admin/products/$id/publish.ts:17-25`：操作者被硬编码为 `admin@shuogpt`。

影响：无法确认真实操作者、撤销权限或执行可靠审计；共享 Token 泄漏后可操作整个商品后台。

修复与验收：

- 所有写操作必须在服务端验证管理员身份、RBAC 和最近 5 分钟的 step-up MFA。
- 写入真实 actor、action_id、reason、before/after、correlation_id 和审批信息。
- 前端状态只能用于显示，不能成为授权依据。

### P0-10 桌面 SSO 返回的 token 无法被后端验证或撤销

状态：确认。

证据：

- `src/routes/api/public/sso-exchange.ts:109-125`：一次性 code 的消费具备原子条件。
- `src/routes/api/public/sso-exchange.ts:128-138`：随后生成随机 `desktop_token` 并直接返回，没有持久化 hash、签名或会话登记。
- 全仓库没有 `X-Desktop-Token` 的服务端验证实现。

影响：当前 token 不能完成真正的桌面认证、设备绑定、撤销、续期或审计。

修复与验收：

- 使用可验证短期 access token + 可轮换 refresh token，或只保存 opaque token 的 hash。
- 会话绑定用户、设备、签发时间、过期时间和撤销状态。
- 覆盖重放、过期、撤销、设备解绑和并发兑换测试。

### P0-11 Cloudflare Worker 运行时 secrets 没有被部署流程完整声明

状态：确认配置缺口；远端 Worker 当前实际 secret 状态未验证。

证据：

- `.github/workflows/deploy-cloudflare.yml:24-34` 主要把变量放进 GitHub runner 环境。
- `.github/workflows/deploy-cloudflare.yml:49-56` 只校验 Cloudflare token/account 与聊天 Key。
- `.github/workflows/deploy-cloudflare.yml:86-87` 使用 `wrangler deploy --keep-vars`，没有建立或核验 Supabase、Stripe、管理 API 的完整运行时 secret 集合。
- 生成的 `.output/server/wrangler.json` 没有声明 `secrets.required`。
- Worker 代码运行时仍读取 `SUPABASE_URL`、`SUPABASE_PUBLISHABLE_KEY`、`SUPABASE_SERVICE_ROLE_KEY`、`STRIPE_WEBHOOK_SECRET`、`SHUOGPT_ADMIN_API_TOKEN` 等变量。

影响：新建 Worker、重建环境或变量漂移后，SSO、Stripe、后台商品和 Supabase 功能可能直接 500 或处于错误安全状态。

修复与验收：

- 在 Wrangler 配置声明 `secrets.required`，让部署在缺少必需 secret 时失败。
- 敏感值使用 Worker secrets，不写进普通 `vars` 或仓库。
- 从零创建 staging Worker，配置 secret 后再部署并执行 SSO、Stripe、管理员和 Supabase smoke。
- 远端检查只列 secret 名称，不打印值。

Cloudflare 官方说明：`secrets.required` 可在 `wrangler deploy` 时校验必需 secret，敏感值应使用 Worker secrets：

- <https://developers.cloudflare.com/workers/wrangler/configuration/#secrets>
- <https://developers.cloudflare.com/workers/configuration/secrets/>

## P1：后端闭环与部署阻塞

### P1-1 FastAPI 最小主应用已补齐，业务路由仍需接入

- `backend/README.md:22-76` 只是接线示例。
- `backend/main.py` 现提供真实 `/health`、明确 CORS、Trusted Host 和生产弱密钥拒绝启动。
- 登录、支付、商品、库存等完整业务路由仍主要位于生产 VPS，尚未迁入这个最小应用。
- 登录、2FA、邮箱、会员、订单和管理用户等路由主要只是反向代理到 `api.shuogpt.com`。

生产 VPS 是否已经存在完整实现属于未验证，不能从本仓库声称完成。

### P1-2 Dockerfile 已可运行，仍需生产编排

- 已修正 COPY、ASGI 入口、8085 端口与真实 HTTP 健康检查。
- 镜像 `shuogpt-api:security-fix` 构建成功；容器以 `shuogpt` 非 root 用户运行并达到 `healthy`。
- 已验证 `ENVIRONMENT=production` 且仍为演示 JWT 密钥时容器拒绝启动。
- 生产仍需设置随机 `JWT_SECRET`、明确 CORS/Host、日志、资源限制、重启策略和 secret 注入。

### P1-3 两套重复安全实现尚未接入唯一入口

- `backend/security.py` + `backend/rate_limit.py` 使用 Redis，设计方向正确，但 README 仍要求手工接线。
- `backend/app/security.py` 仍使用单进程、无过期清理的内存 nonce 集合，多实例失效且会持续增长。
- 当前没有真实 ASGI 中间件集成测试证明签名与限流已经生效。

### P1-4 合作商品数据库只有迁移骨架

- `backend/migrations/001_partner_catalog_inventory.sql` 定义了商品、库存、事件、订单和结算表。
- 真正事务只写在 `:131-140` 的注释中。
- 当前路由仍操作 `src/lib/partner-products-store.ts` 的内存数据。
- 商家 API、机器人签名、结算审批、履约、退款和超时解锁尚未实现。

### P1-5 支付中心与 USDT 仍是本地模拟

- `src/lib/admin-payments-store.ts` 是内存种子数据。
- `src/lib/topup-orders.ts:1-9,99-126` 只把 TxID 写进浏览器，不查链、不入账，刷新检查也是 no-op。
- 需要服务端核验 chain ID、token contract、收款地址、金额、确认数和链重组，并用 chain + tx hash + log index 去重。

### P1-6 软件接入、人设和运营记录未形成真实后端

- `src/lib/account-ops.ts`：本地 `localStorage` 模拟。
- `src/lib/connected-accounts.ts`：本地接入账户与审计。
- `src/lib/mock-api.ts`：软件与人设接口仍包含静态适配。

### P1-7 Web 访问令牌存放在 `localStorage`

- `src/lib/api-client.ts:50-60,78-89`：脚本可读取访问令牌。

建议迁移到短期 access token + HttpOnly Secure SameSite refresh cookie；桌面 token 进入系统凭据库，并配合 CSP、令牌轮换与撤销。

### P1-8 下载清单、桌面协议与正式客户端尚未闭环

- `src/routes/download.tsx:39-69` 的 SHA256 与 `public/releases/latest.json:16-35`、实际 tarball 不一致。
- 当前三平台文件实际上是同一份 scaffold tarball，不是可交付的正式安装包。
- `src/lib/sso-exchange.functions.ts:57-61` 生成 `shuogpt://auth?code=...`，Electron `electron/main.cjs:67-75` 却要求 `/callback`，深链协议不一致。
- 根项目没有桌面 package、签名、自动更新、R2 发布和 manifest 原子更新 CI。

### P1-9 VPS CORS 与反代当前无法从仓库证明

- 仓库没有实际生产 `Caddyfile` 或 compose 配置。
- `docs/admin-studio-host.md` 只是说明示例。
- 旧状态报告中的“已验证”是历史快照，本次按用户要求没有访问生产。

发布前应在明确授权窗口重新验证 `api.shuogpt.com` 的 health、CORS preflight、登录、`/users/me`、限流、反代和证书链。

## P2：质量与运维债

- 依赖 High 已通过安全版本 override 清零；后续升级依赖时需继续运行 `bun audit`。
- `/api/chat` 不再返回真实上游 URL；仍可增加统一 request ID 方便排障。
- Stripe 事件已增加失败状态、重试次数和脱敏摘要；补偿任务与保留期限仍待实现。
- `credit_ledger` 不是完整的订单、退款、冲正与对账账本。
- 当前支付域分裂在 VPS API、Supabase Stripe ledger、浏览器 USDT localStorage 和内存合作商品之间，没有单一事实源。
- `backend/tests` 当前无法运行：系统 Python 3.14 未安装 `pytest`。

## 本次验证

| 检查 | 结果 |
|---|---|
| 真实密钥模式扫描 | 未发现匹配项；未读取或输出密钥值 |
| `bun run build` | 通过；存在大 chunk 与弃用警告 |
| `bun run test` | 122/122 通过 |
| 定向安全测试 | 24/24 通过（客户端/服务端 AI 限流、BYOK SSRF、Stripe） |
| `bun audit --json` | `{}`，0 个已知漏洞 |
| `bun run verify:routes` | 本地 8083 未启动，因此 8 条路由均连接失败；不代表路由代码本身失败 |
| 后端入口 | Docker 内成功启动，`GET /health` 返回 200 |
| Docker build | `shuogpt-api:security-fix` 构建成功 |
| Docker health | `running healthy user=shuogpt` |
| 生产弱密钥门 | 通过：默认 JWT 密钥下生产容器退出，exit=3 |
| 跟踪文件密钥模式扫描 | 0 个命中文件；未读取/输出本地 env 值 |

## 已确认做对的部分

- Stripe 签名校验使用原始请求体、时间窗和常量时间比较。
- `stripe_events.event_id` 与 `credit_ledger.stripe_event_id` 有唯一约束，并新增原子数据库函数完成订单校验与记账。
- `sso_exchange_codes` 只保存一次性 code 的 hash，并通过条件更新防止重复消费。
- 翻译历史 Supabase RLS 按 `auth.uid() = user_id` 隔离。
- 未发现 Service Role 被客户端直接导入。
- `.env` 与 `.env.local` 当前未被 Git 跟踪。
- 生产构建成功，说明当前前端/Worker 代码至少可完成编译打包。

## 建议修复顺序

1. 在 VPS 订单创建服务中实现唯一 `entitlement_owner()`，写入 `payment_orders.owner_user_id`，所有额度只记母账户。
2. 在 staging 执行 Supabase 迁移并完成 Stripe 测试事件、失败重试、并发幂等和对账验收。
3. 将 AI 限流迁移到 Redis/Durable Object，并在扣费前原子预留母账户额度。
4. 管理员写操作改为真实 RBAC + step-up MFA + 不可变审计。
5. 持久化桌面会话、合作商品、库存、订单和结算。
6. 修复桌面 SSO token、下载清单与自动更新闭环。
7. 经明确生产授权后验证 VPS CORS、反代、Cloudflare secrets 和真实支付/登录流程。
