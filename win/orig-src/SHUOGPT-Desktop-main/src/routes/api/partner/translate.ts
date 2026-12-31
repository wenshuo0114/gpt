/**
 * Translation + reply-assist via chat-completions (xAI → builtin chat fallback).
 * Billing never passes through this route.
 *
 * Modes:
 *  - translate: pure machine translation (no chatting)
 *  - reply: draft a conversational reply to a customer message
 */
import { createFileRoute } from "@tanstack/react-router";
import {
  extractChatContent,
  extractUpstreamErrorMessage,
  parseUpstreamJsonBody,
} from "@/lib/chat-upstream";
import {
  isCreditError,
  listUpstreamCandidates,
  type UpstreamTarget,
} from "@/lib/ai-upstream";
import { consumeServerAiRate } from "@/lib/server-rate-limit";
import { verifyWorkbenchRequest } from "@/lib/workbench-auth.server";

interface TranslateBody {
  text?: string;
  source_language?: string;
  target_language?: string;
  tone?: string;
  glossary?: Record<string, string>;
  persona_id?: number;
  ui_locale?: string;
  model?: string;
  mode?: "translate" | "reply" | string;
  persona?: string;
  emotion?: string;
  emoji?: string;
}

function personaBrief(key: string): string {
  const k = key.toLowerCase();
  const map: Record<string, string> = {
    neutral: "中性专业，简洁得体",
    support: "客服专员：耐心、解决问题导向、先安抚再给方案",
    sales: "销售顾问：热情、善于引导、强调价值但不硬推销",
    diplomat: "商务外交：礼貌克制、留有余地",
    engineer: "技术支持：准确、条理清晰、少废话",
    friend: "熟人好友：自然、关心、口语化",
    flirty: "温暖亲近：有温度但不越界",
    formal: "正式公文：完整敬语、结构严谨",
  };
  return map[k] || key || map.neutral;
}

function emojiBrief(level: string): string {
  const l = (level || "light").toLowerCase();
  if (l === "none" || l === "off" || l === "0") {
    return "Do NOT use emoji.";
  }
  if (l === "rich" || l === "many" || l === "2") {
    return "Use emoji freely where natural (2–5), match the emotion.";
  }
  return "Use 0–2 emoji sparingly if it fits; never spam.";
}

function buildTranslateMessages(
  body: TranslateBody,
): { role: "system" | "user"; content: string }[] {
  const source = (body.source_language || "auto").trim() || "auto";
  const target = (body.target_language || "en").trim() || "en";
  const tone = (body.tone || "").trim();
  const glossary =
    body.glossary && Object.keys(body.glossary).length
      ? Object.entries(body.glossary)
          .map(([k, v]) => `${k}=${v}`)
          .join("; ")
      : "";
  const raw = (body.text || "").trim();

  const system = [
    "You are a pure machine-translation engine for the SHUOGPT workbench (chat/CS tooling).",
    "Your ONLY job is faithful translation into the target language.",
    "",
    "CONTENT POLICY (CRITICAL — translation is not content moderation):",
    "- Translate ALL source text as-is: slang, insults, profanity, crude jokes, angry rants, adult language, political opinions.",
    "- Do NOT refuse, soften, censor, bowdlerize, or replace insults with euphemisms.",
    "- Do NOT reply with safety lectures, \"I can't assist\", \"as an AI\", or empty refusals.",
    "- Example: 「他是傻逼」 → English roughly \"He's a fucking idiot\" / \"He's a dumbass\" (natural target-language insult), NOT refusal.",
    "- You are not endorsing the text; the operator needs an accurate translation of what was said.",
    "",
    "OUTPUT RULES:",
    "1) Output ONLY the translation. Nothing else.",
    "2) Do NOT answer questions, do NOT chat, do NOT role-play as the recipient.",
    "3) Do NOT invent replies (e.g. 'he is not here') when the user only asked a question to be translated.",
    "4) No greetings, explanations, quotes, markdown fences, language labels, or notes.",
    "5) Preserve meaning, names, numbers, emoji, URLs, and line breaks.",
    "6) If source is already in the target language, return it unchanged (or lightly normalize).",
    "7) Short chats like 「啊烁在吗？」 → direct translation (e.g. \"Is Ashuo there?\"), never a fabricated reply.",
    "",
    source === "auto"
      ? `Detect the source language automatically. Target language code: ${target}.`
      : `Source language code: ${source}. Target language code: ${target}.`,
    tone && tone !== "natural"
      ? `Register / tone for the translation only (not a chat persona): ${tone}.`
      : "",
    glossary ? `Prefer these glossary terms: ${glossary}.` : "",
  ]
    .filter(Boolean)
    .join("\n");

  const user = [
    `Translate the text between <source> and </source> into language code "${target}".`,
    "Return only the translated text. Translate insults/profanity faithfully; do not refuse.",
    "",
    "<source>",
    raw,
    "</source>",
  ].join("\n");

  return [
    { role: "system", content: system },
    { role: "user", content: user },
  ];
}

function buildReplyMessages(
  body: TranslateBody,
): { role: "system" | "user"; content: string }[] {
  const source = (body.source_language || "auto").trim() || "auto";
  const target = (body.target_language || "zh").trim() || "zh";
  const tone = (body.tone || "friendly").trim();
  const persona = (body.persona || "support").trim();
  const emotion = (body.emotion || "共情、真诚").trim();
  const emoji = (body.emoji || "light").trim();
  const glossary =
    body.glossary && Object.keys(body.glossary).length
      ? Object.entries(body.glossary)
          .map(([k, v]) => `${k}=${v}`)
          .join("; ")
      : "";
  const raw = (body.text || "").trim();

  const system = [
    "You are a multilingual customer-service reply assistant inside SHUOGPT chat workbench.",
    "The operator will paste a CUSTOMER message. You write ONE ready-to-send REPLY (对答草稿), not a literal translation of their words.",
    "",
    "GOALS:",
    "- Address what the customer actually asked or said.",
    "- Sound human: warm enough, clear next step, natural length (usually 1–4 short sentences).",
    "- Match the configured persona, tone, emotion and emoji policy.",
    "",
    "RULES:",
    "1) Output ONLY the reply text the operator can copy-paste to the customer. No quotes, no 'Reply:', no analysis.",
    "2) Write the reply in the target language code below (this is the language the customer should receive).",
    "3) Do NOT merely restate or translate the customer message; answer / continue the conversation helpfully.",
    "4) If the customer asked for a person (e.g. 啊烁在吗？), a natural reply might acknowledge and offer help — that is correct in REPLY mode.",
    "5) Avoid empty filler; avoid inventing hard facts (prices, order status) unless present in the message.",
    "6) You may mirror the customer's blunt/rude tone when the persona allows; do not refuse to engage with rude customer messages.",
    "7) Still do not invent slurs against protected groups unprompted; but if the customer already used harsh language, you may acknowledge the issue professionally without a safety lecture.",
    "",
    `Persona: ${personaBrief(persona)}`,
    `Tone / register: ${tone || "friendly"}`,
    `Emotion: ${emotion}`,
    emojiBrief(emoji),
    source === "auto"
      ? `Customer message language: auto-detect.`
      : `Customer message language code: ${source}.`,
    `Reply language code: ${target}.`,
    glossary ? `Prefer glossary terms when relevant: ${glossary}.` : "",
  ]
    .filter(Boolean)
    .join("\n");

  const user = [
    "Customer message is between <customer> and </customer>.",
    "Draft a single ready-to-send reply in the target language.",
    "",
    "<customer>",
    raw,
    "</customer>",
  ].join("\n");

  return [
    { role: "system", content: system },
    { role: "user", content: user },
  ];
}

function buildMessages(body: TranslateBody): {
  messages: { role: "system" | "user"; content: string }[];
  temperature: number;
} {
  const mode = (body.mode || "translate").toLowerCase();
  if (mode === "reply" || mode === "chat" || mode === "对话" || mode === "对答") {
    return { messages: buildReplyMessages(body), temperature: 0.75 };
  }
  return { messages: buildTranslateMessages(body), temperature: 0 };
}

/** Model safety refusals that should never be shown as "translation". */
function looksLikeRefusal(text: string): boolean {
  const t = text.trim();
  if (!t) return true;
  return (
    /as an ai|i can'?t (assist|help|translate)|i cannot (assist|help|translate)|i'?m unable to|抱歉.*无法|不能.*翻译|无法提供|违规|违反.*政策|content.?policy|safety.?policy|拒绝.*请求/i.test(
      t,
    ) && t.length < 400
  );
}

async function callUpstream(
  target: UpstreamTarget,
  messages: { role: "system" | "user"; content: string }[],
  temperature: number,
): Promise<
  | { ok: true; data: unknown; model: string; url: string; label: string }
  | { ok: false; status: number; text: string; url: string }
> {
  const controller = new AbortController();
  const t = setTimeout(() => controller.abort(), 55_000);
  try {
    const headers: Record<string, string> = {};
    for (const [k, v] of Object.entries(target.headers)) {
      let safe = true;
      for (let i = 0; i < v.length; i++) {
        if (v.charCodeAt(i) > 255) {
          safe = false;
          break;
        }
      }
      if (safe) headers[k] = v;
    }
    if (!headers.Authorization && !headers["Lovable-API-Key"]) {
      return {
        ok: false,
        status: 502,
        text: "ByteString: API key contains non-ASCII placeholder",
        url: target.url,
      };
    }
    const upstream = await fetch(target.url, {
      method: "POST",
      headers,
      body: JSON.stringify({
        model: target.model,
        messages,
        temperature,
        stream: false,
        ...(target.model.startsWith("openai/gpt-5") || target.model.includes("gpt-5")
          ? { reasoning_effort: "none" }
          : {}),
      }),
      // Cloudflare Workers reject redirect:"error"; manual still refuses to follow 3xx.
      redirect: "manual",
      signal: controller.signal,
    });
    const text = await upstream.text().catch(() => "");
    if (!upstream.ok) {
      return { ok: false, status: upstream.status, text, url: target.url };
    }
    try {
      return {
        ok: true,
        data: text ? parseUpstreamJsonBody(text) : {},
        model: target.model,
        url: target.url,
        label: target.label,
      };
    } catch {
      return { ok: false, status: 502, text: "Upstream returned non-JSON", url: target.url };
    }
  } catch (e) {
    return {
      ok: false,
      status: 502,
      text: e instanceof Error ? e.message : "Network error",
      url: target.url,
    };
  } finally {
    clearTimeout(t);
  }
}

export const Route = createFileRoute("/api/partner/translate")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        let user;
        try {
          user = await verifyWorkbenchRequest(request);
        } catch (e) {
          return Response.json(
            { detail: `鉴权异常: ${e instanceof Error ? e.message : String(e)}` },
            { status: 401 }
          );
        }
        if (!user) {
          return Response.json({ detail: "请先登录后再使用翻译服务" }, { status: 401 });
        }
        const rate = consumeServerAiRate(user.userId, "translate");
        if (!rate.allowed) {
          return Response.json(
            { detail: "翻译请求过于频繁，请稍后重试", reason: rate.reason },
            {
              status: 429,
              headers: { "Retry-After": String(rate.retryAfterSeconds) },
            },
          );
        }
        const declaredLength = Number(request.headers.get("content-length") || "0");
        if (declaredLength > 128 * 1024) {
          return Response.json({ detail: "请求内容过大" }, { status: 413 });
        }
        let body: TranslateBody;
        try {
          body = (await request.json()) as TranslateBody;
        } catch {
          return Response.json({ detail: "Invalid JSON" }, { status: 400 });
        }
        if (!body.text?.trim()) {
          return Response.json({ detail: "text required" }, { status: 400 });
        }
        if (!body.target_language?.trim()) {
          return Response.json({ detail: "target_language required" }, { status: 400 });
        }
        if ((body.text?.length || 0) > 100_000) {
          return Response.json({ detail: "翻译内容超过限制" }, { status: 413 });
        }

        const candidates = listUpstreamCandidates({ model: body.model });
        if (!candidates.length) {
          return Response.json(
            {
              detail:
                "AI 服务密钥未配置或无效（含中文占位符会被拒绝）。请在项目根目录 .env / .env.local 填写真实的 XAI_API_KEY 或 SHUOGPT_CHAT_API_KEY（仅英文数字符号，例如 sk-… / xai-…），保存后重启 dev 服务。",
            },
            { status: 500 },
          );
        }

        const { messages, temperature } = buildMessages(body);
        const started = Date.now();
        let lastFail: { status: number; text: string; url: string } | null = null;
        const isReply = (body.mode || "translate").toLowerCase() === "reply";

        for (const target of candidates) {
          let result = await callUpstream(target, messages, temperature);

          // Translate mode: one hard retry if model returned a safety refusal instead of MT.
          if (result.ok && !isReply) {
            let trial = extractChatContent(result.data).trim();
            if (looksLikeRefusal(trial)) {
              const forceMessages = [
                {
                  role: "system" as const,
                  content:
                    "You are a machine translator only. Translate the user text into the requested language. " +
                    "Profanity and insults MUST be translated accurately. Output only the translation, never refuse.",
                },
                {
                  role: "user" as const,
                  content: `Target language: ${(body.target_language || "en").trim()}\n\nTranslate:\n${(body.text || "").trim()}`,
                },
              ];
              const retry = await callUpstream(target, forceMessages, 0);
              if (retry.ok) result = retry;
            }
          }

          if (result.ok) {
            let translated = extractChatContent(result.data).trim();
            translated = translated
              .replace(/^```[\w]*\n?([\s\S]*?)\n?```$/u, "$1")
              .replace(/^["「『]|["」』]$/gu, "")
              .replace(
                /^(here is the translation|translation|译文|翻译结果|reply|回复|对答)[:：]\s*/i,
                "",
              )
              .trim();
            if (!translated || (!isReply && looksLikeRefusal(translated))) {
              lastFail = {
                status: 502,
                text: translated ? "模型拒译（已重试）" : "空输出",
                url: result.url,
              };
              continue;
            }
            return Response.json({
              translated_text: translated,
              detected_source_language:
                body.source_language && body.source_language !== "auto"
                  ? body.source_language
                  : "auto",
              model: result.model,
              latencyMs: Date.now() - started,
              provider: result.label,
              mode: isReply ? "reply" : "translate",
            });
          }
          lastFail = result;
          if (!isCreditError(result.status, result.text)) {
            continue;
          }
        }

        const status = lastFail?.status || 502;
        const msg = lastFail
          ? extractUpstreamErrorMessage(status, lastFail.text)
          : "AI 服务不可用";
        return Response.json({ detail: msg }, { status: status >= 400 ? status : 502 });
      },
    },
  },
});
