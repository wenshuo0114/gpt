/**
 * Server-side AI upstream resolution.
 * Priority: BYOK → DeepSeek → (optional OpenAI/Claude env) → xAI → builtin_chat.
 */
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  DEFAULT_SHUOGPT_CHAT_MODEL,
  DEFAULT_SHUOGPT_CHAT_URL,
  coerceModelForEndpoint,
  mapProductModelToDeepseek,
  normalizeUpstreamModelId,
  resolveChatCompletionsUrl,
} from "@/lib/chat-upstream";

export const XAI_CHAT_URL = "https://api.x.ai/v1/chat/completions";
export const DEFAULT_XAI_MODEL = "grok-3";

export type UpstreamTarget = {
  url: string;
  headers: Record<string, string>;
  model: string;
  label: string;
};

/** Load selected secrets from .env.local / .env into process.env if missing. */
export function ensureAiEnv(): void {
  const wanted = [
    "OPENAI_BASE_URL",
    "OPENAI_API_KEY",
    "DEFAULT_MODEL",
    "CLAUDE_BASE_URL",
    "CLAUDE_API_KEY",
    "CLAUDE_MODEL",
    "XAI_API_KEY",
    "SHUOGPT_CHAT_API_KEY",
    "SHUOGPT_CHAT_URL",
    "SHUOGPT_CHAT_MODEL",
    "MG_API_KEY",
    "DEEPSEEK_API_KEY",
    "SHUOGPT_DEEPSEEK_API_KEY",
  ];
  if (wanted.every((k) => process.env[k])) return;
  try {
    const dirs: string[] = [];
    let dir = process.cwd();
    for (let i = 0; i < 8; i++) {
      dirs.push(dir);
      const parent = resolve(dir, "..");
      if (parent === dir) break;
      dir = parent;
    }
    const applyFile = (file: string) => {
      if (!existsSync(file)) return;
      for (const line of readFileSync(file, "utf8").split(/\r?\n/)) {
        const trimmed = line.trim();
        if (!trimmed || trimmed.startsWith("#")) continue;
        const eq = trimmed.indexOf("=");
        if (eq <= 0) continue;
        const key = trimmed.slice(0, eq).trim();
        if (!wanted.includes(key)) continue;
        let val = trimmed.slice(eq + 1).trim();
        if (
          (val.startsWith('"') && val.endsWith('"')) ||
          (val.startsWith("'") && val.endsWith("'"))
        ) {
          val = val.slice(1, -1);
        }
        if (!process.env[key] && val) process.env[key] = val;
      }
    };
    for (const d of dirs) {
      applyFile(resolve(d, ".env.local"));
      applyFile(resolve(d, ".env"));
    }
  } catch {
    /* ignore */
  }
}

const RETIRED_PLATFORM_MODELS = new Set(["messiah-v1", "god-c4"]);

export function normalizeXaiModel(requested: string | undefined): string {
  const fallback = process.env.XAI_MODEL?.trim() || DEFAULT_XAI_MODEL;
  const m = (requested ?? "").trim();
  if (!m) return fallback;
  // Map retired platform ids onto a Grok model when routing to xAI.
  if (RETIRED_PLATFORM_MODELS.has(m) || /messiah|god-c4/i.test(m)) return fallback;
  if (m.startsWith("openai/") || m.startsWith("google/")) return fallback;
  if (/^grok/i.test(m)) return m;
  return m || fallback;
}

/** Detect retired Messiah / Supabase Edge chat URLs (do not deploy; remap if still in .env). */
export function isMessiahGatewayUrl(url: string): boolean {
  return /api-v1-chat/i.test(url) || /gfqwqlrmtlkcgyzzhvio\.supabase\.co/i.test(url);
}

/**
 * Model id for configured SHUOGPT_CHAT_* (OpenAI-compatible only).
 * Retired messiah-v1 / god-c4 → env model or DeepSeek flash/pro.
 */
export function resolveBuiltinChatModel(
  chatBaseOrUrl: string,
  requested: string | undefined,
): string {
  const url = resolveChatCompletionsUrl(chatBaseOrUrl.trim() || DEFAULT_SHUOGPT_CHAT_URL);
  const envModel = process.env.SHUOGPT_CHAT_MODEL?.trim() || "";
  const m = (requested ?? "").trim();
  // Never keep messiah-v1 / god-c4 as wire ids — even if .env still points at old Edge URL.
  if (!m || RETIRED_PLATFORM_MODELS.has(m) || /messiah|god-c4|godc4/i.test(m)) {
    const chosen = envModel || mapProductModelToDeepseek(m || DEFAULT_SHUOGPT_CHAT_MODEL);
    return coerceModelForEndpoint(url, normalizeUpstreamModelId(chosen));
  }
  return coerceModelForEndpoint(url, normalizeUpstreamModelId(m));
}

export function isCreditError(status: number, bodyText: string): boolean {
  if (status === 402 || status === 403) return true;
  return /credit|quota|insufficient|licenses|top up/i.test(bodyText);
}

export type ByokProvider = {
  baseUrl: string;
  apiKey: string;
  model: string;
};

const BYOK_HOSTS = new Set([
  "api.anthropic.com",
  "api.deepseek.com",
  "api.groq.com",
  "api.moonshot.cn",
  "api.openai.com",
  "api.x.ai",
  "generativelanguage.googleapis.com",
  "open.bigmodel.cn",
  "openrouter.ai",
]);

function isIpLiteral(hostname: string): boolean {
  return /^\d{1,3}(?:\.\d{1,3}){3}$/.test(hostname) || hostname.includes(":");
}

/**
 * BYOK is intentionally allow-list only. The server must never fetch an
 * arbitrary client-provided URL because that turns /api/chat into an SSRF
 * primitive capable of reaching loopback, metadata and private services.
 */
export function validateByokBaseUrl(baseUrl: string): string {
  let parsed: URL;
  try {
    parsed = new URL(baseUrl.trim());
  } catch {
    throw new Error("BYOK API 地址格式无效");
  }
  const host = parsed.hostname.toLowerCase();
  const allowedSupabase = host.endsWith(".supabase.co");
  const allowedAzureOpenAi = host.endsWith(".openai.azure.com");
  if (
    parsed.protocol !== "https:" ||
    parsed.username ||
    parsed.password ||
    (parsed.port && parsed.port !== "443") ||
    isIpLiteral(host) ||
    (!BYOK_HOSTS.has(host) && !allowedSupabase && !allowedAzureOpenAi)
  ) {
    throw new Error("该 BYOK API 地址不在安全白名单中");
  }
  return parsed.toString();
}

function normalizeGatewayBaseUrl(baseUrl: string): string {
  const url = baseUrl.trim().replace(/\/+$/, "");
  if (!url) return url;
  if (/\/chat\/completions$/i.test(url)) return url;
  if (/\/api-v1-chat$/i.test(url)) return url;
  if (/\/v1$/i.test(url)) return url;
  if (/\/chat$/i.test(url)) return url;
  return url;
}

/**
 * HTTP header values must be ByteString (code points ≤ 255).
 * Placeholder keys with Chinese (e.g. 「你的真实密钥」) crash fetch with:
 * "Cannot convert argument to a ByteString because the character at index …"
 */
export function isAsciiSecret(value: string): boolean {
  if (!value) return false;
  for (let i = 0; i < value.length; i++) {
    if (value.charCodeAt(i) > 127) return false;
  }
  // Reject obvious Chinese placeholders that slipped into .env
  if (/你的|真实|密钥|请填写|example|changeme|placeholder/i.test(value)) return false;
  return value.length >= 8;
}

function bearerHeaders(apiKey: string): Record<string, string> | null {
  const key = apiKey.trim();
  if (!isAsciiSecret(key)) return null;
  return {
    "content-type": "application/json",
    Authorization: `Bearer ${key}`,
  };
}

/**
 * Ordered list of upstreams to try. First success wins.
 * Skips secrets that are non-ASCII / placeholder (avoids ByteString crash on translate).
 */
export function listUpstreamCandidates(opts: {
  model?: string;
  provider?: ByokProvider;
}): UpstreamTarget[] {
  ensureAiEnv();
  const out: UpstreamTarget[] = [];

  if (opts.provider?.apiKey && opts.provider?.baseUrl && opts.provider?.model) {
    const headers = bearerHeaders(opts.provider.apiKey);
    if (headers) {
      const safeBaseUrl = validateByokBaseUrl(opts.provider.baseUrl);
      const url = resolveChatCompletionsUrl(safeBaseUrl);
      // Always rewrite retired DeepSeek / platform ids.
      const rawModel = normalizeUpstreamModelId(opts.provider.model);
      const model = coerceModelForEndpoint(url, rawModel);
      out.push({
        url,
        headers,
        model,
        label: "byok",
      });
    }
  }

  /**
   * DeepSeek first for translation / builtin chat (after BYOK).
   * Official models: deepseek-v4-flash / deepseek-v4-pro only.
   */
  const deepseekKey =
    process.env.DEEPSEEK_API_KEY?.trim() ||
    process.env.SHUOGPT_DEEPSEEK_API_KEY?.trim() ||
    "";
  {
    const headers = bearerHeaders(deepseekKey);
    if (headers) {
      out.push({
        url: resolveChatCompletionsUrl("https://api.deepseek.com/v1"),
        headers,
        model: mapProductModelToDeepseek(
          opts.model || process.env.SHUOGPT_CHAT_MODEL || DEFAULT_SHUOGPT_CHAT_MODEL,
        ),
        label: "deepseek_direct",
      });
    }
  }

  const openaiKey = process.env.OPENAI_API_KEY?.trim() || "";
  const openaiBase = process.env.OPENAI_BASE_URL?.trim() || "";
  const openaiModel = process.env.DEFAULT_MODEL?.trim() || "";
  if (openaiKey && openaiBase) {
    const headers = bearerHeaders(openaiKey);
    if (headers) {
      out.push({
        url: resolveChatCompletionsUrl(normalizeGatewayBaseUrl(openaiBase)),
        headers,
        model: openaiModel || opts.model || DEFAULT_XAI_MODEL,
        label: "openai_compat",
      });
    }
  }

  const claudeKey = process.env.CLAUDE_API_KEY?.trim() || "";
  const claudeBase = process.env.CLAUDE_BASE_URL?.trim() || "";
  const claudeModel = process.env.CLAUDE_MODEL?.trim() || "";
  if (claudeKey && claudeBase) {
    const headers = bearerHeaders(claudeKey);
    if (headers) {
      out.push({
        url: resolveChatCompletionsUrl(normalizeGatewayBaseUrl(claudeBase)),
        headers,
        model: claudeModel || openaiModel || opts.model || DEFAULT_XAI_MODEL,
        label: "claude_compat",
      });
    }
  }

  const xaiKey = process.env.XAI_API_KEY?.trim() || "";
  {
    const headers = bearerHeaders(xaiKey);
    if (headers) {
      out.push({
        url: XAI_CHAT_URL,
        headers,
        model: normalizeXaiModel(opts.model),
        label: "xai",
      });
    }
  }

  const mgKey =
    process.env.SHUOGPT_CHAT_API_KEY?.trim() ||
    process.env.MG_API_KEY?.trim() ||
    "";
  const mgUrl = process.env.SHUOGPT_CHAT_URL?.trim() || DEFAULT_SHUOGPT_CHAT_URL;
  // Skip duplicate DeepSeek if already queued via DEEPSEEK_API_KEY.
  const mgIsDeepseek = /api\.deepseek\.com/i.test(mgUrl);
  if (!(mgIsDeepseek && deepseekKey)) {
    const headers = bearerHeaders(mgKey);
    if (headers) {
      const url = resolveChatCompletionsUrl(mgUrl);
      out.push({
        url,
        headers,
        model: resolveBuiltinChatModel(mgUrl, opts.model),
        label: "builtin_chat",
      });
    }
  }

  return out;
}
