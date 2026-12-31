/**
 * Voice lab / Face-swap lab access gates.
 *
 * Triple requirement (all must pass for execute):
 *  1. Login + membership tier: voice + face image ≥ pro (中级); face video ≥ elite (高级)
 *  2. Add-on flag: addon_voice / addon_faceswap / addon_faceswap_video
 *  3. Dedicated API key: ElevenLabs (voice) and/or Replicate (face) BYOK
 *
 * 已拍板 2026-08-17：登录 + 档位 + Key；Key 非唯一条件；禁止免费用户仅 BYOK。
 * 2026-08-18：平台可配 ELEVENLABS_API_KEY；用户 BYOK 仍可覆盖。
 * Server must re-check on /api/voice/* and /api/media/* — client gate is UX only.
 */
import type { Entitlements, Tier, User } from "./mock-api";
import { getEffectiveTier, tierAtLeast } from "./account-contract";

export type LabAddon = "addon_voice" | "addon_faceswap" | "addon_faceswap_video";

/** Optional add-ons on entitlements (server may omit → treat as none). */
export type LabEntitlements = Entitlements & {
  addons?: string[];
};

export type LabGateReason =
  | "ok"
  | "need_login"
  | "need_tier"
  | "need_addon"
  | "need_api_key";

export type LabGate = {
  ok: boolean;
  reason: LabGateReason;
  /** Human-readable Chinese message for lock UI */
  message: string;
  minTier: Tier;
  addon: LabAddon;
};

const MSG = {
  need_login: "请先登录。",
  need_tier_pro: "需要中级会员及以上。内测请到套餐页留邮箱预定，暂不出售套餐。",
  need_tier_elite: "需要高级会员及以上。内测请到套餐页留邮箱预定，暂不出售套餐。",
  need_addon_voice: "需要开通「模拟语音」。内测请联系客服，或到套餐页预定。",
  need_addon_face: "需要开通「AI 换脸」。内测请联系客服，或到套餐页预定。",
  need_addon_face_video: "需要开通「换脸视频」。内测请联系客服，或到套餐页预定。",
  need_api_voice:
    "需要专用 Key：本机已接平台 ElevenLabs 时可直接用；也可自备 Key 覆盖。内测期间不卖 Key。",
  need_api_replicate:
    "需要专用 Replicate Key：在本页粘贴官网 Token（r8_…）。内测期间不卖 Key。",
  ok: "已授权，可使用。",
} as const;

const MSG_EN = {
  need_login: "Sign in to the workbench first.",
  need_tier_pro: "Intermediate membership or above. During beta, leave your email on the plans page — plans are not for sale yet.",
  need_tier_elite: "Elite membership or above. During beta, leave your email on the plans page — plans are not for sale yet.",
  need_addon_voice: "The Voice add-on is required. Contact support during beta, or reserve on the plans page.",
  need_addon_face: "The AI face-swap add-on is required. Contact support during beta, or reserve on the plans page.",
  need_addon_face_video: "The face-swap video add-on is required. Contact support during beta, or reserve on the plans page.",
  need_api_voice:
    "A dedicated key is required: use the platform ElevenLabs key on this machine, or paste your own to override. We do not sell keys during beta.",
  need_api_replicate:
    "A dedicated Replicate key is required: paste the official token (r8_…) on this page. We do not sell keys during beta.",
  ok: "Authorized. Ready to use.",
} as const;

export function labGateMessageEn(gate: LabGate): string {
  if (gate.reason === "need_login") return MSG_EN.need_login;
  if (gate.reason === "need_tier") return gate.minTier === "elite" ? MSG_EN.need_tier_elite : MSG_EN.need_tier_pro;
  if (gate.reason === "need_addon") {
    if (gate.addon === "addon_voice") return MSG_EN.need_addon_voice;
    if (gate.addon === "addon_faceswap_video") return MSG_EN.need_addon_face_video;
    return MSG_EN.need_addon_face;
  }
  if (gate.reason === "need_api_key") {
    return gate.addon === "addon_voice" ? MSG_EN.need_api_voice : MSG_EN.need_api_replicate;
  }
  return MSG_EN.ok;
}

function hasAddon(ent: LabEntitlements | null, addon: LabAddon): boolean {
  const list = ent?.addons;
  if (!list || !Array.isArray(list)) {
    // Dev/demo: if server has not shipped addons yet, pro+ can open UI but still need API.
    // Treat addon as granted when tier is enough so BYOK-only users aren't double-blocked in mock.
    return true;
  }
  return list.includes(addon) || list.includes("*");
}

function baseGate(
  user: User | null,
  entitlements: LabEntitlements | null,
  minTier: Tier,
  addon: LabAddon,
  hasApiKey: boolean,
  needApiMessage: string,
): LabGate {
  if (!user) {
    return { ok: false, reason: "need_login", message: MSG.need_login, minTier, addon };
  }
  const tier = getEffectiveTier(user, entitlements);
  if (!tierAtLeast(tier, minTier)) {
    return {
      ok: false,
      reason: "need_tier",
      message: minTier === "elite" ? MSG.need_tier_elite : MSG.need_tier_pro,
      minTier,
      addon,
    };
  }
  if (!hasAddon(entitlements, addon)) {
    const msg =
      addon === "addon_voice"
        ? MSG.need_addon_voice
        : addon === "addon_faceswap_video"
          ? MSG.need_addon_face_video
          : MSG.need_addon_face;
    return { ok: false, reason: "need_addon", message: msg, minTier, addon };
  }
  if (!hasApiKey) {
    return { ok: false, reason: "need_api_key", message: needApiMessage, minTier, addon };
  }
  return { ok: true, reason: "ok", message: MSG.ok, minTier, addon };
}

/** 中级+ · 模拟语音 */
export function gateVoice(
  user: User | null,
  entitlements: LabEntitlements | null,
  apiKey: string,
): LabGate {
  return baseGate(user, entitlements, "pro", "addon_voice", Boolean(apiKey?.trim()), MSG.need_api_voice);
}

/** 中级+ · 换脸图片 */
export function gateFaceImage(
  user: User | null,
  entitlements: LabEntitlements | null,
  apiKey: string,
): LabGate {
  return baseGate(user, entitlements, "pro", "addon_faceswap", Boolean(apiKey?.trim()), MSG.need_api_replicate);
}

/** 高级+ · 换脸视频 */
export function gateFaceVideo(
  user: User | null,
  entitlements: LabEntitlements | null,
  apiKey: string,
): LabGate {
  return baseGate(user, entitlements, "elite", "addon_faceswap_video", Boolean(apiKey?.trim()), MSG.need_api_replicate);
}

/** Privacy / authorization copy shown on first enter. */
export const LAB_PRIVACY_NOTICE_ZH = {
  title: "使用前请了解授权和隐私",
  bullets: [
    "这是内测：中级及以上可用模拟语音和换脸图，高级及以上可用换脸视频。套餐暂不出售，请到套餐页留邮箱预定。",
    "必须用该能力的专用 Key：语音用 ElevenLabs，换脸用 Replicate，和翻译 Key 不是一把。请到官方充值挂上，不要用二道贩子兑换码。内测不卖 Key。",
    "真实使用时：人声、人脸、原片会用你的 Key 发给上游，按上游自己的条款处理。我们不是「不中转」，只是默认不把这些材料存进自己的服务器。",
    "成品只留在本次页面，关闭标签即消失；本页不做声纹/人脸/成品的本机暂存开关。我们不用这些材料训练模型，也不做业务存档。",
    "生成的语音、图像、视频属于深度合成，会标明「AI 生成」。请勿用来冒充真人。完整合同以律师审过的文本为准，本页是使用条件。",
  ],
  accept: "我已了解：会发往上游；我方默认不存；生成物标 AI，不得冒充真人",
} as const;

export const LAB_PRIVACY_NOTICE_EN = {
  title: "Before you use this lab",
  bullets: [
    "This is a closed beta: Pro+ for voice and face images; Elite+ for face video. Plans are not for sale yet — reserve on the plans page with your email.",
    "Each lab needs its own key: ElevenLabs for voice, Replicate for face-swap — not the translation key. Buy from the official vendor. Do not use reseller redeem codes. We do not sell keys during beta.",
    "In real use, voice, faces, and source media go to the upstream provider with your key, under that provider’s terms. We do relay to upstream. We do not, by default, store this media on our servers.",
    "Outputs stay on this page only and disappear when you close the tab. There is no local cache toggle. We do not train on this media, and we do not keep a business archive of it.",
    "Generated voice, images, and video are deep synthesis and will be labeled AI-generated. Do not use them to impersonate a real person. This page is the product terms; a lawyer-reviewed contract comes later.",
  ],
  accept: "I understand: it goes upstream; we do not save it by default; AI-labeled, no impersonation",
} as const;

export const LAB_BIO_CONSENT_ZH = {
  voice: {
    title: "单独同意 · 处理声纹",
    body: "克隆或合成语音需要处理你上传的人声样本。这与上面的「我已了解」不是同一回事。你可以随时撤回。撤回后将无法继续生成。",
    accept: "我单独同意处理我的声纹用于本次语音功能",
    withdraw: "撤回声纹同意",
  },
  face: {
    title: "单独同意 · 处理人脸",
    body: "换脸需要处理你上传的人脸图像或视频。这与上面的「我已了解」不是同一回事。你可以随时撤回。撤回后将无法继续生成。",
    accept: "我单独同意处理我的人脸用于本次换脸功能",
    withdraw: "撤回人脸同意",
  },
} as const;

export const LAB_BIO_CONSENT_EN = {
  voice: {
    title: "Separate consent · voiceprint",
    body: "Cloning or synthesizing speech processes your uploaded voice samples. This is not the same as “I understand” above. You can withdraw at any time. After withdrawal, generation stops.",
    accept: "I separately consent to processing my voiceprint for this voice lab",
    withdraw: "Withdraw voiceprint consent",
  },
  face: {
    title: "Separate consent · face",
    body: "Face swap processes your uploaded face image or video. This is not the same as “I understand” above. You can withdraw at any time. After withdrawal, generation stops.",
    accept: "I separately consent to processing my face for this media lab",
    withdraw: "Withdraw face consent",
  },
} as const;
