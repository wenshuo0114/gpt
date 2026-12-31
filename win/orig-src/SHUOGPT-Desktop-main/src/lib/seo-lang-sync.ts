import { useEffect } from "react";
import { useRouterState } from "@tanstack/react-router";
import { useI18n } from "./i18n";

/**
 * Client-side sync for the SHUOGPT SEO metadata contract.
 * On every route change (or UI locale change), fetch /api/seo/metadata
 * and update <html lang> plus <link rel="alternate" hreflang=...> tags.
 *
 * Falls back silently if the endpoint is unreachable — the static
 * hreflang tags emitted from __root.tsx remain valid defaults.
 */

type SeoMetadata = {
  html_lang: string;
  hreflangs: { hreflang: string; href: string }[];
};

const MANAGED_ATTR = "data-shuo-seo";

function applyMetadata(meta: SeoMetadata) {
  if (typeof document === "undefined") return;
  if (meta.html_lang) {
    document.documentElement.setAttribute("lang", meta.html_lang);
  }
  // Remove previously injected alternates.
  document.head
    .querySelectorAll(`link[${MANAGED_ATTR}]`)
    .forEach((node) => node.parentElement?.removeChild(node));
  for (const alt of meta.hreflangs ?? []) {
    const link = document.createElement("link");
    link.setAttribute("rel", "alternate");
    link.setAttribute("hreflang", alt.hreflang);
    link.setAttribute("href", alt.href);
    link.setAttribute(MANAGED_ATTR, "true");
    document.head.appendChild(link);
  }
}

export function useSeoLangSync() {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const { locale } = useI18n();

  useEffect(() => {
    const controller = new AbortController();
    const params = new URLSearchParams({
      current_lang: locale === "auto" ? "zh" : locale,
      current_path: pathname || "/",
    });
    fetch(`/api/seo/metadata?${params.toString()}`, { signal: controller.signal })
      .then((r) => (r.ok ? (r.json() as Promise<SeoMetadata>) : null))
      .then((data) => data && applyMetadata(data))
      .catch(() => {
        /* offline / SSR — keep static defaults */
      });
    return () => controller.abort();
  }, [pathname, locale]);
}
