/**
 * Chat upstream helpers for OpenAI-compatible gateways and direct chat URLs.
 * Messiah Edge (api-v1-chat / messiah-v1 / god-c4) is retired — do not deploy it.
 */

/** Default upstream chat URL (override with SHUOGPT_CHAT_URL). Translation uses DeepSeek. */
export const DEFAULT_SHUOGPT_CHAT_URL =
  "https://api.deepseek.com/v1/chat/completions";

/** Default model id for the upstream chat channel (DeepSeek official). */
export const DEFAULT_SHUOGPT_CHAT_MODEL = "deepseek-v4-flash";

/** Known model ids for optional server-side SHUOGPT_CHAT_* (OpenAI-compatible). */
export const SHUOGPT_CHAT_MODELS = ["deepseek-v4-flash", "deepseek-v4-pro"] as const;
export type ShuogptChatModel = (typeof SHUOGPT_CHAT_MODELS)[number];

/**
 * Map retired DeepSeek model ids to current official names.
 * As of 2026-07-24, only `deepseek-v4-flash` and `deepseek-v4-pro` are accepted.
 * Old `deepseek-chat` ≈ flash non-thinking; `deepseek-reasoner` ≈ flash thinking.
 */
const DEEPSEEK_MODEL_ALIASES: Record<string, string> = {
  "deepseek-chat": "deepseek-v4-flash",
  "deepseek-reasoner": "deepseek-v4-flash",
  "deepseek-v3": "deepseek-v4-flash",
  "deepseek-v3.1": "deepseek-v4-flash",
  "deepseek-v3.2": "deepseek-v4-flash",
  "deepseek-coder": "deepseek-v4-flash",
  "deepseek-coder-v2": "deepseek-v4-flash",
};

/** True if base URL is DeepSeek official API. */
export function isDeepseekApiUrl(url: string | null | undefined): boolean {
  return /api\.deepseek\.com/i.test(String(url ?? ""));
}

/** Normalize a model id before calling upstream (DeepSeek aliases + trim). */
export function normalizeUpstreamModelId(model: string | null | undefined): string {
  const raw = String(model ?? "").trim();
  if (!raw) return raw;
  const lower = raw.toLowerCase();
  if (DEEPSEEK_MODEL_ALIASES[lower]) return DEEPSEEK_MODEL_ALIASES[lower];
  // Any other deepseek-* legacy name → flash (except already-valid v4 ids).
  if (/^deepseek/i.test(lower) && !/^deepseek-v4-(flash|pro)$/i.test(lower)) {
    return "deepseek-v4-flash";
  }
  return raw;
}

/**
 * Map legacy aliases onto DeepSeek official ids when calling DeepSeek directly.
 * Retired platform names (messiah-v1 / god-c4) → flash / pro.
 */
export function mapProductModelToDeepseek(model: string | null | undefined): string {
  const m = String(model ?? "").trim();
  if (!m) return "deepseek-v4-flash";
  if (/^deepseek-v4-(flash|pro)$/i.test(m)) return m.toLowerCase();
  if (/god-c4|godc4|reasoner|pro/i.test(m) && !/flash/i.test(m)) return "deepseek-v4-pro";
  if (/messiah|deepseek-chat|^deepseek/i.test(m)) return "deepseek-v4-flash";
  return "deepseek-v4-flash";
}

/**
 * When talking to DeepSeek API, force a currently accepted model id.
 * Prevents 400: "supported … deepseek-v4-pro or deepseek-v4-flash, but you passed deepseek-chat".
 */
export function coerceModelForEndpoint(
  endpointUrl: string,
  model: string | null | undefined,
): string {
  const m = normalizeUpstreamModelId(model);
  if (!isDeepseekApiUrl(endpointUrl)) return m;
  if (/^deepseek-v4-(flash|pro)$/i.test(m)) return m.toLowerCase();
  return mapProductModelToDeepseek(m);
}

/** True when an upstream still remaps to retired DeepSeek model names. */
export function isRetiredDeepseekGatewayError(status: number, bodyText: string): boolean {
  if (status < 400) return false;
  const t = String(bodyText ?? "");
  return (
    /deepseek-chat|deepseek-reasoner/i.test(t) &&
    /deepseek-v4-(flash|pro)|supported API model/i.test(t)
  );
}

/**
 * Resolve a user-supplied base URL into a POST target.
 * - Full chat endpoints (`.../api-v1-chat`, `.../chat/completions`, trailing `/chat`)
 *   are used as-is.
 * - OpenAI-style roots (`.../v1`) get `/chat/completions` appended.
 */
export function resolveChatCompletionsUrl(baseOrChatUrl: string): string {
  const base = baseOrChatUrl.trim().replace(/\/+$/, "");
  if (!base) return base;

  if (
    /\/chat\/completions$/i.test(base) ||
    /\/api-v1-chat$/i.test(base) ||
    /\/v1\/chat$/i.test(base) ||
    /\/functions\/v1\/[^/]+-chat$/i.test(base)
  ) {
    return base;
  }

  // Trailing /chat that is not already /chat/completions
  if (/\/chat$/i.test(base)) return base;

  return `${base}/chat/completions`;
}

/** Pull assistant text from common OpenAI / gateway response shapes. */
export function extractChatContent(data: unknown): string {
  if (!data || typeof data !== "object") return "";
  const d = data as Record<string, unknown>;

  const choices = d.choices;
  if (Array.isArray(choices) && choices.length > 0) {
    const first = choices[0] as Record<string, unknown>;
    const msg = first?.message as Record<string, unknown> | undefined;
    if (typeof msg?.content === "string") return msg.content;
    if (typeof first?.text === "string") return first.text;
    const delta = first?.delta as Record<string, unknown> | undefined;
    if (typeof delta?.content === "string") return delta.content;
  }

  if (typeof d.content === "string") return d.content;
  if (typeof d.translated_text === "string") return d.translated_text;
  if (typeof d.reply === "string") return d.reply;
  if (typeof d.output === "string") return d.output;

  const message = d.message;
  if (message && typeof message === "object") {
    const m = message as Record<string, unknown>;
    if (typeof m.content === "string") return m.content;
  }

  const dataField = d.data;
  if (dataField && typeof dataField === "object") {
    const nested = extractChatContent(dataField);
    if (nested) return nested;
  }

  return "";
}

/** CodexHub 等网关会在 JSON 后再粘 `data: [DONE]`，整段 JSON.parse 会失败。 */
export function parseUpstreamJsonBody(text: string): unknown {
  const raw = (text || "").trim();
  if (!raw) return {};
  try {
    return JSON.parse(raw);
  } catch {
    /* continue */
  }
  const done = raw.search(/data:\s*\[DONE\]/i);
  if (done > 0) {
    const head = raw.slice(0, done).trim();
    try {
      return JSON.parse(head);
    } catch {
      /* continue */
    }
  }
  let last: unknown;
  for (const line of raw.split(/\r?\n/)) {
    const m = line.match(/^data:\s*(.*)$/);
    if (!m) continue;
    const payload = m[1].trim();
    if (!payload || payload === "[DONE]") continue;
    try {
      last = JSON.parse(payload);
    } catch {
      /* skip */
    }
  }
  if (last !== undefined) return last;
  throw new SyntaxError("Upstream returned non-JSON");
}

/** Prefer nested OpenAI-style `error.message` from gateway JSON. */
export function extractUpstreamErrorMessage(status: number, rawText: string): string {
  if (/ByteString|greater than 255/i.test(rawText)) {
    return "上游密钥或请求头含中文占位符，已被拦截。请把 .env 里的 API Key 换成纯英文数字（不要用「你的真实密钥」这类字）。";
  }
  if (isRetiredDeepseekGatewayError(status, rawText)) {
    return (
      "上游仍把旧模型名转给已停用的下游，所以会失败。" +
      "请把 .env 的 SHUOGPT_CHAT_URL / KEY / MODEL 换成正规厂商 OpenAI 兼容网关（如 DeepSeek），" +
      "或在 AI 实验室启用 BYOK。边缘通道已停用，不再部署。"
    );
  }

  const fallback =
    status === 401
      ? "Authentication failed — check your API key."
      : status === 402
        ? "Credits exhausted — top up your workspace."
        : status === 429
          ? "Rate limit — please retry shortly."
          : rawText.slice(0, 500) || `Upstream ${status}`;

  if (!rawText) return fallback;
  try {
    const parsed = JSON.parse(rawText) as Record<string, unknown>;
    if (typeof parsed.error === "string" && parsed.error.trim()) return parsed.error;
    if (parsed.error && typeof parsed.error === "object") {
      const e = parsed.error as Record<string, unknown>;
      if (typeof e.message === "string" && e.message.trim()) {
        // Nested Upstream error: { error: { message: "Upstream error: {...}" } }
        if (isRetiredDeepseekGatewayError(status, e.message)) {
          return extractUpstreamErrorMessage(status, e.message);
        }
        return e.message;
      }
    }
    if (typeof parsed.message === "string" && parsed.message.trim()) {
      if (isRetiredDeepseekGatewayError(status, parsed.message)) {
        return extractUpstreamErrorMessage(status, parsed.message);
      }
      return parsed.message;
    }
    if (typeof parsed.detail === "string" && parsed.detail.trim()) return parsed.detail;
  } catch {
    /* keep fallback */
  }
  return fallback;
}

export function looksLikeDirectChatUrl(url: string): boolean {
  const u = url.trim().replace(/\/+$/, "");
  return (
    /\/api-v1-chat$/i.test(u) ||
    /\/chat\/completions$/i.test(u) ||
    /\/functions\/v1\/[^/]+-chat$/i.test(u)
  );
}
