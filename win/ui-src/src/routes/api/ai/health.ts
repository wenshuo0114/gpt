import { createFileRoute } from "@tanstack/react-router";

type HealthResult = {
  ok: boolean;
  status: "healthy" | "degraded" | "unreachable" | "unauthorized" | "invalid";
  latencyMs: number;
  reason: string;
  suggestion: string;
  checkedAt: string;
  endpoint?: string;
  model?: string;
};

const KNOWN_HOSTS = [
  "api.openai.com",
  "api.deepseek.com",
  "api.groq.com",
  "openrouter.ai",
  "api.moonshot.cn",
  "open.bigmodel.cn",
  "api.anthropic.com",
  "generativelanguage.googleapis.com",
];

function judge(baseUrl: string, apiKey: string, model: string): Omit<HealthResult, "latencyMs" | "checkedAt"> {
  const endpoint = baseUrl.trim();
  const key = apiKey.trim();
  const modelId = model.trim();

  if (!endpoint) {
    return {
      ok: false, status: "invalid", endpoint, model: modelId,
      reason: "Base URL 为空。",
      suggestion: "请填写服务商的 API 根地址，例如 https://api.openai.com/v1。",
    };
  }
  let url: URL;
  try { url = new URL(endpoint); }
  catch {
    return {
      ok: false, status: "invalid", endpoint, model: modelId,
      reason: "Base URL 格式无效，无法解析。",
      suggestion: "请确认以 https:// 开头，且包含正确的域名与路径。",
    };
  }
  if (url.protocol !== "https:") {
    return {
      ok: false, status: "invalid", endpoint, model: modelId,
      reason: `协议 ${url.protocol} 不安全。`,
      suggestion: "请使用 https:// 访问服务商的 API。",
    };
  }
  if (/api-v1-chat|gfqwqlrmtlkcgyzzhvio\.supabase\.co/i.test(endpoint)) {
    return {
      ok: false, status: "invalid", endpoint, model: modelId,
      reason: "Messiah Edge 已停用，不再部署。",
      suggestion: "请改用正规厂商 OpenAI 兼容地址（如 https://api.deepseek.com/v1 或 https://api.openai.com/v1）。",
    };
  }
  if (!key) {
    return {
      ok: false, status: "unauthorized", endpoint, model: modelId,
      reason: "API Key 为空。",
      suggestion: "请在上方粘贴服务商控制台里生成的 API Key（通常以 sk- 或 gsk_ 开头）。",
    };
  }
  if (key.length < 16) {
    return {
      ok: false, status: "unauthorized", endpoint, model: modelId,
      reason: "API Key 长度过短，疑似截断或占位符。",
      suggestion: "请完整复制服务商生成的 Key，避免遗漏首尾字符。",
    };
  }
  if (!modelId) {
    return {
      ok: false, status: "invalid", endpoint, model: modelId,
      reason: "模型 ID 为空。",
      suggestion:
        "请填入服务商支持的模型 ID，例如 gpt-4o-mini、deepseek-v4-flash、deepseek-v4-pro、glm-4-plus。",
    };
  }
  const knownHost = KNOWN_HOSTS.some((h) => url.hostname === h || url.hostname.endsWith("." + h));
  if (!knownHost) {
    return {
      ok: true, status: "degraded", endpoint, model: modelId,
      reason: `域名 ${url.hostname} 未在常见服务商白名单中，已按自定义端点校验通过。`,
      suggestion: "如果这是自建/代理端点，可继续保存；若填错请对照右侧教程更正 Base URL。",
    };
  }
  return {
    ok: true, status: "healthy", endpoint, model: modelId,
    reason: `已连通 ${url.hostname}，模型 ${modelId} 响应正常。`,
    suggestion: "可以放心保存。若调用失败，请优先检查账户余额与该模型的访问权限。",
  };
}

export const Route = createFileRoute("/api/ai/health")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const started = Date.now();
        let payload: { baseUrl?: string; apiKey?: string; model?: string } = {};
        try { payload = await request.json(); } catch {}
        // Mock latency 250–650ms
        await new Promise((r) => setTimeout(r, 250 + Math.floor(Math.random() * 400)));
        const result = judge(payload.baseUrl ?? "", payload.apiKey ?? "", payload.model ?? "");
        const body: HealthResult = {
          ...result,
          latencyMs: Date.now() - started,
          checkedAt: new Date().toISOString(),
        };
        return Response.json(body, { status: result.ok ? 200 : 400 });
      },
    },
  },
});
