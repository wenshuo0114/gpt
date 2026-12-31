import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { AppShell } from "@/components/app-shell";
import { useI18n, TRANSLATED_LOCALES, type UILocale } from "@/lib/i18n";
import { LANGUAGES } from "@/lib/languages";
import { useAppStore, DEFAULT_API_ENDPOINT } from "@/lib/app-store";
import { Check, Loader2, Search, ExternalLink, ChevronDown, Lock } from "lucide-react";
import { cn } from "@/lib/utils";
import { BillingNotifications } from "@/components/billing-notifications";
import { ShortcutsSettings } from "@/components/shortcuts-settings";
import { workbenchUrl } from "@/lib/site-config";
import { PageFrame } from "@/components/workbench-layout";
import {
  defaultCleanupWhitelist,
  loadCleanupWhitelist,
  saveCleanupWhitelist,
  type CleanupWhitelist,
} from "@/lib/cleanup-whitelist";
import { CUSTOMER_ENV_CONFIG_LOCK_DETAIL, CUSTOMER_ENV_CONFIG_UNLOCKED } from "@/lib/feature-gates";

export const Route = createFileRoute("/settings")({
    component: SettingsPage,
  head: () => ({
    meta: [
      { title: "Settings · SHUOGPT" },
      { name: "robots", content: "noindex,nofollow" },
      { name: "description", content: "Configure UI language, theme, global shortcuts and account preferences." },
      { property: "og:title", content: "Settings · SHUOGPT" },
      { property: "og:description", content: "Configure UI language, theme, global shortcuts and account preferences." },
      { property: "og:url", content: workbenchUrl("/settings") },
      { property: "og:type", content: "website" },
    ],
    links: [{ rel: "canonical", href: workbenchUrl("/settings") }],
  }),
});

function SettingsPage() {
  const { t, locale, auto, setLocale } = useI18n();
  const {
    theme,
    setTheme,
    fontSize,
    setFontSize,
    fontWeight,
    setFontWeight,
    launchAtStartup,
    setLaunchAtStartup,
  } = useAppStore();

  const [wl, setWl] = useState<CleanupWhitelist>(() => defaultCleanupWhitelist());
  const [wlPortsText, setWlPortsText] = useState("");
  const [wlProcText, setWlProcText] = useState("");

  useEffect(() => {
    const w = loadCleanupWhitelist();
    setWl(w);
    setWlPortsText(w.ports.join(", "));
    setWlProcText(w.processHints.join(", "));
  }, []);

  const saveWhitelist = () => {
    const ports = wlPortsText
      .split(/[,，\s]+/)
      .map((s) => Number(s.trim()))
      .filter((n) => n > 0 && n < 65536);
    const processHints = wlProcText
      .split(/[,，\s]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    const next = { ports, processHints };
    setWl(next);
    saveCleanupWhitelist(next);
  };

  return (
    <AppShell title={t("nav.settings")}>
      <PageFrame width="narrow">
        {/* Theme */}
        <Section title={t("settings.theme")}>
          <div className="grid gap-2 sm:grid-cols-3">
            {(["system", "light", "dark"] as const).map((v) => (
              <button
                key={v}
                onClick={() => setTheme(v)}
                className={cn(
                  "flex flex-col items-start gap-1 rounded-lg border p-4 text-left text-sm transition-colors",
                  theme === v
                    ? "border-primary bg-primary/5"
                    : "border-border bg-surface hover:border-border-strong",
                )}
              >
                <div className="text-[13px] font-bold">
                  {v === "system" ? t("settings.theme.system") : v === "light" ? t("settings.theme.light") : t("settings.theme.dark")}
                </div>
                <div className="text-[11.5px] text-muted-foreground">
                  {v === "system"
                    ? t("settings.theme.system_hint")
                    : v === "light"
                      ? t("settings.theme.light_hint")
                      : t("settings.theme.dark_hint")}
                </div>
              </button>
            ))}
          </div>
        </Section>

        {/* Language */}
        <Section title={t("settings.language")}>
          <CollapsibleLanguagePicker
            locale={locale}
            auto={auto}
            onPick={(code) => setLocale(code)}
            onAuto={() => setLocale("auto")}
            systemLabel={t("settings.language.system")}
          />
        </Section>

        {/* Font size — comfort default lg; whole UI scales via html rem */}
        <Section title={t("settings.font_size")}>
          <p className="mb-3 text-[0.9rem] leading-relaxed text-muted-foreground">
            {t("settings.font_size_body_pre")}
            <b className="text-foreground">{t("settings.font_size_body_code")}</b>
            {t("settings.font_size_body_post")}
          </p>
          <div className="inline-flex max-w-full flex-wrap overflow-hidden rounded-lg border border-border">
            {(
              [
                { id: "sm" as const, label: t("settings.font_size.sm"), hint: "15" },
                { id: "md" as const, label: t("settings.font_size.md"), hint: "16.5" },
                { id: "lg" as const, label: t("settings.font_size.lg"), hint: `17.5·${t("settings.recommended")}` },
                { id: "xl" as const, label: t("settings.font_size.xl"), hint: "19.5" },
              ]
            ).map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => setFontSize(s.id)}
                className={cn(
                  "min-w-[4.5rem] flex-1 px-3 py-2.5 text-left sm:min-w-[5.5rem]",
                  fontSize === s.id ? "bg-primary text-primary-foreground" : "bg-surface hover:bg-muted",
                )}
              >
                <div className="text-[0.85rem] font-bold">{s.label}</div>
                <div className={cn("text-[0.7rem]", fontSize === s.id ? "opacity-90" : "text-muted-foreground")}>
                  {s.hint}px
                </div>
              </button>
            ))}
          </div>
          <div className="mt-4 mb-2 text-[0.85rem] font-semibold text-foreground">
            {t("settings.font_weight")}
          </div>
          <p className="mb-2 text-[0.85rem] leading-relaxed text-muted-foreground">
            {t("settings.font_weight_body")}
          </p>
          <div className="inline-flex max-w-full flex-wrap overflow-hidden rounded-lg border border-border">
            {(
              [
                { id: "regular" as const, label: t("settings.font_weight.regular"), hint: "400" },
                { id: "medium" as const, label: t("settings.font_weight.medium"), hint: "500" },
                { id: "semibold" as const, label: t("settings.font_weight.semibold"), hint: "600" },
                { id: "bold" as const, label: t("settings.font_weight.bold"), hint: "700" },
              ]
            ).map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => setFontWeight(s.id)}
                className={cn(
                  "min-w-[4.5rem] flex-1 px-3 py-2.5 text-left sm:min-w-[5.5rem]",
                  fontWeight === s.id ? "bg-primary text-primary-foreground" : "bg-surface hover:bg-muted",
                )}
              >
                <div
                  className="text-[0.85rem]"
                  style={{
                    fontWeight:
                      s.id === "regular"
                        ? 400
                        : s.id === "medium"
                          ? 500
                          : s.id === "semibold"
                            ? 600
                            : 700,
                  }}
                >
                  {s.label}
                </div>
                <div className={cn("text-[0.7rem]", fontWeight === s.id ? "opacity-90" : "text-muted-foreground")}>
                  {s.hint}
                </div>
              </button>
            ))}
          </div>
          <div className="mt-3 space-y-2 rounded-lg border border-border bg-surface-2/50 px-3 py-2.5">
            <p className="text-[1rem] leading-relaxed">
              {t("settings.preview_body")}
            </p>
            <p className="font-mono text-[0.9rem] leading-relaxed text-muted-foreground">
              {t("settings.preview_mono")}
            </p>
          </div>
        </Section>

        {/* API endpoint (read-only) */}
        <Section title={t("settings.api_endpoint")}>
          <div className="rounded-lg border border-border bg-surface px-3.5 py-2 font-mono text-[12.5px] text-foreground">
            {DEFAULT_API_ENDPOINT}
          </div>
          <p className="mt-2 text-[12px] text-muted-foreground">
            {t("settings.api_endpoint_locked_note")}
          </p>
        </Section>

        {/* 客户自备代理：填写台已拆，正式律师条款前锁定 */}
        <Section title={t("settings.proxy_section")}>
          <div className="flex flex-col items-start gap-3 rounded-lg border border-border bg-muted/40 p-4">
            <div className="flex items-center gap-2 text-[13.5px] font-bold">
              <Lock className="h-4 w-4 text-muted-foreground" />
              {t("settings.proxy_locked_title")}
            </div>
            <p className="text-[12.5px] leading-relaxed text-muted-foreground">
              {CUSTOMER_ENV_CONFIG_UNLOCKED
                ? t("settings.proxy_unlocked_hint")
                : CUSTOMER_ENV_CONFIG_LOCK_DETAIL}
            </p>
            <ul className="list-disc space-y-1 pl-5 text-[12px] text-muted-foreground">
              <li>不出售代理线路；网页不收代理账号密码。</li>
              <li>填写台已拆除；开闸后再接合规自备配置。</li>
            </ul>
            <Link to="/terms" className="text-[12.5px] font-semibold text-primary hover:underline">
              {t("settings.proxy_locked_terms_link")}
            </Link>
          </div>
        </Section>

        <Section title={t("settings.local_whitelist_title")}>
          <p className="mb-2 text-[12.5px] text-muted-foreground">
            {t("settings.local_whitelist_desc_pre")} <b className="text-foreground">{t("settings.local_whitelist_desc_never")}</b>
            {t("settings.local_whitelist_desc_post")}
          </p>
          <label className="mb-1 block text-[11px] font-semibold text-muted-foreground">{t("settings.whitelist_ports_label")}</label>
          <input
            value={wlPortsText}
            onChange={(e) => setWlPortsText(e.target.value)}
            className="mb-2 w-full rounded-lg border border-border bg-surface px-3 py-2 font-mono text-[12.5px]"
          />
          <label className="mb-1 block text-[11px] font-semibold text-muted-foreground">{t("settings.whitelist_process_label")}</label>
          <input
            value={wlProcText}
            onChange={(e) => setWlProcText(e.target.value)}
            className="mb-2 w-full rounded-lg border border-border bg-surface px-3 py-2 font-mono text-[12.5px]"
          />
          <button
            type="button"
            onClick={saveWhitelist}
            className="rounded-lg border border-border bg-surface px-3 py-2 text-[12.5px] font-bold hover:border-primary/50"
          >
            {t("settings.save_whitelist_btn")}
          </button>
        </Section>

        {/* Startup */}
        <Section title={t("settings.startup")}>
          <label className="flex cursor-pointer items-center gap-3 rounded-lg border border-border bg-surface p-3.5">
            <input
              type="checkbox"
              checked={launchAtStartup}
              onChange={(e) => setLaunchAtStartup(e.target.checked)}
              className="h-4 w-4 accent-primary"
            />
            <div>
              <div className="text-[13.5px] font-semibold">{t("settings.startup_title")}</div>
              <div className="text-[12px] text-muted-foreground">{t("settings.startup_desc")}</div>
            </div>
          </label>
        </Section>

        {/* Billing notifications */}
        <BillingNotifications />

        {/* Global keyboard shortcuts */}
        <ShortcutsSettings />
      </PageFrame>
    </AppShell>
  );
}

function Section({ title, children }: { title: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="panel p-5">
      <div className="text-eyebrow mb-3">{title}</div>
      {children}
    </div>
  );
}

function CollapsibleLanguagePicker({
  locale,
  auto,
  onPick,
  onAuto,
  systemLabel,
}: {
  locale: UILocale;
  auto: boolean;
  onPick: (code: UILocale) => void;
  onAuto: () => void;
  systemLabel: string;
}) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return LANGUAGES;
    return LANGUAGES.filter(
      (l) =>
        l.code.toLowerCase().includes(q) ||
        l.name.toLowerCase().includes(q) ||
        l.native.toLowerCase().includes(q),
    );
  }, [query]);

  const currentLang = LANGUAGES.find((l) => l.code === locale);

  return (
    <div className="space-y-3">
      {/* Mode chips: system vs manual */}
      <div className="flex flex-wrap items-center gap-2">
        <button
          onClick={onAuto}
          className={cn(
            "rounded-full border px-3.5 py-1.5 text-[12.5px] font-medium transition-colors",
            auto
              ? "border-primary bg-primary/10 text-primary"
              : "border-border bg-surface hover:border-border-strong",
          )}
        >
          {systemLabel}
        </button>
        <button
          onClick={() => setOpen((v) => !v)}
          className={cn(
            "inline-flex items-center gap-2 rounded-full border px-3.5 py-1.5 text-[12.5px] font-medium transition-colors",
            !auto
              ? "border-primary bg-primary/10 text-primary"
              : "border-border bg-surface hover:border-border-strong",
          )}
        >
          <span>{t("settings.lang_manual_select")}</span>
          {!auto && currentLang && (
            <span className="inline-flex items-center gap-1.5">
              <span className="font-mono text-[10.5px] uppercase opacity-70">{currentLang.code}</span>
              <span className="font-semibold">{currentLang.native}</span>
            </span>
          )}
          <ChevronDown className={cn("h-3.5 w-3.5 transition-transform", open && "rotate-180")} />
        </button>
        <span className="ml-auto text-[11px] text-muted-foreground">
          {LANGUAGES.length} languages · {TRANSLATED_LOCALES.size} with native UI
        </span>
      </div>

      {/* Collapsible panel: search + scrollable list */}
      {open && (
        <div className="space-y-2 rounded-lg border border-border bg-surface/40 p-2">
          <div className="flex items-center gap-2 rounded-md border border-border bg-surface px-3 py-2">
            <Search className="h-3.5 w-3.5 text-muted-foreground" />
            <input
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t("settings.lang_search_ph")}
              className="w-full bg-transparent text-[13px] outline-none placeholder:text-muted-foreground/60"
            />
          </div>
          <div className="max-h-[300px] overflow-y-auto rounded-md border border-border bg-surface/40">
            {filtered.length === 0 ? (
              <div className="px-4 py-8 text-center text-[12.5px] text-muted-foreground">No matches</div>
            ) : (
              <div className="grid grid-cols-1 gap-px bg-border sm:grid-cols-2">
                {filtered.map((l) => {
                  const selected = !auto && l.code === locale;
                  const translated = TRANSLATED_LOCALES.has(l.code);
                  return (
                    <button
                      key={l.code}
                      onClick={() => {
                        onPick(l.code as UILocale);
                      }}
                      className={cn(
                        "flex items-center justify-between gap-2 px-3 py-2 text-left text-[13px] transition-colors",
                        selected ? "bg-primary/10 text-primary" : "bg-surface hover:bg-muted",
                      )}
                    >
                      <span className="min-w-0 flex-1 truncate">
                        <span className="font-mono text-[10.5px] uppercase text-muted-foreground">{l.code}</span>
                        <span className="ml-2 font-medium">{l.native}</span>
                        {l.native !== l.name && (
                          <span className="ml-1.5 text-[11.5px] text-muted-foreground">· {l.name}</span>
                        )}
                      </span>
                      {translated ? (
                        <span className="rounded-full bg-primary/15 px-1.5 py-0.5 text-[9.5px] font-bold uppercase tracking-wider text-primary">
                          Native
                        </span>
                      ) : selected ? (
                        <Check className="h-3.5 w-3.5" />
                      ) : (
                        <span className="text-[9.5px] uppercase tracking-wider text-muted-foreground">EN</span>
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
