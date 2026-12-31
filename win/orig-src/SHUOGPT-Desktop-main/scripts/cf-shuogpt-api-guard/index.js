/**
 * shuogpt-api-guard — Cloudflare 门卫（替代 messiah-edge-guard）
 * - api.shuogpt.com：限流后回源 VPS（orange-cloud 同源 fetch）
 * - studio.shuogpt.com：308 → ai.shuogpt.com
 * - 不再劫持 ai.shuogpt.com（正式站由 lauriescher68-hub-shuogpt-desktop 承载）
 * - 口径：留下、加强、不整换。认证限流含 /auth/2fa* 与 /auth/email*
 */
const ALLOWED_HOSTS = new Set(["api.shuogpt.com", "studio.shuogpt.com"]);
const PAYMENT_PATHS = new Set([
  "/payments/orders",
  "/api/v1/payment/create-order",
]);
const AUTH_PATHS = new Set(["/auth/login", "/auth/register", "/auth/refresh"]);

/** 登录/刷新之外：二次验证与邮箱验证也按认证限流（加强，不换门卫）。 */
function isAuthRateLimitedPath(pathname) {
  if (AUTH_PATHS.has(pathname)) return true;
  if (pathname.startsWith("/auth/2fa")) return true;
  if (pathname.startsWith("/auth/email")) return true;
  return false;
}
const AI_PATHS = new Set(["/translate", "/assistant/chat"]);
const ALLOWED_METHODS = new Set([
  "GET",
  "HEAD",
  "POST",
  "PUT",
  "PATCH",
  "DELETE",
  "OPTIONS",
]);

function json(status, detail, extraHeaders = {}) {
  return new Response(JSON.stringify({ detail }), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
      "x-content-type-options": "nosniff",
      ...extraHeaders,
    },
  });
}

function clientKey(request) {
  const ip = request.headers.get("CF-Connecting-IP") || "unknown";
  const auth = request.headers.get("Authorization") || "anonymous";
  return `${ip}:${auth.slice(-32)}`;
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (!ALLOWED_HOSTS.has(url.hostname)) return json(421, "host not allowed");

    if (url.hostname === "studio.shuogpt.com") {
      const destination = new URL(
        `${url.pathname}${url.search}`,
        "https://ai.shuogpt.com",
      );
      return new Response(null, {
        status: 308,
        headers: {
          location: destination.toString(),
          "cache-control": "public, max-age=3600",
          "strict-transport-security": "max-age=31536000; includeSubDomains",
          "x-content-type-options": "nosniff",
        },
      });
    }

    if (!ALLOWED_METHODS.has(request.method)) {
      return json(405, "method not allowed", {
        allow: [...ALLOWED_METHODS].join(", "),
      });
    }
    if (!request.headers.get("User-Agent")) return json(403, "user agent required");

    const length = Number(request.headers.get("Content-Length") || "0");
    if (!Number.isFinite(length) || length < 0) return json(400, "invalid content length");
    if (length > 8 * 1024 * 1024) return json(413, "request too large");

    if (request.method === "POST" && PAYMENT_PATHS.has(url.pathname)) {
      const result = await env.PAYMENT_RATE_LIMITER.limit({ key: clientKey(request) });
      if (!result.success) {
        return json(429, "too many order requests", { "retry-after": "60" });
      }
    }
    if (request.method === "POST" && isAuthRateLimitedPath(url.pathname)) {
      const result = await env.AUTH_RATE_LIMITER.limit({ key: clientKey(request) });
      if (!result.success) {
        return json(429, "too many authentication requests", { "retry-after": "60" });
      }
    }
    if (
      request.method === "POST" &&
      (AI_PATHS.has(url.pathname) || url.pathname.endsWith("/reply"))
    ) {
      const result = await env.AI_RATE_LIMITER.limit({ key: clientKey(request) });
      if (!result.success) {
        return json(429, "too many AI requests", { "retry-after": "60" });
      }
    }

    const headers = new Headers(request.headers);
    headers.set("X-Shuogpt-Edge", "cloudflare-worker");
    headers.delete("X-Forwarded-For");

    const upstream = new Request(url, {
      method: request.method,
      headers,
      body: request.body,
      redirect: "manual",
    });
    const response = await fetch(upstream);
    const secured = new Response(response.body, response);
    secured.headers.set("X-Shuogpt-Edge", "cloudflare-worker");
    secured.headers.set("X-Content-Type-Options", "nosniff");
    secured.headers.set("Referrer-Policy", "no-referrer");
    secured.headers.set(
      "Permissions-Policy",
      "camera=(), microphone=(), geolocation=()",
    );
    secured.headers.set(
      "Strict-Transport-Security",
      "max-age=31536000; includeSubDomains",
    );
    return secured;
  },
};
