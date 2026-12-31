# Contact 号码底库 — 合规接入说明

## 口径（拍板）

- **允许：** 客户自备名单上的清洗、导入、去重、筛选、CRM 状态标记；节奏工具（慢速加人）；选填性别/年龄；分卷导出预设 100/500/1000/5000/10000/20000（亦可 2 万内自选，单卷上限 2 万）。
- **内测/验收：** 非正式上线、入口不对外卖、本阶段不收费；禁止非法用途；仅合规途径名单；用户自担行为；详见 `/terms` §7。
- **禁止：** 卡密/支付卡类、博彩工具、灰产采集、代售号库、写死磁盘母库路径、把成品 exe 上传正式站当对外售卖。
- 文案不写「躲风控」；客户自担各聊天软件协议与当地法。
- 验收包说明：`docs/免费联系人-内测验收打包.md`（`bun run electron:pack:contact-win`）。

本仓**已实现的就是上面「允许」部分**。源盘未拷进仓库的模块 = 默认不存在于产品面。

---

## 已接入（可用）

| 能力 | 位置 |
|------|------|
| `normalizePhone` / 多语言列名 / 提号 | `src/lib/contact-import.ts` |
| 导入去重、筛选、双库对比 | `account-ops` + `ContactArchivePanel` |
| UI | `/contact`；`/accounts` → 号码底库 |
| 桌面 | 打开同一工作台 URL（`SHUOGPT_WORKBENCH_URL`） |

### 支持导入格式

| 分组 | 扩展名 |
|------|--------|
| 表格 | `.csv` `.tsv` `.ssv` `.xlsx` `.xlsm` `.ods` |
| 办公 | `.docx` `.odt` `.rtf` `.md` |
| 结构化 | `.json` `.jsonl` `.ndjson` `.xml` `.sql` |
| 通讯录/网页 | `.vcf` `.vcard` `.html` `.htm` |
| 纯文本 | `.txt` `.log` `.text` |

`.xls` / `.doc`：请另存为 xlsx/docx/csv。DuckDB / Parquet：先在本地工具导出 CSV/XLSX 再导入。

数据在浏览器/客户端 **localStorage 号码池**，与慢速加人共用。

---

## 旧 Python 源盘路径（已废弃 · 勿拷进仓）

历史上 Contact Archive 独立工程曾有 `src/app/normalize.py`、`fields.py`、`importers/`、`edge.py`、`search.py`、`src/cli.py` 等。**本仓不保留、不登记、不移植这些路径。**

| 能力 | **现行唯一实现（本仓）** |
|------|--------------------------|
| 号码/邮箱清洗、列名映射 | `src/lib/contact-import.ts` |
| 导入去重、筛选、双库、分卷导出 | `src/lib/account-ops.ts` + `src/components/contact-archive-panel.tsx` |
| 页面 | `src/routes/contact.tsx` |

下列 **不接入**：授权破解 / keygen、博彩、卡密与支付卡、灰产采集、成品 exe 上生产、写死本机绝对路径。

**运行时：** 用户选文件 / 拖拽 / 粘贴；名单 **localStorage**，不上传 Partner。

---

## 以后可加深（仍合规）

```
用户自选文件或自有云快照
        ↓
本机底库（浏览器 / 客户端）
        ↓
去重 · CRM 状态 · 节奏加人
```

不做：地区母库预定、第三方名单交付、代持密码、指纹/住宅 IP 商品（代理位锁定至正式条款）。

---

## 与发布

见 `docs/workbench-before-desktop.md`。算法在 Web；数据客户自有；exe 不进正式站。
