// @lovable.dev/vite-tanstack-config already includes the following — do NOT add them manually
// or the app will break with duplicate plugins:
//   - TanStack devtools (dev-only, first), tanstackStart, viteReact, tailwindcss, tsConfigPaths,
//     nitro (build-only using cloudflare as a default target), VITE_* env injection, @ path alias,
//     React/TanStack dedupe, error logger plugins, and sandbox detection (port/host/strictPort).
// You can pass additional config via defineConfig({ vite: { ... }, etc... }) if needed.
import { defineConfig } from "@lovable.dev/vite-tanstack-config";
import type { Plugin } from "vite";
import path from "node:path";

/**
 * Build-time hard block for retired / insecure API hosts.
 *
 * Two scan tiers:
 *  - SOURCE_FORBIDDEN: applied during `transform` to every business source
 *    file. Allowlist-gated so the runtime fetch-rewriter (which must know
 *    the retired hostnames to redirect them) does not trip the guard.
 *  - OUTPUT_FORBIDDEN: applied during `generateBundle` to the final chunks.
 *    Contains only values that must never appear anywhere in the shipped
 *    output — including the retired vip hosts is unsafe because the runtime
 *    rewriter legitimately embeds them as data keys. Instead we forbid the
 *    genuinely poisonous strings (double-prefix typos and insecure schemes).
 *
 * `api.messiahgpt.de` is transitional migration-only. It is NOT in either
 * list; source-scan allowlist covers its two legitimate call sites
 * (app-store LEGACY_ENDPOINT_HOSTS + fetch-rewriter REWRITE_HOSTS) via
 * naming convention — no other file may hardcode it as a default, doc, or
 * request target. If you need a new legitimate reference, add the file to
 * ALLOWED_FILES with a comment explaining why.
 */
const SOURCE_FORBIDDEN: Array<{ pattern: string; note: string }> = [
  { pattern: "api2.juejuezi.vip", note: "retired legacy host" },
  { pattern: "api.juejuezi.vip", note: "retired legacy host" },
  { pattern: "api.api.shuogpt.com", note: "double-prefix typo" },
  { pattern: "http://api.shuogpt.com", note: "insecure production entry (must be https)" },
  { pattern: "http://ai.shuogpt.com", note: "insecure legacy subdomain (must be https + migrated)" },
];

const OUTPUT_FORBIDDEN: Array<{ pattern: string; note: string }> = [
  { pattern: "api.api.shuogpt.com", note: "double-prefix typo" },
  { pattern: "http://api.shuogpt.com", note: "insecure production entry (must be https)" },
  { pattern: "http://ai.shuogpt.com", note: "insecure legacy subdomain (must be https)" },
];

/**
 * Files allowed to contain the retired hostnames as literal data. These
 * files own the migration surface — every other file must go through them.
 */
const ALLOWED_FILES = [
  "src/lib/fetch-rewriter.ts",
  "src/lib/app-store.tsx",
  "vite.config.ts",
  // Documentation & E2E — legitimately mention retired hostnames for guidance
  // and hermetic (page.route-mocked) test coverage. Never imported by the app.
  "README-SECURITY.md",
  "e2e/api-flow.spec.ts",
];

const SKIPPED_FILES = ["routeTree.gen.ts"];
const SKIPPED_DIRS = ["node_modules", ".output", "dist", ".nitro", ".tanstack", ".git"];
const SKIPPED_EXTS = new Set([".lockb", ".lock"]);

function toPosix(p: string): string {
  return p.split(path.sep).join("/");
}

function isAllowedSource(id: string): boolean {
  const posix = toPosix(id);
  if (SKIPPED_FILES.some((f) => posix.endsWith(f))) return true;
  if (SKIPPED_DIRS.some((d) => posix.includes(`/${d}/`))) return true;
  if (SKIPPED_EXTS.has(path.extname(posix))) return true;
  return ALLOWED_FILES.some((a) => posix.endsWith(a));
}

function apiHostGuardPlugin(): Plugin {
  return {
    name: "shuogpt:forbidden-host-guard",
    enforce: "pre",
    apply: "build",
    transform(code, id) {
      // Only scan business source files (js/ts/tsx/jsx/json). Skip virtual
      // modules, node_modules, allowlisted migration files.
      if (id.includes("\0")) return null;
      if (isAllowedSource(id)) return null;
      if (!/\.(?:mts|cts|m?js|c?js|tsx?|jsx?|json|html|css|svg|md)$/i.test(id)) return null;

      const hits: string[] = [];
      for (const { pattern, note } of SOURCE_FORBIDDEN) {
        if (code.includes(pattern)) {
          hits.push(`  ✗ ${toPosix(id)}  →  "${pattern}" (${note})`);
        }
      }
      if (hits.length > 0) {
        this.error(
          "\n[shuogpt:forbidden-host-guard] Forbidden API host reference(s) in source:\n" +
            hits.join("\n") +
            "\n\nAllowed only in: " +
            ALLOWED_FILES.join(", ") +
            "\nReplace with https://api.shuogpt.com; rely on src/lib/fetch-rewriter.ts for legacy compatibility.\n",
        );
      }
      return null;
    },
    generateBundle(_options, bundle) {
      const hits: string[] = [];
      for (const [fileName, chunk] of Object.entries(bundle)) {
        const source =
          chunk.type === "chunk"
            ? chunk.code
            : typeof chunk.source === "string"
              ? chunk.source
              : "";
        if (!source) continue;
        for (const { pattern, note } of OUTPUT_FORBIDDEN) {
          if (source.includes(pattern)) {
            hits.push(`  ✗ ${fileName}  →  "${pattern}" (${note})`);
          }
        }
      }
      if (hits.length > 0) {
        this.error(
          "\n[shuogpt:forbidden-host-guard] Forbidden API host reference(s) leaked into build output:\n" +
            hits.join("\n") +
            "\n",
        );
      }
    },
  };
}

export default defineConfig({
  tanstackStart: {
    // Redirect TanStack Start's bundled server entry to src/server.ts (our SSR error wrapper).
    // nitro/vite builds from this
    server: { entry: "server" },
  },
  vite: {
      plugins: [apiHostGuardPlugin()],
    // LAN access (phone / other PC): bind all interfaces; allow non-localhost Host headers.
    // Use http://<本机局域网IP>:8081 — not only localhost.
    server: {
      host: "0.0.0.0",
      port: 8081,
      strictPort: true,
      // Vite 6+ may block unknown hosts without this
      allowedHosts: true,
    },
  },
});
