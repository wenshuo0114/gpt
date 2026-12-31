# 工作台 · 客户端 · VPS · Cloudflare 同步与发布

目标：所有工作台功能（会员、充值、翻译/对话、号码底库、人设、运营台）在本地开发后，**同一套能力**同步到：

1. **Web 工作台**（ai.shuogpt.com / studio.shuogpt.com）
2. **桌面客户端**（Electron 壳加载正式页或本地包）
3. **VPS 后端**（api.shuogpt.com / messiah 会话）
4. **Cloudflare**（Worker / 边缘代理 / R2 制品仓；纯静态 Pages 不足以承载 `/api/shuogpt/*`）

---

## 仓库与本机路径

| 角色 | 路径 / 地址 |
|------|-------------|
| **当前主仓库** | `C:\Users\zheng\SHUOGPT-Desktop` |
| 联系人内测打包 | `bun run electron:pack:contact-win` → `electron-release/SHUOGPT-Contact-Beta-win32-x64/` |
| 集成说明 | `docs/contact-archive-integration.md` |
| 内测口径 | `docs/免费联系人-内测验收打包.md` |

> **已清理：** 不再登记桌面 `Contact_Archive_Dev原`、`src/app/*.py`、`src/cli.py` 等旧 Python 源盘路径；号码底库以本仓 `src/lib/contact-import.ts` 为准。

---

## 推荐发布流水线（最后一步一起上线）

```
本地 Cursor 开发 (SHUOGPT-Desktop)
        │
        ▼  git push → GitHub main
GitHub CI + Cloudflare Worker 构建 Web (ai.shuogpt.com)
        │
        ├─► VPS：docker 更新 api / messiah 会话 / 支付入账
        │
        ├─► 桌面壳：指向 https://ai.shuogpt.com （或打包内嵌 dist）
        │
        └─► CF R2：上传客户端安装包 + 更新 manifest
              (win/mac/linux + SHA256 + 版本号)
```

### R2 建议对象布局

```
r2://shuogpt-releases/
  desktop/
    0.1.0/
      SHUOGPT-win32-x64.zip
      SHUOGPT-mac.tar.gz
      SHUOGPT-linux.AppImage
      SHA256SUMS.txt
    latest.json          # { version, urls, sha256 }
  number-db/             # 可选：云端母库导出（后期）
    master-YYYYMMDD.csv
```

客户端启动时读 `latest.json` 做更新检查；上传用 Wrangler 或 CI secrets（`CF_ACCOUNT_ID` / `R2_ACCESS_KEY`）。

### 当前仓库内的 release manifest

当前已提供预览版 manifest：

```text
public/releases/latest.json
public/downloads/latest.json
```

注意：现有 `public/downloads/shuogpt-desktop-*-0.1.0.tar.gz` 是 **桌面脚手架 scaffold**，不是签名后的正式 EXE/DMG/AppImage。正式上线前必须替换为真实安装包，并重新计算 `sha256` 与 `size_bytes`。

R2 上传示例（需要 Cloudflare 凭据，勿提交到仓库）：

```bash
wrangler r2 object put shuogpt-releases/desktop/0.1.0/shuogpt-desktop-win-0.1.0.tar.gz --file public/downloads/shuogpt-desktop-win-0.1.0.tar.gz
wrangler r2 object put shuogpt-releases/desktop/0.1.0/shuogpt-desktop-mac-0.1.0.tar.gz --file public/downloads/shuogpt-desktop-mac-0.1.0.tar.gz
wrangler r2 object put shuogpt-releases/desktop/0.1.0/shuogpt-desktop-linux-0.1.0.tar.gz --file public/downloads/shuogpt-desktop-linux-0.1.0.tar.gz
wrangler r2 object put shuogpt-releases/desktop/latest.json --file public/releases/latest.json
```

---

## 能力分层（哪些现在就能同步）

| 能力 | Web 工作台 | 桌面客户端 | VPS | CF R2 |
|------|------------|------------|-----|-------|
| 登录 / 2FA / 会员实时同步 | ✅ | ✅（打开正式域） | ✅ me/entitlements | — |
| 翻译 / 对话双模式 | ✅ | ✅ | AI key 在服务端 | — |
| 运营台改套餐 | ✅ studio | — | ✅ admin API | — |
| 号码底库本地导入去重 | ✅（浏览器） | ✅ 应走本地盘 | 后期云端 | 后期母库 |
| Contact Archive DuckDB | 导出 CSV 再导入 | **桌面直连 DuckDB** | 可选同步 | 可选快照 |
| USDT 填哈希自动入账 | UI 有，入账待 VPS | 同 Web | **待做链上核对** | — |

---

## Contact 号码底库（已接入工作台）

实现见 `docs/contact-archive-integration.md`：

- 号码清洗 / 列名识别 → `src/lib/contact-import.ts`
- 去重 / 筛选 / 分卷导出 → `account-ops` + `ContactArchivePanel`
- 数据：**浏览器 localStorage**，不上传 Partner

**尚未接：** 直接读 DuckDB 母库（需用户先导出 CSV/XLSX 再导入）。

### 建议工作流（现在）

1. 自有名单导出为 CSV/XLSX（或粘贴）
2. 工作台 **号码底库 → 导入**
3. 筛选 / 分卷导出验收

---

## 「最后一步一起同步上传」检查清单

- [ ] `bun run build` 无报错
- [ ] 会员各档同步：侧栏 / 人设 / 运营中心一致
- [ ] 正式域 `ai.shuogpt.com` / `studio.shuogpt.com` 冒烟
- [ ] VPS：API + 会话容器健康
- [ ] 桌面客户端打开正式域登录成功
- [ ] 安装包 + SHA256 上传 R2，`latest.json` 更新（当前仓库已有 scaffold manifest，正式包待替换）
- [ ] （可选）联系人页导入 CSV 验收

---

## Cursor 继续开发

```
打开文件夹: C:\Users\zheng\SHUOGPT-Desktop
终端:       bun run dev
部署现网:   bun run deploy:cf
```
