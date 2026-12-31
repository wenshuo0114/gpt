# 上游 AI 正式接入说明（上线前）

> **边缘通道已停用**（Messiah Edge / Nghimmo 等）。产品只认 **正规厂商 API** 或客户 **BYOK**。  
> 充值 / 套餐 / 订单始终走自有 `https://api.shuogpt.com`，与本文无关。  
> 本说明只动本仓口径，**不动 VPS Partner**。

---

## 1. 环境变量

| 环境变量 | 含义 |
|----------|------|
| `SHUOGPT_CHAT_URL` | OpenAI 兼容根地址（如 `https://api.deepseek.com/v1`） |
| `SHUOGPT_CHAT_API_KEY` | 上游密钥（通常 `sk-...`） |
| `SHUOGPT_CHAT_MODEL` | 默认模型（如 `deepseek-v4-flash`） |

- 写在 **`.env.local`**（已 gitignore），不要提交。
- 样例见仓库根目录 `.env.example` / `.env.vps.example`。

---

## 2. 推荐上游（任选正规厂商）

### DeepSeek 官方

```env
SHUOGPT_CHAT_URL=https://api.deepseek.com/v1
SHUOGPT_CHAT_API_KEY=sk-xxxxxxxx
SHUOGPT_CHAT_MODEL=deepseek-v4-flash
```

### OpenAI 官方（或其它已列入 BYOK 白名单的厂商）

```env
SHUOGPT_CHAT_URL=https://api.openai.com/v1
SHUOGPT_CHAT_API_KEY=sk-xxxxxxxx
SHUOGPT_CHAT_MODEL=gpt-4o-mini
```

### 仅 BYOK（不配服务端上游）

可不写 `SHUOGPT_CHAT_*`；用户在 AI 实验室粘贴自己的正规厂商 Base URL / Key / 模型即可。  
AI Lab 当前闸门默认仅展示 DeepSeek / ElevenLabs（见 `feature-gates.ts`）。

---

## 3. 上线检查

- [ ] `.env` 未再出现 `api-v1-chat` / `messiah-v1` / `god-c4` / `mg_live_` / `nghimmo`
- [ ] `curl` 对 `$SHUOGPT_CHAT_URL/chat/completions`（或等价）返回 200
- [ ] AI 实验室：未填密钥时提示自备；填 BYOK 后可对话
- [ ] Cloudflare / VPS 密钥库已换成正式厂商 Key（勿用中文占位符）
