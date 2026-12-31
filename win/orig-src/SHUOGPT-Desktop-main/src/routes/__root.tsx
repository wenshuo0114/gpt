import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  Outlet,
  Link,
  createRootRouteWithContext,
  useRouter,
  useRouterState,
  HeadContent,
  Scripts,
} from "@tanstack/react-router";
import { useEffect, type ReactNode } from "react";

import appCss from "../styles.css?url";
import { I18nProvider, useI18n } from "../lib/i18n";
import { AppStoreProvider } from "../lib/app-store";
import { ToastProvider } from "../components/toast";
import { SupportProvider } from "../components/support-drawer";
import { EndpointMigrationNotice } from "../components/endpoint-migration-notice";
import { ShortcutsProvider, useShortcutEvent } from "../lib/shortcuts";
import { useSupport } from "../components/support-drawer";
import { SalesBot } from "../components/sales-bot";
import { OnboardingTour } from "../components/onboarding-tour";
// FallbackNotice 已下架（底部拥挤）；调试文案回退可临时再挂
import { useSeoLangSync } from "../lib/seo-lang-sync";
import { fetchSeoMetadata, detectLangFromPath } from "../lib/seo-metadata.functions";
import { installFetchRewriter } from "../lib/fetch-rewriter";
import { TotpSecurityGate } from "../components/totp-security-gate";
import { isAdminConsoleHost } from "../lib/admin-host";
import { ensureClientLogPruneScheduler } from "../lib/client-event-log";
import { WORKBENCH_HOST, workbenchUrl } from "../lib/site-config";
import { ContactBetaRouteGuard } from "../components/contact-beta-route-guard";
import { isContactBetaSurfaceOnly } from "../lib/contact-beta-surface";

// Install once at module evaluation on the client. No-op during SSR (fetch is
// left untouched on the server). Idempotent via __SHUO_FETCH_REWRITTEN__.
if (typeof window !== "undefined") {
  installFetchRewriter();
}

function NotFoundComponent() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-7xl font-black text-foreground">404</h1>
        <h2 className="mt-4 text-xl font-semibold text-foreground">Page not found</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          The page you're looking for doesn't exist or has been moved.
        </p>
        <div className="mt-6">
          <Link
            to="/"
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:brightness-110"
          >
            Return to workbench
          </Link>
        </div>
      </div>
    </div>
  );
}

function ErrorComponent({ error, reset }: { error: Error; reset: () => void }) {
  console.error(error);
  const router = useRouter();

  const message = error?.message || String(error ?? "Unknown error");

  return (
    <I18nProvider>
      <ErrorScreen message={message} onRetry={() => {
        router.invalidate();
        reset();
      }} />
    </I18nProvider>
  );
}

function ErrorScreen({ message, onRetry }: { message: string; onRetry: () => void }) {
  const { t } = useI18n();
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-xl font-semibold tracking-tight text-foreground">
          {t("err.page")}
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">
          {t("err.hint")}
        </p>
        <pre className="mt-3 max-h-40 overflow-auto rounded-md border border-border bg-surface p-3 text-left font-mono text-[11px] text-destructive whitespace-pre-wrap">
          {message}
        </pre>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <button
            type="button"
            onClick={onRetry}
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:brightness-110"
          >
            {t("err.retry")}
          </button>
          <a
            href="/"
            className="inline-flex items-center justify-center rounded-md border border-input bg-background px-4 py-2 text-sm font-medium text-foreground transition-colors hover:bg-accent"
          >
            {t("err.workbench")}
          </a>
        </div>
      </div>
    </div>
  );
}

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  // SSR loader: derive lang from URL and fetch backend SEO metadata with a safe fallback.
  loader: async ({ location }) => {
    const path = location.pathname || "/";
    const lang = detectLangFromPath(path);
    const seo = await fetchSeoMetadata({ data: { lang, path } });
    return { seo, lang };
  },
  head: ({ loaderData }) => {
    const seo = loaderData?.seo;
    const defaultTitle = "SHUO GPT · Secure Multilingual Suite";
    const defaultDesc =
      `SHUO GPT (${WORKBENCH_HOST}) — secure multilingual suite: 100-language translation, real-time bridge and official-window integrations with a local-encrypted vault.`;
    const title = seo?.title ?? defaultTitle;
    const description = seo?.description ?? defaultDesc;
    const hreflangs = seo?.hreflangs ?? [
      { hreflang: "zh-CN", href: workbenchUrl("/") },
      { hreflang: "en", href: workbenchUrl("/en") },
      { hreflang: "x-default", href: workbenchUrl("/") },
    ];
    return {
      meta: [
        { charSet: "utf-8" },
        { name: "viewport", content: "width=device-width, initial-scale=1" },
        { title },
        { name: "description", content: description },
        { name: "author", content: "SHUOGPT" },
        { name: "theme-color", content: "#2563eb" },
        { name: "msapplication-TileColor", content: "#2563eb" },
        { property: "og:site_name", content: "SHUOGPT" },
        { property: "og:type", content: "website" },
        { property: "og:title", content: title },
        { property: "og:description", content: description },
        { name: "twitter:card", content: "summary_large_image" },
        { name: "twitter:title", content: title },
        { name: "twitter:description", content: description },
      ],
      links: [
        { rel: "stylesheet", href: appCss },
        { rel: "icon", type: "image/x-icon", href: "/favicon.ico" },
        { rel: "icon", type: "image/png", sizes: "32x32", href: "/favicon-32.png" },
        { rel: "icon", type: "image/png", sizes: "16x16", href: "/favicon-16.png" },
        { rel: "icon", type: "image/png", sizes: "192x192", href: "/favicon-192.png" },
        { rel: "icon", type: "image/png", sizes: "512x512", href: "/favicon-512.png" },
        { rel: "apple-touch-icon", sizes: "180x180", href: "/apple-touch-icon.png" },
        { rel: "apple-touch-icon", sizes: "152x152", href: "/apple-touch-icon-152.png" },
        { rel: "apple-touch-icon", sizes: "167x167", href: "/apple-touch-icon-167.png" },
        { rel: "manifest", href: "/site.webmanifest" },
        /*
         * Fonts — anti-flash / low CLS:
         *  1) UI = system CJK first (instant metrics).
         *  2) Mono webfonts only: JetBrains → Fira (bunny), display=optional.
         *  3) Preload latin 400 woff2 so critical mono is discovered early.
         *  4) CSS @font-face *Fallback faces (size-adjust / ascent-override)
         *     match local Consolas/Menlo metrics until webfont is ready.
         */
        { rel: "preconnect", href: "https://fonts.bunny.net", crossOrigin: "anonymous" },
        {
          rel: "preload",
          href: "https://fonts.bunny.net/jetbrains-mono/files/jetbrains-mono-latin-400-normal.woff2",
          as: "font",
          type: "font/woff2",
          crossOrigin: "anonymous",
        },
        {
          rel: "preload",
          href: "https://fonts.bunny.net/fira-code/files/fira-code-latin-400-normal.woff2",
          as: "font",
          type: "font/woff2",
          crossOrigin: "anonymous",
        },
        {
          rel: "stylesheet",
          href:
            "https://fonts.bunny.net/css?family=fira-code:400,500,600,700|jetbrains-mono:400,500,600,700&display=optional",
        },

        ...hreflangs.map((h) => ({
          rel: "alternate",
          hrefLang: h.hreflang,
          href: h.href,
        })),
      ],

    };
  },
  shellComponent: RootShell,
  component: RootComponent,
  notFoundComponent: NotFoundComponent,
  errorComponent: ErrorComponent,
});

function RootShell({ children }: { children: ReactNode }) {
  // Read the loader's resolved html_lang so <html lang> is correct at SSR time.
  const data = Route.useLoaderData();
  const htmlLang = data?.seo?.html_lang ?? (data?.lang === "zh" ? "zh-CN" : data?.lang) ?? "zh-CN";
  return (
    <html lang={htmlLang}>
      <head>
        {/* Apply saved font size before paint to avoid flash of wrong size */}
        <script
          dangerouslySetInnerHTML={{
            __html: `(function(){try{var r=document.documentElement;var k=localStorage.getItem("mgpt.fontsize");var m={sm:"15px",md:"16.5px",lg:"17.5px",xl:"19.5px"};r.style.fontSize=(k&&m[k])||m.lg;var w=localStorage.getItem("mgpt.fontweight");var W={regular:"400",medium:"500",semibold:"600",bold:"700"};var H={regular:"600",medium:"650",semibold:"700",bold:"800"};var ww=(w&&W[w])||"400";r.style.setProperty("--app-font-weight",ww);r.style.setProperty("--app-font-weight-heading",(w&&H[w])||"600");if(w)r.dataset.fontWeight=w;}catch(e){document.documentElement.style.fontSize="17.5px";}})();`,
          }}
        />
        <HeadContent />
      </head>
      <body>
        {children}
        <Scripts />
      </body>
    </html>
  );
}


function AdminHostRedirect() {
  useEffect(() => {
    if (typeof window === "undefined") return;
    if (!isAdminConsoleHost()) return;
    const path = window.location.pathname || "/";
    // Studio host: land on admin console, not workbench home.
    if (path === "/" || path === "") {
      window.location.replace("/admin/login");
    }
  }, []);
  return null;
}

function AdminChromeSuppress() {
  // Hide noisy workbench chrome (sales bot, i18n fallback pill) on admin paths.
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const hide =
    isAdminConsoleHost() ||
    pathname.startsWith("/admin") ||
    pathname.startsWith("/auth");
  const hideWorkbenchChrome = hide || isContactBetaSurfaceOnly();
  useEffect(() => {
    ensureClientLogPruneScheduler();
  }, []);
  if (hideWorkbenchChrome) return null;
  return (
    <>
      <SalesBot />
      <OnboardingTour />
      {/* FallbackNotice：用户要求去掉底部 EN 回退条，勿再挂 */}
    </>
  );
}

function RootComponent() {
  const { queryClient } = Route.useRouteContext();

  return (
    <QueryClientProvider client={queryClient}>
      <I18nProvider>
        <AppStoreProvider>
          <ToastProvider>
            <SupportProvider>
              <ShortcutsProvider>
                {/* Accessibility: skip link — visible only when keyboard-focused. */}
                <SkipToContentLink />
                <RouteAnnouncer />
                <ShortcutBridge />
                <ContactBetaRouteGuard />
                <AdminHostRedirect />
                <EndpointMigrationNotice />
                <Outlet />
                <TotpSecurityGate />
                <AdminChromeSuppress />
              </ShortcutsProvider>
            </SupportProvider>
          </ToastProvider>
        </AppStoreProvider>
      </I18nProvider>
    </QueryClientProvider>
  );
}

function ShortcutBridge() {
  const { open } = useSupport();
  useShortcutEvent("ui.support", () => open("support"));
  useSeoLangSync();
  useUnauthorizedRedirect();
  return null;
}

/**
 * Global session-dead handler. Only fires when api-client clears the token
 * after a real identity 401 on `/users/me` (not on admin list / link noise).
 */
function useUnauthorizedRedirect() {
  const router = useRouter();
  useEffect(() => {
    if (typeof window === "undefined") return;
    let lastAt = 0;
    const handler = () => {
      const now = Date.now();
      // Debounce burst 401 storms
      if (now - lastAt < 1500) return;
      lastAt = now;
      const path = window.location.pathname + window.location.search;
      if (path.startsWith("/auth") || path.startsWith("/admin/login")) return;
      // Admin console → dedicated login, not workbench /auth
      if (path.startsWith("/admin") || isAdminConsoleHost()) {
        router.navigate({ to: "/admin/login" });
        return;
      }
      router.navigate({ to: "/auth", search: { redirect: path } });
    };
    window.addEventListener("shuogpt:unauthorized", handler);
    return () => window.removeEventListener("shuogpt:unauthorized", handler);
  }, [router]);
}

/**
 * SPA route-transition announcer.
 *
 * Speaks the SSR loader's resolved `seoData.html_lang` (and the current path)
 * whenever the route or language changes, so screen-reader users get parity
 * with sighted users during client-side navigation.
 */
function SkipToContentLink() {
  const { t } = useI18n();
  return (
    <a
      href="#main-content"
      className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded-md focus:bg-foreground focus:p-4 focus:text-sm focus:font-semibold focus:text-background focus:shadow-lg focus:outline-none focus:ring-2 focus:ring-primary focus:ring-offset-2 focus:ring-offset-background"
    >
      {t("a11y.skip_to_content")}
    </a>
  );
}

function RouteAnnouncer() {
  const { t } = useI18n();
  const data = Route.useLoaderData();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const htmlLang =
    data?.seo?.html_lang ?? (data?.lang === "zh" ? "zh-CN" : data?.lang) ?? "zh-CN";
  const message = `${t("a11y.lang_switched")} ${htmlLang} · ${pathname}`;
  return (
    <div
      aria-live="assertive"
      aria-atomic="true"
      role="status"
      className="sr-only"
      data-testid="route-announcer"
    >
      {message}
    </div>
  );
}
