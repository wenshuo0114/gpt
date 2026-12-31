# Node.js 24 升级说明

本项目（SHUO GPT AI 工作台 · `ai.shuogpt.com`）已强制要求 **Node.js ≥ 24.0.0**。
Node.js 20 已进入维护末期，本仓库不再对其进行测试或兼容性保障。

## 本仓库变更

- `.nvmrc` → `24`
- `package.json` 新增：
  ```json
  "engines": { "node": ">=24.0.0" }
  ```

## 本地开发

```bash
nvm install 24
nvm use 24
node -v   # 应输出 v24.x
bun install
bun run dev
```

## 需要同步升级的相关仓库

以下仓库共享同一套构建/部署管线，请同步升级到 Node.js 24，否则会在 CI 或生产构建时报 `EBADENGINE`：

| 仓库 | 用途 | 域名 |
| --- | --- | --- |
| 官网 | 品牌门户 | `www.shuogpt.com` |
| 管理后台 | 运营/风控/支付管理 | 内部 |
| 桌面客户端 | Electron / Tauri 打包 | 分发包 |

统一升级步骤见下方 patch。

---

## 标准 Patch（手动应用于三个仓库）

### 1) 新增 `.nvmrc`

在仓库根目录创建 `.nvmrc`，内容仅一行：

```
24
```

### 2) `package.json` 追加 `engines`

在 `"type"` 或 `"private"` 字段之后追加：

```json
{
  "engines": {
    "node": ">=24.0.0"
  },
  "packageManager": "bun@1.1.0"
}
```

> 桌面客户端如使用 Electron，请同时确认 `electron` ≥ 32（内置 Node 20+ ABI），
> 使用 Tauri 则无需额外调整，但构建机需为 Node 24。

### 3) 统一 diff（可直接 `git apply`）

```diff
diff --git a/.nvmrc b/.nvmrc
new file mode 100644
--- /dev/null
+++ b/.nvmrc
@@
+24
diff --git a/package.json b/package.json
--- a/package.json
+++ b/package.json
@@
   "private": true,
+  "engines": {
+    "node": ">=24.0.0"
+  },
+  "packageManager": "bun@1.1.0",
```

### 4) CI 同步

- GitHub Actions：`actions/setup-node@v4` → `node-version-file: '.nvmrc'`
- Vercel / Netlify / Cloudflare Pages：在环境变量中设置 `NODE_VERSION=24`
- Docker：基础镜像改为 `node:24-alpine` 或 `oven/bun:1`

### 5) 验收

```bash
node -v            # v24.x
npm pkg get engines
```

如输出符合上述，即完成升级。
