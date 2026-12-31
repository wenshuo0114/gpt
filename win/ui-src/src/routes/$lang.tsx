import { createFileRoute, Navigate, redirect } from "@tanstack/react-router";
import { useEffect } from "react";
import {
  fetchSeoMetadata,
  SUPPORTED_LANGS,
  type SupportedLang,
} from "../lib/seo-metadata.functions";
import { useI18n, type UILocale } from "../lib/i18n";

/**
 * Dynamic locale-prefixed landing route: /$lang (e.g. /en, /ja, /ko).
 *
 * SSR contract: the loader runs on the server, calls the SHUOGPT backend
 * SEO metadata endpoint, and returns a validated payload (with a safe
 * zh-CN/en + x-default fallback). The `head()` hook then emits title,
 * description and the full <link rel="alternate" hreflang> group during
 * SSR so crawlers never depend on client-side useEffect injection.
 *
 * After hydration, the tiny client component adopts the locale into the
 * I18nProvider and forwards the user to the shared workbench at `/`.
 */

export const Route = createFileRoute("/$lang")({
  beforeLoad: ({ params }) => {
    const lang = params.lang?.toLowerCase();
    if (!(SUPPORTED_LANGS as readonly string[]).includes(lang)) {
      throw redirect({ to: "/" });
    }
  },
  loader: async ({ params }) => {
    const lang = params.lang.toLowerCase() as SupportedLang;
    const seo = await fetchSeoMetadata({
      data: { lang, path: `/${lang}` },
    });
    return { seo, lang };
  },
  head: ({ loaderData }) => {
    if (!loaderData) {
      return { meta: [{ name: "robots", content: "noindex" }] };
    }
    const { seo, lang } = loaderData;
    const title = seo.title ?? `SHUOGPT · ${lang.toUpperCase()} Workbench`;
    const description =
      seo.description ??
      "Secure multilingual workbench with 100-language translation, real-time bridge and official-window integrations.";
    return {
      meta: [
        { title },
        { name: "description", content: description },
        { property: "og:title", content: title },
        { property: "og:description", content: description },
        { property: "og:locale", content: seo.html_lang },
      ],
      links: seo.hreflangs.map((h) => ({
        rel: "alternate",
        hrefLang: h.hreflang,
        href: h.href,
      })),
    };
  },
  component: LocalizedLanding,
});

function LocalizedLanding() {
  const { lang } = Route.useLoaderData();
  const { setLocale } = useI18n();

  useEffect(() => {
    setLocale(lang as UILocale);
  }, [lang, setLocale]);

  return (
    <>
      {/* SSR-visible fallback for crawlers before the redirect fires. */}
      <main
        id="main-content"
        tabIndex={-1}
        className="mx-auto flex min-h-[60vh] max-w-[720px] flex-col items-start justify-center gap-4 px-6 py-16 outline-none focus-visible:ring-2 focus-visible:ring-primary"
      >
        <p className="text-xs font-bold uppercase tracking-[0.24em] text-muted-foreground">
          SHUOGPT · {lang.toUpperCase()}
        </p>
        <h1 className="text-3xl font-black tracking-tight text-foreground">
          Loading your workbench…
        </h1>
        <p className="text-sm text-muted-foreground">
          Redirecting to the localized workbench. If you are not redirected, press the
          skip link and continue with keyboard navigation.
        </p>
      </main>
      <Navigate to="/" replace />
    </>
  );
}
