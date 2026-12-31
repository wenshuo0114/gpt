/**
 * 请求保持原地址，不再改写到固定主机。
 */

/** 不再把请求改写到任何固定主机。 */
export const CANONICAL_API_ORIGIN = "";

/**
 * Hostnames whose requests must be rewritten to CANONICAL_API_ORIGIN at
 * runtime. Centralised here so the vite build-time scanner can allow-list
 * this single file and reject the same strings appearing anywhere else.
 *
 * Includes legacy hosts + current workbench host when misused as API base.
 * Current API host on http:// is force-upgraded to https.
 */
export const REWRITE_HOSTS = new Set<string>();

const INSTALL_FLAG = "__SHUO_RUNTIME_GUARD__";

/** Returns the rewritten URL if this URL should be redirected, else null. */
export function rewriteUrl(_input: string): string | null {
  return null;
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
