# SHUO GPT · 模块 ↔ 代码对照表（开发用）

```
// =========================================================================
// SHUO GPT 代码架构与核心功能模块落地点
// =========================================================================
```

## 1. 底库移植 & Contact Archive 级去重

| 路径 | 职责 |
|------|------|
| `src/lib/contact-import.ts` | 清洗、列名识别、提号、去重算法 |
| `src/routes/contact.tsx` | `/contact` 底库 UI |
| `src/routes/accounts.tsx` | `/accounts` 号码池 / 慢速任务 |
| `src/components/contact-archive-panel.tsx` | 导入/筛选/双库对比 UI |
| `docs/contact-archive-integration.md` | 移植说明 |

## 2. 设备信任 & 登录双重验证

| 路径 | 职责 |
|------|------|
| `src/lib/device-trust.ts` | 环境指纹哈希 + 2FA 联动 |
| `src/lib/vault-lock.ts` | 本机保险箱协议（库仍在；`/security` 页已拆除） |
| `src/components/totp-security-gate.tsx` | TOTP 门禁 |
| `src/routes/auth.tsx` | 登录注册 + 2FA |

> **说明：** CleanPersist / `/security` 一键回收线已拆除，不再维护。

## 3. 多 AI 聚合 & BYOK

| 路径 | 职责 |
|------|------|
| `src/lib/ai-catalog.ts` | 模型目录（含 voice 卡片） |
| `src/routes/ai-lab.tsx` | `/ai-lab` 对话聚合 + BYOK |
| `src/routes/api/chat.ts` | 上游 chat 代理 |
| `src/lib/ai-upstream.ts` | 上游候选与路由 |

## 4. 翻译 / 对话 / 人设

| 路径 | 职责 |
|------|------|
| `src/routes/translate.tsx` | `/translate` |
| `src/routes/chat.tsx` | `/chat` |
| `src/routes/personas.tsx` | `/personas` |
| `src/routes/bridge.tsx` | `/bridge` |

## 5. 充值 / 联盟入口 / 管理后台

| 路径 | 职责 |
|------|------|
| `src/routes/plans.tsx` | 套餐（自有会员；下单受 `PAYMENTS_UNLOCKED` 闸） |
| `src/routes/api/public/stripe-webhook.ts` | Stripe（关闸拒收） |
| `src/routes/admin*.tsx` | 运营后台 |
| `src/components/admin/payments-section.tsx` | 收付款 = **锁定壳**（假账本已拆） |
| `src/lib/feature-gates.ts` · `PAYMENTS_*` / `PARTNER_CATALOG_*` / `CUSTOMER_ENV_*` / `CLOUD_TRANSLATION_*` | 四闸默认关；对应运营/填写/云仓壳已拆 |
| `src/lib/partner-catalog-bridge.ts` | Web↔VPS 路径映射（开闸后再用） |
| `docs/partner-product-inventory-vps.md` | 联盟入口现行口径 |
| `docs/admin-payments.md` | 后台收付款现行口径 |
| `docs/customer-env-and-cloud-history.md` | 客户自备环境 + 云端历史现行口径 |

## 6. 架构部署与双通道 API

| 路径 | 职责 |
|------|------|
| `package.json` → `deploy:cf` | Cloudflare Worker 发布 |
| `src/lib/api-routing.ts` | own_billing / partner_ai / own_account |
| `backend/` · `docker-compose.yml` | VPS/API 骨架 |
| `src/lib/i18n.tsx` · `i18n-packs.ts` | 界面多语言 |

## 7. 模拟语音 & ElevenLabs 声音克隆

| 路径 | 职责 |
|------|------|
| `src/lib/voice-cloning.ts` | Key 存储、list voices、TTS、instant clone |
| `src/routes/voice-lab.tsx` | `/voice-lab` UI + **保姆教程** |
| `src/routes/api/voice/voices.ts` | 代理列音色（绕 CORS） |
| `src/routes/api/voice/tts.ts` | 代理文本转语音 |
| `src/routes/api/voice/clone.ts` | 代理声音克隆 |

## 8. 换脸 · 图片 · 视频 AI

| 路径 | 职责 |
|------|------|
| `src/lib/media-ai.ts` | Replicate 等 BYOK：图换脸 / 视频换脸 / 提示词 |
| `src/routes/media-lab.tsx` | `/media-lab` UI + **保姆教程** |
| `src/routes/api/media/run.ts` | 同源代理调用预测 API |

## 9. 文档（客户 / 销售）

| 路径 | 职责 |
|------|------|
| `docs/product-capability-onepager.md` | 客户一页白话能力表 |
| `docs/module-map.md` | 本文件 |
