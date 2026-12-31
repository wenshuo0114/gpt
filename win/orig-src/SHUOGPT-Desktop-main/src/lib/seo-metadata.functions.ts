import { createServerFn } from "@tanstack/react-start";

/**
 * SSR-side loader for SHUOGPT SEO metadata.
 *
 * Calls the backend ({API}/api/seo/metadata) with a short timeout, and returns
 * a safe zh-CN/en + x-default fallback if the backend is unreachable or returns
 * an invalid shape. Never forwards API keys or user tokens — public read only.
 *
 * Hosts come from site-config / env — not hard-coded deploy targets.
 */

import { PUBLIC_HTTPS } from "./site-config";

export type SeoHreflang = { hreflang: string; href: string };
export type SeoMetadata = {
  html_lang: string;
  hreflangs: SeoHreflang[];
  title?: string;
  description?: string;
};

const BACKEND_ORIGIN = PUBLIC_HTTPS.api;
const SITE_ORIGIN = PUBLIC_HTTPS.www;

export const SUPPORTED_LANGS = ["zh", "en", "ja", "ko", "th", "vi"] as const;
export type SupportedLang = (typeof SUPPORTED_LANGS)[number];

const LANG_TO_HTML: Record<string, string> = {
  zh: "zh-CN",
  en: "en",
  ja: "ja",
  ko: "ko",
  th: "th",
  vi: "vi",
};

function safeFallback(lang: string, path: string): SeoMetadata {
  const html_lang = LANG_TO_HTML[lang] ?? "zh-CN";
  const clean = path === "/" ? "" : path.replace(/^\/(zh|en|ja|ko|th|vi)(?=\/|$)/, "");
  const suffix = clean === "" ? "" : clean;
  const hreflangs: SeoHreflang[] = [
    { hreflang: "zh-CN", href: `${SITE_ORIGIN}${suffix}` },
    { hreflang: "en", href: `${SITE_ORIGIN}/en${suffix}` },
    { hreflang: "x-default", href: `${SITE_ORIGIN}${suffix}` },
  ];
  return { html_lang, hreflangs };
}

export const fetchSeoMetadata = createServerFn({ method: "GET" })
  .inputValidator((data: { lang: string; path: string }) => ({
    lang: (data.lang || "zh").toLowerCase(),
    path: data.path && data.path.startsWith("/") ? data.path : `/${data.path || ""}`,
  }))
  .handler(async ({ data }): Promise<SeoMetadata> => {
    const { lang, path } = data;
    const url = `${BACKEND_ORIGIN}/api/seo/metadata?current_lang=${encodeURIComponent(
      lang,
    )}&current_path=${encodeURIComponent(path)}`;

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 2500);
    try {
      const res = await fetch(url, {
        signal: controller.signal,
        headers: { accept: "application/json" },
      });
      clearTimeout(timeout);
      if (!res.ok) return safeFallback(lang, path);
      const json = (await res.json()) as Partial<SeoMetadata>;
      if (
        typeof json?.html_lang !== "string" ||
        !Array.isArray(json.hreflangs) ||
        json.hreflangs.length === 0
      ) {
        return safeFallback(lang, path);
      }
      return {
        html_lang: json.html_lang,
        hreflangs: json.hreflangs.filter(
          (h): h is SeoHreflang =>
            !!h && typeof h.hreflang === "string" && typeof h.href === "string",
        ),
        title: typeof json.title === "string" ? json.title : undefined,
        description: typeof json.description === "string" ? json.description : undefined,
      };
    } catch {
      clearTimeout(timeout);
      return safeFallback(lang, path);
    }
  });

export function detectLangFromPath(pathname: string): SupportedLang {
  const seg = pathname.split("/").filter(Boolean)[0]?.toLowerCase() ?? "";
  return (SUPPORTED_LANGS as readonly string[]).includes(seg)
    ? (seg as SupportedLang)
    : "zh";
}
