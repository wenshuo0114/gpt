import { useCallback, useEffect, useRef, useState } from "react";

/**
 * Optional interval-based auto-refresh with a stable "last updated" timestamp
 * for the UI. Persists the enabled flag per storageKey so the operator's
 * preference sticks across visits.
 */
export function useAutoRefresh(
  refresh: () => void | Promise<void>,
  opts: { intervalMs?: number; storageKey?: string; defaultEnabled?: boolean } = {},
) {
  const { intervalMs = 30_000, storageKey, defaultEnabled = false } = opts;

  const [enabled, setEnabledState] = useState<boolean>(() => {
    if (!storageKey || typeof localStorage === "undefined") return defaultEnabled;
    const raw = localStorage.getItem(storageKey);
    return raw == null ? defaultEnabled : raw === "1";
  });
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);

  const refreshRef = useRef(refresh);
  useEffect(() => {
    refreshRef.current = refresh;
  }, [refresh]);

  const setEnabled = useCallback(
    (v: boolean) => {
      setEnabledState(v);
      if (storageKey && typeof localStorage !== "undefined") {
        localStorage.setItem(storageKey, v ? "1" : "0");
      }
    },
    [storageKey],
  );

  const markUpdated = useCallback(() => setLastUpdated(new Date()), []);

  useEffect(() => {
    if (!enabled) return;
    const id = window.setInterval(() => {
      void refreshRef.current();
    }, intervalMs);
    return () => window.clearInterval(id);
  }, [enabled, intervalMs]);

  return { enabled, setEnabled, lastUpdated, markUpdated, intervalMs };
}

/** Human "just now / 12s ago / 3m ago" style formatting. Pass a locale-aware `t` to translate. */
export function formatRelativeTime(
  date: Date | null,
  now: number = Date.now(),
  t?: (key: string) => string,
): string {
  const tr = t ?? ((key: string) => FALLBACK_RELATIVE_TIME[key] ?? key);
  if (!date) return tr("autorefresh.not_loaded");
  const diff = Math.max(0, Math.floor((now - date.getTime()) / 1000));
  if (diff < 5) return tr("autorefresh.just_now");
  if (diff < 60) return tr("autorefresh.seconds_ago").replace("{n}", String(diff));
  if (diff < 3600) return tr("autorefresh.minutes_ago").replace("{n}", String(Math.floor(diff / 60)));
  if (diff < 86400) return tr("autorefresh.hours_ago").replace("{n}", String(Math.floor(diff / 3600)));
  return date.toLocaleString();
}

const FALLBACK_RELATIVE_TIME: Record<string, string> = {
  "autorefresh.not_loaded": "Not loaded yet",
  "autorefresh.just_now": "Just now",
  "autorefresh.seconds_ago": "{n}s ago",
  "autorefresh.minutes_ago": "{n}m ago",
  "autorefresh.hours_ago": "{n}h ago",
};
