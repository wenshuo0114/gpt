import { createFileRoute } from "@tanstack/react-router";
import { PUBLIC_HTTPS } from "@/lib/site-config";

/**
 * GET /api/seo/metadata?current_lang=zh&current_path=/dashboard
 *
 * Mirrors the SHUOGPT FastAPI core (v4.2) contract exactly so the
 * Lovable front-end can hydrate <html lang> and <link rel="alternate">
 * against either backend. Response shape:
 *   { html_lang: string, hreflangs: { hreflang, href }[] }
 */

const SITE_ORIGIN = PUBLIC_HTTPS.www;
const LANG_MAP: Record<string, string> = { zh: "zh-CN", en: "en", ja: "ja" };
const SUPPORTED = ["zh", "en", "ja"] as const;

export const Route = createFileRoute("/api/seo/metadata")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const url = new URL(request.url);
        const currentLang = (url.searchParams.get("current_lang") ?? "zh").toLowerCase();
        const rawPath = url.searchParams.get("current_path") ?? "/";
        const path = rawPath.startsWith("/") ? rawPath : `/${rawPath}`;
        const cleanPath = path === "/" ? "" : path;
        const htmlLang = LANG_MAP[currentLang] ?? currentLang;

        const hreflangs = SUPPORTED.map((lang) => ({
          hreflang: LANG_MAP[lang] ?? lang,
          href:
            lang === "zh"
              ? `${SITE_ORIGIN}${cleanPath}`
              : `${SITE_ORIGIN}/${lang}${cleanPath}`,
        }));
        hreflangs.push({ hreflang: "x-default", href: `${SITE_ORIGIN}${cleanPath}` });

        return Response.json(
          { html_lang: htmlLang, hreflangs },
          { headers: { "Cache-Control": "public, max-age=300, s-maxage=3600" } },
        );
      },
    },
  },
});
