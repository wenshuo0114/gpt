import { PUBLIC_HTTPS } from "./site-config";
import { PARTNER_CATALOG_LOCK_DETAIL, PARTNER_CATALOG_UNLOCKED, PAYMENTS_LOCK_DETAIL, PAYMENTS_UNLOCKED } from "./feature-gates";
import {
  fetchAdminProductsBundle,
  rewritePartnerCatalogPath,
  transformPartnerCatalogRequest,
  transformPartnerCatalogResponse,
} from "./partner-catalog-bridge";

const UPSTREAM_ORIGIN = PUBLIC_HTTPS.api;

const FORWARDED_HEADERS = [
  "accept",
  "accept-language",
  "authorization",
  "content-type",
  "x-client-version",
] as const;

function upstreamUrl(request: Request, apiPath: string, search: string): string {
  return `${UPSTREAM_ORIGIN}${apiPath}${search}`;
}

function jsonResponse(body: unknown, status: number): Response {
  return Response.json(body, {
    status,
    headers: {
      "Cache-Control": "no-store",
    },
  });
}

export async function proxyShuogptApi({ request }: { request: Request }): Promise<Response> {
  if (request.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: { "Cache-Control": "no-store" } });
  }

  const local = new URL(request.url);
  const apiPath = local.pathname.replace(/^\/api\/shuogpt/, "") || "/";
  const method = request.method.toUpperCase();
  if (
    !PARTNER_CATALOG_UNLOCKED &&
    apiPath.startsWith("/admin/products") &&
    method !== "GET" &&
    method !== "HEAD"
  ) {
    return jsonResponse({ detail: PARTNER_CATALOG_LOCK_DETAIL }, 423);
  }

  if (
    !PAYMENTS_UNLOCKED &&
    method !== "GET" &&
    method !== "HEAD" &&
    (apiPath.startsWith("/payments/orders") || apiPath.startsWith("/catalog/orders"))
  ) {
    return jsonResponse({ detail: PAYMENTS_LOCK_DETAIL }, 423);
  }

  const headers = new Headers();
  /** HTTP header values must be ByteString (code points ≤ 255). Drop non-ASCII. */
  const safeHeader = (v: string | null): string | null => {
    if (!v) return null;
    for (let i = 0; i < v.length; i++) {
      if (v.charCodeAt(i) > 255) return null;
    }
    return v;
  };
  for (const key of FORWARDED_HEADERS) {
    const value = safeHeader(request.headers.get(key));
    if (value) headers.set(key, value);
  }
  headers.set("Accept", headers.get("Accept") || "application/json");
  headers.set(
    "User-Agent",
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36 SHUOGPT-Web/1.0",
  );

  if (method === "GET" && (apiPath === "/admin/products" || apiPath.startsWith("/admin/products?"))) {
    return fetchAdminProductsBundle(UPSTREAM_ORIGIN, headers);
  }

  const rewritten = rewritePartnerCatalogPath(apiPath, method);
  const upstreamPath = rewritten.path;
  const upstreamMethod = rewritten.method;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 25_000);

  try {
    let body: ArrayBuffer | undefined;
    if (upstreamMethod !== "GET" && upstreamMethod !== "HEAD") {
      const raw = await request.arrayBuffer();
      const text = new TextDecoder().decode(raw);
      const mapped = transformPartnerCatalogRequest(apiPath, method, text);
      body = mapped != null ? new TextEncoder().encode(mapped).buffer : raw;
      if (mapped != null) headers.set("content-type", "application/json");
    }

    const upstream = await fetch(upstreamUrl(request, upstreamPath, local.search), {
      method: upstreamMethod,
      headers,
      body,
      signal: controller.signal,
    });

    const responseHeaders = new Headers();
    const contentType = safeHeader(upstream.headers.get("content-type"));
    const requestId = safeHeader(upstream.headers.get("x-request-id"));
    if (contentType) responseHeaders.set("content-type", contentType);
    if (requestId) responseHeaders.set("x-request-id", requestId);
    responseHeaders.set("Cache-Control", "no-store");

    const rawBody = await upstream.arrayBuffer();
    const bodyText = new TextDecoder().decode(rawBody);
    const mapped = transformPartnerCatalogResponse(apiPath, upstreamMethod, upstream.status, bodyText);
    if (mapped != null) {
      responseHeaders.set("content-type", "application/json");
      return new Response(mapped, { status: upstream.status, headers: responseHeaders });
    }

    // Never forward non-ASCII statusText (some edges put Chinese there).
    return new Response(rawBody, {
      status: upstream.status,
      headers: responseHeaders,
    });
  } catch (error) {
    const message = error instanceof Error && error.name === "AbortError"
      ? "生产 API 响应超时，请稍后重试"
      : "无法连接生产 API，请稍后重试";
    return jsonResponse({ detail: message }, 502);
  } finally {
    clearTimeout(timer);
  }
}
