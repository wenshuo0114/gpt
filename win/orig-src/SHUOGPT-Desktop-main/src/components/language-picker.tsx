import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, Search, Lock } from "lucide-react";
import { AUTO_DETECT, LANGUAGES, visibleLanguages, type Language, type Tier } from "@/lib/languages";
import { useI18n } from "@/lib/i18n";
import { cn } from "@/lib/utils";

interface Props {
  value: string;
  onChange: (code: string) => void;
  allowAuto?: boolean;
  tier: Tier;
  className?: string;
}

export function LanguagePicker({ value, onChange, allowAuto, tier, className }: Props) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const ref = useRef<HTMLDivElement>(null);
  const visible = useMemo(() => visibleLanguages(tier), [tier]);
  const allList = allowAuto ? [AUTO_DETECT, ...LANGUAGES] : LANGUAGES;

  useEffect(() => {
    if (!open) return;
    const onClick = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onClick);
    return () => document.removeEventListener("mousedown", onClick);
  }, [open]);

  const current: Language =
    value === "auto"
      ? AUTO_DETECT
      : LANGUAGES.find((l) => l.code === value) ?? LANGUAGES[0];

  const filtered = allList.filter((l) => {
    if (!query) return true;
    const q = query.toLowerCase();
    return (
      l.code.toLowerCase().includes(q) ||
      l.name.toLowerCase().includes(q) ||
      l.native.toLowerCase().includes(q)
    );
  });

  const isLocked = (l: Language) =>
    tier === "free" && l.code !== "auto" && !visible.find((v) => v.code === l.code);

  return (
    <div ref={ref} className={cn("relative", className)}>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="flex w-full items-center justify-between gap-2 rounded-lg border border-border bg-surface px-3 py-2 text-left text-[13.5px] font-medium hover:border-border-strong focus:border-primary focus:outline-none"
      >
        <span className="min-w-0 truncate">
          <span className="font-mono text-[11px] uppercase text-muted-foreground">
            {current.code}
          </span>
          <span className="ml-2 truncate">{current.native}</span>
        </span>
        <ChevronDown className={cn("h-4 w-4 text-muted-foreground transition-transform", open && "rotate-180")} />
      </button>

      {open && (
        <div className="absolute left-0 right-0 z-50 mt-1.5 max-h-[360px] overflow-hidden rounded-lg border border-border-strong bg-popover shadow-panel">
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
          <div className="max-h-[300px] overflow-y-auto py-1">
            {filtered.length === 0 && (
              <div className="px-4 py-6 text-center text-[12.5px] text-muted-foreground">{t("shell.no_matches")}</div>
            )}
            {filtered.map((l) => {
              const locked = isLocked(l);
              const selected = value === l.code;
              return (
                <button
                  key={l.code}
                  type="button"
                  disabled={locked}
                  onClick={() => {
                    if (locked) return;
                    onChange(l.code);
                    setOpen(false);
                    setQuery("");
                  }}
                  className={cn(
                    "flex w-full items-center justify-between gap-3 px-3 py-2 text-left text-[13px] transition-colors",
                    selected ? "bg-primary/10 text-primary" : "hover:bg-muted",
                    locked && "cursor-not-allowed opacity-50",
                  )}
                >
                  <span className="min-w-0 truncate">
                    <span className="font-mono text-[10.5px] uppercase text-muted-foreground">
                      {l.code}
                    </span>
                    <span className="ml-2">{l.native}</span>
                    {l.code !== "zh" && l.code !== "zh-Hant" && l.code !== "en" && l.native !== l.name && (
                      <span className="ml-2 text-[11.5px] text-muted-foreground">{l.name}</span>
                    )}
                  </span>
                  {locked && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-muted px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                      <Lock className="h-2.5 w-2.5" />
                      VIP
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
