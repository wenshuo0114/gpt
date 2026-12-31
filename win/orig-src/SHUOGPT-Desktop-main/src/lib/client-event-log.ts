/**
 * Client-side operational event log.
 *
 * - Connection / health / "not connected" noise is recorded here instead of
 *   toasting the user (especially on the admin console).
 * - Entries auto-prune by count and age on every write and on a timer.
 */

export type ClientLogLevel = "debug" | "info" | "warn" | "error";

export type ClientLogEntry = {
  id: string;
  at: number;
  level: ClientLogLevel;
  category: string;
  title: string;
  detail?: string;
  /** true = suppressed from toast UI */
  silent: boolean;
};

const STORAGE_KEY = "mgpt.client.eventlog.v1";
/** Hard cap — oldest dropped first. */
const MAX_ENTRIES = 200;
/** Drop entries older than this. */
const MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;
/** How often background prune runs while a tab is open. */
const PRUNE_INTERVAL_MS = 60 * 60 * 1000;

/** Patterns that must never spam the UI — log only. */
const NOISE_RE =
  /未连接|未連線|连接中断|連接中斷|无法连接|無法連接|连接失败|連接失敗|端点无法|端點無法|endpoint\s*unreachable|unreachable|offline|timeout|超时|超時|failed to fetch|networkerror|network request failed|cors|econnrefused|预检|預檢|节点在线|節點在線|节点离线|節點離線|health\s*check|无法加载|無法加載|加载失败|加載失敗|无法访问|無法訪問|request timed out|abort(ed)?/i;

let pruneTimer: ReturnType<typeof setInterval> | null = null;
let pruneBooted = false;

function nowId(): string {
  return `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

function readAll(): ClientLogEntry[] {
  if (typeof localStorage === "undefined") return [];
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const arr = JSON.parse(raw) as ClientLogEntry[];
    return Array.isArray(arr) ? arr : [];
  } catch {
    return [];
  }
}

function writeAll(entries: ClientLogEntry[]) {
  if (typeof localStorage === "undefined") return;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(entries));
  } catch {
    /* quota — drop half and retry once */
    try {
      const half = entries.slice(Math.floor(entries.length / 2));
      localStorage.setItem(STORAGE_KEY, JSON.stringify(half));
    } catch {
      /* ignore */
    }
  }
}

/** Whether this message is operational noise (should not toast). */
export function isNoiseLogMessage(title: string, detail?: string): boolean {
  const text = `${title}\n${detail || ""}`;
  return NOISE_RE.test(text);
}

/** Drop aged / excess entries. Safe to call often. */
export function pruneClientLogs(now = Date.now()): number {
  const all = readAll();
  const cutoff = now - MAX_AGE_MS;
  const kept = all.filter((e) => e && typeof e.at === "number" && e.at >= cutoff);
  const trimmed = kept.length > MAX_ENTRIES ? kept.slice(kept.length - MAX_ENTRIES) : kept;
  const removed = all.length - trimmed.length;
  if (removed > 0) writeAll(trimmed);
  return removed;
}

/** Ensure background cleanup runs once per browser tab lifetime. */
export function ensureClientLogPruneScheduler(): void {
  if (typeof window === "undefined" || pruneBooted) return;
  pruneBooted = true;
  pruneClientLogs();
  if (pruneTimer) clearInterval(pruneTimer);
  pruneTimer = setInterval(() => {
    pruneClientLogs();
  }, PRUNE_INTERVAL_MS);
  // Also prune when tab becomes visible again (user returns after days).
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") pruneClientLogs();
  });
}

export function appendClientLog(input: {
  level?: ClientLogLevel;
  category?: string;
  title: string;
  detail?: string;
  silent?: boolean;
}): ClientLogEntry {
  ensureClientLogPruneScheduler();
  const title = String(input.title || "").slice(0, 240);
  const detail = input.detail != null ? String(input.detail).slice(0, 2000) : undefined;
  const silent = input.silent ?? isNoiseLogMessage(title, detail);
  const entry: ClientLogEntry = {
    id: nowId(),
    at: Date.now(),
    level: input.level || "info",
    category: input.category || "app",
    title,
    detail,
    silent,
  };
  const next = [...readAll(), entry];
  const cutoff = Date.now() - MAX_AGE_MS;
  const pruned = next.filter((e) => e.at >= cutoff);
  writeAll(pruned.length > MAX_ENTRIES ? pruned.slice(pruned.length - MAX_ENTRIES) : pruned);
  return entry;
}

export function listClientLogs(limit = 100): ClientLogEntry[] {
  const all = readAll();
  return all.slice(Math.max(0, all.length - limit)).reverse();
}

export function clearClientLogs(): void {
  if (typeof localStorage === "undefined") return;
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    /* ignore */
  }
}

/** Convenience: always silent operational record. */
export function logQuiet(
  title: string,
  detail?: string,
  opts?: { level?: ClientLogLevel; category?: string },
): void {
  appendClientLog({
    level: opts?.level || "info",
    category: opts?.category || "ops",
    title,
    detail,
    silent: true,
  });
}
