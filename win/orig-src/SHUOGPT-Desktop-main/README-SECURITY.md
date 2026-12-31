# SHUOGPT 前端安全与网络硬化

本文档汇总 SHUOGPT / Messiah AI Studio Web 前端的网络安全约束与运维要求。**正式默认 API 为 `https://api.shuogpt.com`**。

## 1. HTTPS 强制

- 所有默认 API 请求走 `https://api.shuogpt.com`。
- `normalizeEndpoint()`（`src/lib/app-store.tsx`）负责：
  - 空值 / 非法值 / 尾斜杠归一化 → 生产 HTTPS 默认值；
  - `http://api.shuogpt.com` 升级为 `https://`；
  - 保留用户自定义的 HTTPS endpoint；
- 用户自定义 HTTPS endpoint（自建后端 / 私有 VPC）保留，不做重写。

## 2. 旧地址兼容迁移（只写不读）

以下旧域名仅存在于**迁移兼容代码**中，**不是任何默认值**，也不作为文档示例中的推荐地址：

| 旧域名                  | 处理                        |
| ----------------------- | --------------------------- |
| `api2.juejuezi.vip`     | localStorage 读入即改写 + 运行期 fetch 重写 |
| `api.juejuezi.vip`      | 同上                        |
| `ai.shuogpt.com`        | 同上                        |
| `api.messiahgpt.de`     | 兼容迁移地址，仅用于历史用户平滑升级 |
| `http://api.shuogpt.com`| 升级为 HTTPS                |

集中管理位置：
- `src/lib/app-store.tsx` → `LEGACY_ENDPOINT_HOSTS`
- `src/lib/fetch-rewriter.ts` → `REWRITE_HOSTS`

## 3. 运行期 fetch 防护

`src/lib/fetch-rewriter.ts` 在应用顶层 (`src/routes/__root.tsx`) 通过 `installFetchRewriter()` 挂载全局 `window.fetch` 拦截器：

- 支持 `string` / `URL` / `Request` 三种输入；
- 命中旧域名或 `http://api.shuogpt.com` 时**保留** pathname / search，重写为 `https://api.shuogpt.com` 后再发送；
- 保留 `method` / `headers` / `body` / `credentials` / `mode` 等 Request 字段；
- 通过 `__SHUO_RUNTIME_GUARD__` 标记幂等，避免重复安装；
- 相对 URL / 非 SHUOGPT 自定义 endpoint 不受影响；
- fetch 异常不会导致应用崩溃。

## 4. Vite 构建期拦截

`vite.config.ts` 内 `shuogpt:forbidden-host-guard` 插件在 `transform` 与 `generateBundle` 阶段扫描：

- 禁止：`api2.juejuezi.vip`、`api.juejuezi.vip`、`api.api.shuogpt.com`、`http://api.shuogpt.com`、`http://ai.shuogpt.com`；命中即 `this.error()` 中断构建，报告文件与匹配指纹。
- 允许（仅迁移兼容代码路径）：`src/lib/fetch-rewriter.ts`、`src/lib/app-store.tsx`、`vite.config.ts`。
- `api.messiahgpt.de` **不作为默认值 / 文档示例 / 实际请求目标**，仅出现在上述 allowlist 文件的迁移集合中。
- 排除 `node_modules`、锁文件、`routeTree.gen.ts`、`.output`/`dist`/`.nitro`。

## 5. 缓存 / 日志隔离

Web 前端本身不写本地文件。配套的 SHUOGPT Core 后端 / 桌面壳按 `docs/runtime-paths.md`：

- 优先级：`SHUOGPT_CACHE_DIR` → Windows `%LOCALAPPDATA%\SHUOGPT\runtime` → 其他 `~/.shuo_gpt_runtime`；
- 集中生成 `shuo_sessions.db` 与 `app.log`；
- 拒绝解析到 `os.getcwd()` 或 `~/Desktop`；
- 桌面构建输出只允许写项目 `dist/`；
- 项目根 `clean.bat` 仅清理项目内构建产物，不删除 `node_modules` / 桌面 / 系统目录。

## 6. 运行测试

```bash
# 单元测试（fetch rewriter / normalizeEndpoint 契约）
bun run test              # 或：bunx vitest run

# 生产构建（顺带触发构建期 forbidden-host-guard）
bun run build

# E2E（hermetic — 所有网络通过 page.route() mock，不打到生产）
bunx playwright install chromium   # 首次执行
bunx playwright test               # 运行 e2e/api-flow.spec.ts
```

E2E 覆盖：

1. 旧 endpoint 在 `localStorage` 中被读入即迁移到 `https://api.shuogpt.com`；
2. 运行期对旧 / HTTP 域名的 `fetch` 最终只落在 `https://api.shuogpt.com`；
3. 诊断面板 (`/diagnostics`) 展示解析后的完整 URL、API 在线状态、数据库、活动通道、平均翻译延迟、限流拦截。

## 7. 汇报安全问题

请通过官方支持渠道联系。请勿把复现步骤或截图公开在 issue 中；先私下上报。
