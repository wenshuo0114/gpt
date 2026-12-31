import { useState } from "react";
import { AlertTriangle, X, Eye, EyeOff, Copy } from "lucide-react";
import { useI18n, TRANSLATED_LOCALES } from "@/lib/i18n";

function tf(template: string, vars: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (_, k: string) =>
    vars[k] !== undefined && vars[k] !== null ? String(vars[k]) : `{${k}}`,
  );
}

/**
 * Floating status pill when active UI locale falls back to English for keys.
 */
export function FallbackNotice() {
  const { locale, missingKeys, showFallbackHints, setShowFallbackHints, t } = useI18n();
  const [open, setOpen] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const [copied, setCopied] = useState(false);

  if (locale === "en") return null;
  if (missingKeys.length === 0) return null;
  if (dismissed) return null;

  const partial = !TRANSLATED_LOCALES.has(locale);
  const count = missingKeys.length;

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(missingKeys.join("\n"));
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      /* ignore */
    }
  };

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="fixed bottom-[4.75rem] right-3 z-[55] flex max-w-[min(220px,calc(100vw-5.5rem))] items-center gap-1.5 truncate rounded-full border border-primary/30 bg-background/95 px-2.5 py-1 text-[11px] font-medium text-foreground shadow-lg backdrop-blur transition hover:border-primary hover:bg-primary/10 lg:bottom-4 lg:right-4 lg:max-w-none lg:gap-2 lg:px-3 lg:py-1.5 lg:text-xs"
        title={tf(t("fallback.pill_title"), { n: count })}
      >
        <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-primary" />
        <span className="font-mono uppercase text-primary">EN</span>
        <span className="truncate text-muted-foreground">
          {tf(t("fallback.pill_short"), {
            partial: partial ? (locale === "zh" ? "部分 · " : "Partial · ") : "",
            n: count,
          })}
        </span>
      </button>
    );
  }

  return (
    <div className="fixed bottom-[4.75rem] right-3 z-[55] w-[min(300px,calc(100vw-1.5rem))] rounded-xl border border-border/70 bg-background/95 p-3 shadow-2xl backdrop-blur lg:bottom-4 lg:right-4">
      <div className="mb-2 flex items-center justify-between">
        <div className="flex items-center gap-1.5">
          <AlertTriangle className="h-4 w-4 text-primary" />
          <span className="text-sm font-semibold text-foreground">{t("fallback.title")}</span>
        </div>
        <button
          type="button"
          onClick={() => setOpen(false)}
          className="rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
          aria-label={t("fallback.collapse")}
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      <p className="mb-3 text-xs leading-relaxed text-muted-foreground">
        {tf(t("fallback.body"), { locale, n: count })}
      </p>

      <div className="mb-2 flex items-center justify-between rounded-md border border-border/60 bg-background/60 px-2.5 py-1.5">
        <span className="text-xs text-foreground">{t("fallback.highlight")}</span>
        <button
          type="button"
          onClick={() => setShowFallbackHints(!showFallbackHints)}
          className={
            "inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] font-medium transition " +
            (showFallbackHints
              ? "bg-primary text-primary-foreground"
              : "bg-muted text-muted-foreground hover:text-foreground")
          }
        >
          {showFallbackHints ? <Eye className="h-3 w-3" /> : <EyeOff className="h-3 w-3" />}
          {showFallbackHints ? t("fallback.on") : t("fallback.off")}
        </button>
      </div>

      <div className="mb-2 max-h-[140px] overflow-auto rounded-md border border-border/60 bg-muted/30 p-2 font-mono text-[10px] leading-snug text-muted-foreground">
        {missingKeys.slice(0, 60).map((k) => (
          <div key={k} className="truncate">
            {k}
          </div>
        ))}
        {missingKeys.length > 60 && (
          <div className="pt-1 italic">{tf(t("fallback.more"), { n: missingKeys.length - 60 })}</div>
        )}
      </div>

      <div className="flex items-center gap-1.5">
        <button
          type="button"
          onClick={copy}
          className="flex flex-1 items-center justify-center gap-1.5 rounded-md border border-border/60 bg-background px-2 py-1.5 text-xs font-medium text-foreground transition hover:bg-primary hover:text-primary-foreground"
        >
          <Copy className="h-3.5 w-3.5" />
          {copied ? t("fallback.copied") : t("fallback.copy_keys")}
        </button>
        <button
          type="button"
          onClick={() => setDismissed(true)}
          className="rounded-md border border-border/60 bg-background px-2 py-1.5 text-xs font-medium text-muted-foreground transition hover:bg-muted hover:text-foreground"
          title={t("fallback.dismiss_hint")}
        >
          {t("fallback.dismiss")}
        </button>
      </div>
    </div>
  );
}
