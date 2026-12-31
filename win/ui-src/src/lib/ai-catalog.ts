// Curated vendor model reference for AI Lab (informational).
// All cards require the user's own official-vendor / OpenAI-compatible key (BYOK).
// Not a built-in free gateway catalog.
// Surface export is gated: only unlocked vendors (see feature-gates).
//
// `tagline` and `strengths` below are i18n keys (see src/lib/i18n.tsx),
// resolved with t() at render time in ai-lab.tsx — not literal display text.

import { AI_LAB_UNLOCKED_VENDORS, BYOK_UNLOCKED_PRESET_IDS } from "@/lib/feature-gates";

export type AIModality = "chat" | "image" | "video" | "voice" | "code" | "translate" | "search";

export interface AIModelCard {
  id: string;
  name: string;
  vendor: string;
  modality: AIModality;
  tagline: string;
  strengths: string[];
  badge?: "flagship" | "fast" | "cheap" | "new" | "byok";
  provider: "byok";
  gatewayId?: string;
  docs?: string;
}

/** Full reference list — not shown until vendor is unlocked in feature-gates. */
const AI_CATALOG_ALL: AIModelCard[] = [
  // Chat / reasoning — reference only; wire via BYOK
  {
    id: "gpt-5.5",
    name: "GPT-5.5",
    vendor: "OpenAI",
    modality: "chat",
    tagline: "catalog.gpt-5.5.tagline",
    strengths: ["catalog.gpt-5.5.s1", "catalog.gpt-5.5.s2", "catalog.gpt-5.5.s3"],
    badge: "flagship",
    provider: "byok",
  },
  {
    id: "gpt-5.4-mini",
    name: "GPT-5.4 mini",
    vendor: "OpenAI",
    modality: "chat",
    tagline: "catalog.gpt-5.4-mini.tagline",
    strengths: ["catalog.gpt-5.4-mini.s1", "catalog.gpt-5.4-mini.s2", "catalog.gpt-5.4-mini.s3"],
    badge: "fast",
    provider: "byok",
  },
  {
    id: "gpt-5.6-luna",
    name: "GPT-5.6 Luna",
    vendor: "OpenAI",
    modality: "chat",
    tagline: "catalog.gpt-5.6-luna.tagline",
    strengths: ["catalog.gpt-5.6-luna.s1", "catalog.gpt-5.6-luna.s2", "catalog.gpt-5.6-luna.s3"],
    badge: "cheap",
    provider: "byok",
  },
  {
    id: "gemini-3.1-pro",
    name: "Gemini 3.1 Pro",
    vendor: "Google",
    modality: "chat",
    tagline: "catalog.gemini-3.1-pro.tagline",
    strengths: ["catalog.gemini-3.1-pro.s1", "catalog.gemini-3.1-pro.s2", "catalog.gemini-3.1-pro.s3"],
    badge: "new",
    provider: "byok",
  },
  {
    id: "gemini-3.5-flash",
    name: "Gemini 3.5 Flash",
    vendor: "Google",
    modality: "chat",
    tagline: "catalog.gemini-3.5-flash.tagline",
    strengths: ["catalog.gemini-3.5-flash.s1", "catalog.gemini-3.5-flash.s2", "catalog.gemini-3.5-flash.s3"],
    badge: "fast",
    provider: "byok",
  },

  // Image
  {
    id: "gemini-3-pro-image",
    name: "Gemini 3 Pro Image",
    vendor: "Google",
    modality: "image",
    tagline: "catalog.gemini-3-pro-image.tagline",
    strengths: ["catalog.gemini-3-pro-image.s1", "catalog.gemini-3-pro-image.s2", "catalog.gemini-3-pro-image.s3"],
    badge: "flagship",
    provider: "byok",
  },
  {
    id: "gemini-3.1-flash-image",
    name: "Nano Banana 2",
    vendor: "Google",
    modality: "image",
    tagline: "catalog.gemini-3.1-flash-image.tagline",
    strengths: ["catalog.gemini-3.1-flash-image.s1", "catalog.gemini-3.1-flash-image.s2", "catalog.gemini-3.1-flash-image.s3"],
    badge: "fast",
    provider: "byok",
  },
  {
    id: "gpt-image-2",
    name: "GPT Image 2",
    vendor: "OpenAI",
    modality: "image",
    tagline: "catalog.gpt-image-2.tagline",
    strengths: ["catalog.gpt-image-2.s1", "catalog.gpt-image-2.s2", "catalog.gpt-image-2.s3"],
    provider: "byok",
  },
  {
    id: "midjourney-v7",
    name: "Midjourney v7",
    vendor: "Midjourney",
    modality: "image",
    tagline: "catalog.midjourney-v7.tagline",
    strengths: ["catalog.midjourney-v7.s1", "catalog.midjourney-v7.s2", "catalog.midjourney-v7.s3"],
    badge: "byok",
    provider: "byok",
  },
  {
    id: "flux-pro",
    name: "FLUX 1.1 Pro Ultra",
    vendor: "Black Forest Labs",
    modality: "image",
    tagline: "catalog.flux-pro.tagline",
    strengths: ["catalog.flux-pro.s1", "catalog.flux-pro.s2", "catalog.flux-pro.s3"],
    badge: "byok",
    provider: "byok",
  },

  // Voice / TTS / clone
  {
    id: "elevenlabs-v3",
    name: "ElevenLabs",
    vendor: "ElevenLabs",
    modality: "voice",
    tagline: "catalog.elevenlabs-v3.tagline",
    strengths: ["catalog.elevenlabs-v3.s1", "catalog.elevenlabs-v3.s2", "catalog.elevenlabs-v3.s3"],
    badge: "byok",
    provider: "byok",
    docs: "/voice-lab",
  },
  {
    id: "openai-tts-hd",
    name: "OpenAI TTS HD",
    vendor: "OpenAI",
    modality: "voice",
    tagline: "catalog.openai-tts-hd.tagline",
    strengths: ["catalog.openai-tts-hd.s1", "catalog.openai-tts-hd.s2", "catalog.openai-tts-hd.s3"],
    badge: "byok",
    provider: "byok",
  },
  {
    id: "whisper-large-v3",
    name: "Whisper Large v3",
    vendor: "OpenAI",
    modality: "voice",
    tagline: "catalog.whisper-large-v3.tagline",
    strengths: ["catalog.whisper-large-v3.s1", "catalog.whisper-large-v3.s2", "catalog.whisper-large-v3.s3"],
    badge: "byok",
    provider: "byok",
  },

  // Video
  {
    id: "sora-2",
    name: "Sora 2",
    vendor: "OpenAI",
    modality: "video",
    tagline: "catalog.sora-2.tagline",
    strengths: ["catalog.sora-2.s1", "catalog.sora-2.s2", "catalog.sora-2.s3"],
    badge: "byok",
    provider: "byok",
  },
  {
    id: "kling-2",
    name: "Kling 2.0 Master",
    vendor: "Kuaishou",
    modality: "video",
    tagline: "catalog.kling-2.tagline",
    strengths: ["catalog.kling-2.s1", "catalog.kling-2.s2", "catalog.kling-2.s3"],
    badge: "byok",
    provider: "byok",
  },
  {
    id: "veo-3",
    name: "Veo 3",
    vendor: "Google",
    modality: "video",
    tagline: "catalog.veo-3.tagline",
    strengths: ["catalog.veo-3.s1", "catalog.veo-3.s2", "catalog.veo-3.s3"],
    badge: "byok",
    provider: "byok",
  },

  // Code
  {
    id: "claude-4.5-sonnet",
    name: "Claude 4.5 Sonnet",
    vendor: "Anthropic",
    modality: "code",
    tagline: "catalog.claude-4.5-sonnet.tagline",
    strengths: ["catalog.claude-4.5-sonnet.s1", "catalog.claude-4.5-sonnet.s2", "catalog.claude-4.5-sonnet.s3"],
    badge: "byok",
    provider: "byok",
  },
  {
    id: "deepseek-v4-flash",
    name: "DeepSeek V4 Flash",
    vendor: "DeepSeek",
    modality: "code",
    tagline: "catalog.deepseek-v4-flash.tagline",
    strengths: ["catalog.deepseek-v4-flash.s1", "catalog.deepseek-v4-flash.s2", "catalog.deepseek-v4-flash.s3"],
    badge: "byok",
    provider: "byok",
  },
  {
    id: "deepseek-v4-pro",
    name: "DeepSeek V4 Pro",
    vendor: "DeepSeek",
    modality: "code",
    tagline: "catalog.deepseek-v4-pro.tagline",
    strengths: ["catalog.deepseek-v4-pro.s1", "catalog.deepseek-v4-pro.s2", "catalog.deepseek-v4-pro.s3"],
    badge: "byok",
    provider: "byok",
  },

  // Search
  {
    id: "perplexity-sonar-pro",
    name: "Perplexity Sonar Pro",
    vendor: "Perplexity",
    modality: "search",
    tagline: "catalog.perplexity-sonar-pro.tagline",
    strengths: ["catalog.perplexity-sonar-pro.s1", "catalog.perplexity-sonar-pro.s2", "catalog.perplexity-sonar-pro.s3"],
    badge: "byok",
    provider: "byok",
  },
];

const unlockedVendors = new Set<string>(AI_LAB_UNLOCKED_VENDORS);

/** Product surface: only vendors SHUO already has official keys for. */
export const AI_CATALOG: AIModelCard[] = AI_CATALOG_ALL.filter((m) => unlockedVendors.has(m.vendor));

/** Icon keys map to Lucide in AI Lab UI (no emoji — avoids Telegram-bot look). */
export type AIModalityIcon =
  | "chat"
  | "image"
  | "video"
  | "voice"
  | "code"
  | "translate"
  | "search";

// `label` values are i18n keys, resolved with t() at render time in ai-lab.tsx.
export const MODALITY_META: Record<AIModality, { label: string; icon: AIModalityIcon }> = {
  chat: { label: "catalog.modality.chat", icon: "chat" },
  image: { label: "catalog.modality.image", icon: "image" },
  video: { label: "catalog.modality.video", icon: "video" },
  voice: { label: "catalog.modality.voice", icon: "voice" },
  code: { label: "catalog.modality.code", icon: "code" },
  translate: { label: "catalog.modality.translate", icon: "translate" },
  search: { label: "catalog.modality.search", icon: "search" },
};

// Preset OpenAI-compatible endpoints for BYOK (official vendors + custom).
// No middleman / gray-market reseller presets on the product surface.
// Locked presets stay in ALL; surface only shows unlocked ids.
const BYOK_PRESETS_ALL = [
  { id: "openai", name: "OpenAI", baseUrl: "https://api.openai.com/v1", exampleModel: "gpt-4o-mini" },
  { id: "deepseek", name: "DeepSeek", baseUrl: "https://api.deepseek.com/v1", exampleModel: "deepseek-v4-flash" },
  { id: "groq", name: "Groq", baseUrl: "https://api.groq.com/openai/v1", exampleModel: "llama-3.3-70b-versatile" },
  { id: "openrouter", name: "OpenRouter", baseUrl: "https://openrouter.ai/api/v1", exampleModel: "anthropic/claude-3.5-sonnet" },
  { id: "moonshot", name: "Moonshot / Kimi", baseUrl: "https://api.moonshot.cn/v1", exampleModel: "moonshot-v1-32k" },
  { id: "zhipu", name: "Zhipu GLM", baseUrl: "https://open.bigmodel.cn/api/paas/v4", exampleModel: "glm-4-plus" },
  { id: "custom", name: "Custom OpenAI-compatible", baseUrl: "", exampleModel: "" },
] as const;

const unlockedPresetIds = new Set<string>(BYOK_UNLOCKED_PRESET_IDS);

export const BYOK_PRESETS = BYOK_PRESETS_ALL.filter((p) => unlockedPresetIds.has(p.id));
