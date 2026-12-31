# SHUOGPT Desktop · Antigravity / 谷歌 Agent 规则

**跨会话记忆**：先读 `docs/session-memory-2026-07-25.md`（工作台优先、旁路上游、Claude 脚本）。

你在 **Google Antigravity IDE** 里协作本仓库。界面与 VS Code 类似；请直接改代码，不要只给空泛建议。

## 语言

- 与用户全程 **简体中文**。
- 提交说明、UI 用户可见文案：按现有项目风格（中文为主）。

## 先读这些（按任务）

| 任务 | 必读 |
|------|------|
| 上游 Chat 故障 | `docs/upstream-ai-onboarding.md`（Messiah Edge 已停用） |

| 模块地图 | `docs/module-map.md` |

## 当前优先任务（工作台先 · 电脑端后）

见 `docs/workbench-before-desktop.md`。

1. **先把 Web 工作台改稳**（`bun run dev` / test / build）。  
2. **电脑端（桌面壳）工作台 OK 后再补** — 不要先做 Electron/安装包对齐。  
3. Messiah Edge **已停用、不再部署**；正式上游见 `docs/upstream-ai-onboarding.md`。
  
4. **不部署** VPS/生产，除非用户明确要求。

## 仓库习惯

- 包管理 / 脚本以仓库现有 `package.json` 为准（常用 bun）。
- **不要** force push / 改写已推送历史。
- **不要** 把密钥写进源码或会提交的 md；密钥只在用户本机 `.env` / IDE 设置。
- 密钥交接若用户打开了 `.local-private/` 或桌面密钥包：用完提醒勿提交。

## 与 Grok / 其它 Agent 的分工

- **权威备忘**：`docs/2026-09-06-备忘.md`（五项写顶；旧交接已去除）。Hub 派活；CX / CL / A0 不直连。
- **A0 开场**：`docs/A0-今日开场.md`。旧「Claude 全权干活 / claude-dirty」草稿已删，勿再引用。
- **你（谷歌 / Antigravity）**：本仓库内直接改文件和大块实现；未点名不推、不碰密钥。
- **Grok Build**：可接同一派活执行或验收；电脑端/Electron **后置**。
- 改完后用中文简短说明落盘路径与用法即可。
