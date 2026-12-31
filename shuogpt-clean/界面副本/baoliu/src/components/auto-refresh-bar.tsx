import { useEffect, useState } from "react";
import { RefreshCw } from "lucide-react";
import { cn } from "@/lib/utils";
import { useI18n } from "@/lib/i18n";
import { formatRelativeTime } from "@/hooks/use-auto-refresh";

interface Props {
  onRefresh: () => void;
  loading?: boolean;
  enabled: boolean;
  setEnabled: (v: boolean) => void;
  lastUpdated: Date | null;
  intervalMs: number;
  className?: string;
}

/**
 * Compact control shown next to page headers: manual refresh button,
 * auto-refresh toggle (30s by default), and a "last updated" indicator that
 * ticks every second so operators can trust the freshness of the view.
 */
export function AutoRefreshBar({
  onRefresh,
  loading,
  enabled,
  setEnabled,
  lastUpdated,
  intervalMs,
  className,
}: Props) {
  const { t } = useI18n();
  const [, setTick] = useState(0);
  useEffect(() => {
    const id = window.setInterval(() => setTick((n) => n + 1), 1000);
    return () => window.clearInterval(id);
  }, []);

  const seconds = Math.round(intervalMs / 1000);

  return (
    <div className={cn("flex flex-wrap items-center gap-2", className)}>
      <button
        type="button"
        onClick={onRefresh}
        disabled={loading}
        className="inline-flex items-center gap-2 rounded-md border border-border/60 bg-card px-3 py-2 text-xs font-semibold text-foreground transition hover:border-primary/50 disabled:opacity-60"
      >
        <RefreshCw className={cn("h-3.5 w-3.5", loading && "animate-spin")} />
        {t("autorefresh.refresh")}
      </button>
      <label
        className={cn(
          "inline-flex cursor-pointer select-none items-center gap-2 rounded-md border px-3 py-2 text-xs font-semibold transition",
          enabled
            ? "border-primary/50 bg-primary/10 text-primary"
            : "border-border/60 bg-card text-muted-foreground hover:text-foreground",
        )}
        title={t("autorefresh.every_n_seconds").replace("{n}", String(seconds))}
      >
        <input
          type="checkbox"
          className="h-3 w-3 cursor-pointer accent-primary"
          checked={enabled}
          onChange={(e) => setEnabled(e.target.checked)}
        />
        {t("autorefresh.auto_refresh")} · {seconds}s
      </label>
      <span
        className="text-[11px] text-muted-foreground"
        title={lastUpdated ? lastUpdated.toLocaleString() : undefined}
      >
        {t("autorefresh.last_updated")}{formatRelativeTime(lastUpdated, Date.now(), t)}
      </span>
    </div>
  );
}
