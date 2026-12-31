## Pull Request 说明

请把这份模板当成合并前的发布检查单。提交前删除无关项，但不要删除安全与数据边界部分。

## 变更摘要

- 

## 影响范围

- [ ] 工作台 / 官网
- [ ] 管理后台
- [ ] 支付 / 充值 / 钱包
- [ ] 联盟入口（旧合作商品；默认关闸空目录）
- [ ] Contact / 大数据导入筛选
- [ ] 桌面客户端
- [ ] Cloudflare Pages / R2 / DNS
- [ ] VPS API / CORS
- [ ] GitHub / Cloudflare 部署

## 安全与数据边界

- [ ] 没有提交 API Key、Token、钱包私钥、Webhook Secret、数据库密码
- [ ] 价格、额度、库存、会员权益不由前端可信决定
- [ ] 支付/入账保持服务端确认、幂等、审计可追踪
- [ ] 联盟入口未开闸前不挂第三方/合租货；若动库存须有授权且写审计（不直接抹历史）
- [ ] 子账户不冗余 `remaining_quota`；扣减与等级读取仍归属母账户
- [ ] 管理员敏感操作保留 2FA / step-up / 审计日志

## 数据量 / 性能检查

- [ ] 大列表使用分页、游标、虚拟滚动或后端筛选，避免一次渲染 2000+ 条
- [ ] 百万级数据不走前端全量加载；下载、导入、筛选有分批/异步/任务状态
- [ ] 搜索、筛选、排序字段已考虑索引或服务端查询成本

## 部署检查

- [ ] `bun run test`
- [ ] `bun run test:e2e` 或说明本次无需 E2E
- [ ] `bun run build`
- [ ] `bun audit`
- [ ] Cloudflare Pages 环境变量已确认：五件套域名 + Node 24
- [ ] VPS CORS 已包含 `ai.shuogpt.com` / `www.shuogpt.com` / `studio.shuogpt.com` / `admin.shuogpt.com`
- [ ] 确认无已删编辑器双写覆盖（Lovable 项目已删）

## 页面 / 接口验收

- [ ] `/` 官网入口正常
- [ ] `/contact` Contact 导入、筛选、分页正常
- [ ] `/plans` 会员套餐、扩容入口正常（联盟入口关闸时不展示第三方货）
- [ ] `/admin` 管理后台入口正常
- [ ] `/api/shuogpt/catalog/products` 关闸时返回 `{ items: [] }`
- [ ] `/releases/latest.json` 桌面客户端下载清单可访问

## 备注 / 验收方式

- 
