/**
 * Global fetch rewriter — production API hardening.
 *
 * Silently rewrites requests targeted at legacy / insecure SHUOGPT hosts to
 * the configured production API origin (VITE_PUBLIC_API_HOST). Custom user
 * endpoints (self-hosted or third-party) are left untouched.
 *
 * This is the runtime companion to the build-time hard block in
 * vite.config.ts — the build catches static references, this catches
 * anything that slips through at runtime (dynamic strings, cached state,
 * third-party SDKs, etc.).
 */

import { API_HOST, PUBLIC_HTTPS, WORKBENCH_HOST } from "./site-config";

/** Canonical production API origin（env 可改，无尾斜杠）. */
export const CANONICAL_API_ORIGIN = PUBLIC_HTTPS.api;

/**
 * Hostnames whose requests must be rewritten to CANONICAL_API_ORIGIN at
 * runtime. Centralised here so the vite build-time scanner can allow-list
 * this single file and reject the same strings appearing anywhere else.
 *
 * Includes legacy hosts + current workbench host when misused as API base.
 * Current API host on http:// is force-upgraded to https.
 */
export const REWRITE_HOSTS = new Set<string>([
  "api2.juejuezi.vip",
  "api.juejuezi.vip",
  "ai.shuogpt.com",
  "api.shuogpt.de",
  "api.messiahgpt.de",
  WORKBENCH_HOST,
]);

const INSTALL_FLAG = "__SHUO_RUNTIME_GUARD__";

/** Returns the rewritten URL if this URL should be redirected, else null. */
export function rewriteUrl(input: string): string | null {
  let u: URL;
  try {
    // Support absolute URLs only; bail on relative or opaque values.
    u = new URL(input);
  } catch {
    return null;
  }
  if (u.protocol !== "http:" && u.protocol !== "https:") return null;

  const host = u.hostname;
  const isHttpCanonical = host === API_HOST && u.protocol === "http:";
  // Already on canonical https API — no rewrite
  if (host === API_HOST && u.protocol === "https:") return null;
  if (!REWRITE_HOSTS.has(host) && !isHttpCanonical) return null;

  const canonical = new URL(CANONICAL_API_ORIGIN);
  canonical.pathname = u.pathname;
  canonical.search = u.search;
  canonical.hash = u.hash;
  return canonical.toString();
}

export function installFetchRewriter(): void {
  if (typeof globalThis === "undefined") return;
  const g = globalThis as unknown as Record<string, unknown> & { fetch?: typeof fetch };
  if (g[INSTALL_FLAG]) return;
  if (typeof g.fetch !== "function") return;

  const originalFetch = g.fetch.bind(globalThis) as typeof fetch;

  const wrapped: typeof fetch = (input, init) => {
    try {
      // Case 1: string URL
      if (typeof input === "string") {
        const target = rewriteUrl(input);
        if (target) return originalFetch(target, init);
        return originalFetch(input, init);
      }

      // Case 2: URL object
      if (typeof URL !== "undefined" && input instanceof URL) {
        const target = rewriteUrl(input.toString());
        if (target) return originalFetch(target, init);
        return originalFetch(input, init);
      }

      // Case 3: Request object
      if (typeof Request !== "undefined" && input instanceof Request) {
        const target = rewriteUrl(input.url);
        if (target) {
          // Re-materialise the Request against the new URL, preserving
          // method / headers / body / credentials / mode / etc.
          const rebuilt = new Request(target, {
            method: input.method,
            headers: input.headers,
            body:
              input.method === "GET" || input.method === "HEAD"
                ? undefined
                : input.clone().body,
            mode: input.mode,
            credentials: input.credentials,
            cache: input.cache,
            redirect: input.redirect,
            referrer: input.referrer,
            referrerPolicy: input.referrerPolicy,
            integrity: input.integrity,
            keepalive: input.keepalive,
            signal: input.signal,
          });
          return originalFetch(rebuilt, init);
        }
        return originalFetch(input, init);
      }
    } catch {
      // Never let the rewriter crash the app — fall through to original.
    }
    return originalFetch(input as RequestInfo, init);
  };

  try {
    g.fetch = wrapped;
    Object.defineProperty(g, INSTALL_FLAG, {
      value: true,
      writable: false,
      configurable: true,
      enumerable: false,
    });
  } catch {
    // Non-fatal — leave original fetch in place.
  }
}
