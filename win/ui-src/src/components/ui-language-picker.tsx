import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, Search, Check, Globe2 } from "lucide-react";
import { LANGUAGES } from "@/lib/languages";
import { FULL_LOCALES, PARTIAL_LOCALES, STANDARD_LOCALES, normalizeLocale, useI18n } from "@/lib/i18n";
import { cn } from "@/lib/utils";

interface Props {
  value: string;
  onChange: (code: string) => void;
  className?: string;
}

const STANDARD_SET = new Set<string>(STANDARD_LOCALES as readonly string[]);
/** 15 个主要国家语言精准置顶推荐 */
const PINNED = [
  "zh",
  "zh-Hant",
  "en",
  "ja",
  "ko",
  "es",
  "fr",
  "de",
  "it",
  "pt",
  "ru",
  "ar",
  "hi",
  "th",
  "vi",
] as const;
const PINNED_SET = new Set<string>(PINNED);

/**
 * Compact header picker: shows 100 supported UI languages with search.
 * - TOP 15 core countries pinned at top with exact native/zh labels
 * - FULL (en/zh/zh-Hant): complete UI dictionary
 * - STANDARD (~25 packs): core workbench UI (~140 keys), rest EN fallback
 * - others: English UI, preference still remembered
 */
export function UILanguagePicker({ value, onChange, className }: Props) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [open]);

  const resolved = normalizeLocale(value);

  const current = useMemo(() => {
    const exact = LANGUAGES.find((l) => l.code === value);
    if (exact) return exact;
    const byNorm = LANGUAGES.find((l) => l.code === resolved);
    if (byNorm) return byNorm;
    return LANGUAGES.find((l) => l.code === "zh") ?? LANGUAGES[0];
  }, [value, resolved]);

  /** Narrow header: short chip (中 / EN); sm+ keeps native name. */
  const shortLabel = useMemo(() => {
    const n = normalizeLocale(current.code);
    if (n === "zh" || n === "zh-Hant") return "中";
    if (n === "en") return "EN";
    if (n === "ja") return "日";
    if (n === "ko") return "한";
    return current.code.split("-")[0].toUpperCase().slice(0, 3);
  }, [current]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = !q
      ? LANGUAGES
      : LANGUAGES.filter(
          (l) =>
            l.code.toLowerCase().includes(q) ||
            l.name.toLowerCase().includes(q) ||
            l.native.toLowerCase().includes(q),
        );
    const rank = (code: string) => {
      const pin = PINNED.indexOf(code as (typeof PINNED)[number]);
      if (pin >= 0) return pin;
      const n = normalizeLocale(code);
      if (FULL_LOCALES.has(n)) return 10;
      if (STANDARD_SET.has(n) || PARTIAL_LOCALES.has(n)) return 20;
      return 30;
    };
    return [...list].sort((a, b) => rank(a.code) - rank(b.code) || a.native.localeCompare(b.native, "zh"));
  }, [query]);

  return (
    <div ref={ref} className={cn("relative", className)}>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        title={t("shell.ui_language")}
        className="flex items-center gap-1.5 rounded-md border border-border bg-surface px-2.5 py-1.5 text-[12px] font-medium hover:border-border-strong focus:border-primary focus:outline-none"
      >
        <Globe2 className="h-3.5 w-3.5 shrink-0 text-primary" />
        <span className="sm:hidden text-[12px] font-semibold tabular-nums">{shortLabel}</span>
        <span className="hidden max-w-[90px] truncate sm:inline">{current.native}</span>
        <ChevronDown className={cn("h-3.5 w-3.5 shrink-0 text-muted-foreground transition-transform", open && "rotate-180")} />
      </button>

      {open && (
        <div className="absolute right-0 z-50 mt-1.5 w-[260px] overflow-hidden rounded-lg border border-border-strong bg-popover shadow-panel">
          <div className="flex items-center gap-2 border-b border-border px-3 py-2">
            <Search className="h-3.5 w-3.5 text-muted-foreground" />
            <input
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t("shell.search_languages")}
              className="w-full bg-transparent text-[13px] outline-none placeholder:text-muted-foreground/60"
            />
          </div>
          <div className="max-h-[320px] overflow-y-auto py-1">
            {filtered.length === 0 && (
              <div className="px-4 py-6 text-center text-[12.5px] text-muted-foreground">{t("shell.no_matches")}</div>
            )}
            {filtered.map((l) => {
              const n = normalizeLocale(l.code);
              const selected = value === l.code || normalizeLocale(value) === normalizeLocale(l.code);
              const full = FULL_LOCALES.has(n);
              const standard = !full && (STANDARD_SET.has(n) || PARTIAL_LOCALES.has(n));
              return (
                <button
                  key={l.code}
                  type="button"
                  onClick={() => {
                    onChange(normalizeLocale(l.code));
                    setOpen(false);
                    setQuery("");
                  }}
                  className={cn(
                    "flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-[13px] transition-colors",
                    selected ? "bg-primary/10 text-primary" : "hover:bg-muted",
                  )}
                >
                  <span className="min-w-0 flex-1 truncate">
                    <span className="font-mono text-[10.5px] uppercase text-muted-foreground">{l.code}</span>
                    <span className="ml-2 font-medium">{l.native}</span>
                    {l.native !== l.name && (
                      <span className="ml-1.5 text-[11.5px] text-muted-foreground">· {l.name}</span>
                    )}
                  </span>
                  {full ? (
                    <span className="rounded-full bg-primary/15 px-1.5 py-0.5 text-[9.5px] font-bold uppercase tracking-wider text-primary">
                      {t("shell.lang_full")}
                    </span>
                  ) : standard ? (
                    <span className="rounded-full bg-secondary/20 px-1.5 py-0.5 text-[9.5px] font-bold uppercase tracking-wider text-secondary-foreground">
                      {t("shell.lang_standard")}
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
          <div className="border-t border-border bg-surface/60 px-3 py-2 text-[11px] text-muted-foreground">
            {t("shell.ui_langs_supported")}
          </div>
        </div>
      )}
    </div>
  );
}
