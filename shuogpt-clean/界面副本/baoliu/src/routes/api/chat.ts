import { createFileRoute } from "@tanstack/react-router";
import {
  coerceModelForEndpoint,
  extractChatContent,
  extractUpstreamErrorMessage,
  normalizeUpstreamModelId,
  parseUpstreamJsonBody,
} from "@/lib/chat-upstream";
import {
  isCreditError,
  listUpstreamCandidates,
  type UpstreamTarget,
} from "@/lib/ai-upstream";
import { consumeServerAiRate } from "@/lib/server-rate-limit";
import { verifyWorkbenchRequest } from "@/lib/workbench-auth.server";

interface ChatBody {
  messages: { role: "system" | "user" | "assistant"; content: string }[];
  model?: string;
  provider?: {
    baseUrl: string;
    apiKey: string;
    model: string;
  };
}

/** Never allow retired DeepSeek ids out the door. */
function safeModel(url: string, model: string | undefined): string {
  const coerced = coerceModelForEndpoint(url, model);
  const n = normalizeUpstreamModelId(coerced);
  // Belt-and-suspenders: if anything still looks like legacy chat id, force flash.
  if (/^deepseek-chat$/i.test(n) || /^deepseek-reasoner$/i.test(n)) {
    return "deepseek-v4-flash";
  }
  return n;
}

async function callUpstream(
  target: UpstreamTarget,
  messages: ChatBody["messages"],
): Promise<{ ok: true; data: unknown; model: string; url: string } | { ok: false; status: number; text: string; url: string }> {
  const controller = new AbortController();
  const t = setTimeout(() => controller.abort(), 55_000);
  const model = safeModel(target.url, target.model);
  try {
    const upstream = await fetch(target.url, {
      method: "POST",
      headers: target.headers,
      body: JSON.stringify({
        model,
        messages,
        temperature: 0.7,
        stream: false,
        ...(model.startsWith("openai/gpt-5.6")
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
    let data: unknown;
    try {
      data = text ? parseUpstreamJsonBody(text) : {};
    } catch {
      return { ok: false, status: 502, text: "Upstream returned non-JSON body", url: target.url };
    }
    return { ok: true, data, model, url: target.url };
  } catch (e) {
    const msg = e instanceof Error ? e.message : "Network error";
    return { ok: false, status: 502, text: msg, url: target.url };
  } finally {
    clearTimeout(t);
  }
}

export const Route = createFileRoute("/api/chat")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        let user;
        try {
          user = await verifyWorkbenchRequest(request);
        } catch (e) {
          return Response.json(
            { error: `鉴权异常: ${e instanceof Error ? e.message : String(e)}` },
            { status: 401 }
          );
        }
        if (!user) {
          return Response.json({ error: "请先登录后再使用 AI 服务" }, { status: 401 });
        }
        const rate = consumeServerAiRate(user.userId, "chat");
        if (!rate.allowed) {
          return Response.json(
            { error: "AI 请求过于频繁，请稍后重试", reason: rate.reason },
            {
              status: 429,
              headers: { "Retry-After": String(rate.retryAfterSeconds) },
            },
          );
        }
        const declaredLength = Number(request.headers.get("content-length") || "0");
        if (declaredLength > 128 * 1024) {
          return Response.json({ error: "请求内容过大" }, { status: 413 });
        }
        let body: ChatBody;
        try {
          body = (await request.json()) as ChatBody;
        } catch {
          return new Response(JSON.stringify({ error: "Invalid JSON" }), {
            status: 400,
            headers: { "content-type": "application/json" },
          });
        }
        if (!Array.isArray(body.messages) || body.messages.length === 0) {
          return new Response(JSON.stringify({ error: "messages required" }), {
            status: 400,
            headers: { "content-type": "application/json" },
          });
        }
        const contentSize = body.messages.reduce(
          (total, message) => total + (typeof message?.content === "string" ? message.content.length : 0),
          0,
        );
        if (body.messages.length > 100 || contentSize > 100_000) {
          return Response.json({ error: "对话内容超过限制" }, { status: 413 });
        }

        // Sanitize model ids before building upstream candidates.
        if (body.model) body.model = normalizeUpstreamModelId(body.model);
        if (body.provider?.model) {
          body.provider = {
            ...body.provider,
            model: safeModel(body.provider.baseUrl || "", body.provider.model),
          };
        }

        let candidates: UpstreamTarget[];
        try {
          candidates = listUpstreamCandidates({
            model: body.model,
            provider: body.provider,
          });
        } catch (error) {
          return Response.json(
            { error: error instanceof Error ? error.message : "BYOK API 地址无效" },
            { status: 400 },
          );
        }
        if (!candidates.length) {
          return new Response(
            JSON.stringify({
              error:
                "AI 服务密钥未配置。请设置 XAI_API_KEY 或 SHUOGPT_CHAT_API_KEY，或在 AI 实验室启用自备密钥。",
            }),
            { status: 500, headers: { "content-type": "application/json" } },
          );
        }

        const started = Date.now();
        let lastFail: { status: number; text: string; url: string } | null = null;

        for (const target of candidates) {
          const result = await callUpstream(target, body.messages);
          if (result.ok) {
            const content = extractChatContent(result.data);
            const usage =
              result.data && typeof result.data === "object" && "usage" in result.data
                ? (result.data as { usage?: unknown }).usage ?? null
                : null;
            return new Response(
              JSON.stringify({
                content,
                model: result.model,
                latencyMs: Date.now() - started,
                usage,
                provider: target.label,
              }),
              { headers: { "content-type": "application/json" } },
            );
          }
          lastFail = result;
          // Quota / no-credits → try next provider; other errors stop (except empty fallback chain).
          if (!isCreditError(result.status, result.text) && candidates.length === 1) {
            break;
          }
          if (!isCreditError(result.status, result.text) && target.label === "byok") {
            // BYOK hard fail — don't silently fall through with user key issues.
            const msg = extractUpstreamErrorMessage(result.status, result.text);
            return new Response(
              JSON.stringify({ error: msg, status: result.status }),
              { status: result.status || 502, headers: { "content-type": "application/json" } },
            );
          }
          if (!isCreditError(result.status, result.text)) {
            // Non-quota error on built-in: still try fallbacks once.
            continue;
          }
        }

        const status = lastFail?.status || 502;
        const msg = lastFail
          ? extractUpstreamErrorMessage(status, lastFail.text)
          : "AI 服务不可用";
        return new Response(
          JSON.stringify({
            error: msg,
            status,
          }),
          { status: status >= 400 ? status : 502, headers: { "content-type": "application/json" } },
        );
      },
    },
  },
});
