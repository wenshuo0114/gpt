/**
 * Free-tier built-in AI rate limits (local device window).
 * Hourly: 10 · Daily: 30
 * Paid tiers / BYOK skip this module at the call site.
 */

export const AI_HOURLY_LIMIT = 10;
export const AI_DAILY_LIMIT = 30;

const STORAGE_KEY = "mgpt.ai.rate.v1";

export interface AiRateStamp {
  /** unix ms of each successful built-in AI request */
  ts: number[];
}

export interface AiRateStatus {
  hourlyUsed: number;
  hourlyRemaining: number;
  dailyUsed: number;
  dailyRemaining: number;
  allowed: boolean;
  /** Why blocked, if not allowed */
  reason?: "hourly" | "daily";
  /** ms until the oldest relevant stamp expires (for UI hints) */
  retryAfterMs?: number;
}

function now() {
  return Date.now();
}

function hourAgo(t = now()) {
  return t - 60 * 60 * 1000;
}

function dayStart(t = now()) {
  const d = new Date(t);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

function prune(ts: number[], t = now()): number[] {
  // Keep last 48h so day-boundary logic still works overnight.
  const floor = t - 48 * 60 * 60 * 1000;
  return ts.filter((x) => x >= floor);
}

function read(t = now()): number[] {
  if (typeof localStorage === "undefined") return [];
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as AiRateStamp | number[];
    const list = Array.isArray(parsed) ? parsed : Array.isArray(parsed?.ts) ? parsed.ts : [];
    return prune(
      list.map(Number).filter((n) => Number.isFinite(n)),
      t,
    );
  } catch {
    return [];
  }
}

function write(ts: number[], t = now()) {
  if (typeof localStorage === "undefined") return;
  try {
    // Prune with the same clock as the caller (tests inject historical `t`).
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ ts: prune(ts, t) } satisfies AiRateStamp));
  } catch {
    /* ignore quota */
  }
}

export function getAiRateStatus(t = now()): AiRateStatus {
  const stamps = read(t);
  const hCut = hourAgo(t);
  const dCut = dayStart(t);
  const hourly = stamps.filter((x) => x >= hCut);
  const daily = stamps.filter((x) => x >= dCut);
  const hourlyUsed = hourly.length;
  const dailyUsed = daily.length;
  const hourlyRemaining = Math.max(0, AI_HOURLY_LIMIT - hourlyUsed);
  const dailyRemaining = Math.max(0, AI_DAILY_LIMIT - dailyUsed);

  if (hourlyRemaining <= 0) {
    const oldest = Math.min(...hourly);
    return {
      hourlyUsed,
      hourlyRemaining: 0,
      dailyUsed,
      dailyRemaining,
      allowed: false,
      reason: "hourly",
      retryAfterMs: Math.max(0, oldest + 60 * 60 * 1000 - t),
    };
  }
  if (dailyRemaining <= 0) {
    const nextDay = dayStart(t) + 24 * 60 * 60 * 1000;
    return {
      hourlyUsed,
      hourlyRemaining,
      dailyUsed,
      dailyRemaining: 0,
      allowed: false,
      reason: "daily",
      retryAfterMs: Math.max(0, nextDay - t),
    };
  }
  return {
    hourlyUsed,
    hourlyRemaining,
    dailyUsed,
    dailyRemaining,
    allowed: true,
  };
}

/** Record one successful (or attempted) built-in AI request. */
export function consumeAiRate(t = now()): AiRateStatus {
  const status = getAiRateStatus(t);
  if (!status.allowed) return status;
  const next = prune([...read(t), t], t);
  write(next, t);
  return getAiRateStatus(t);
}

/** Peek without consuming — for banners. */
export function peekAiRate(): AiRateStatus {
  return getAiRateStatus();
}

export function formatRetryAfter(ms: number | undefined): string {
  if (ms == null || ms <= 0) return "";
  const m = Math.ceil(ms / 60_000);
  if (m < 60) return `约 ${m} 分钟后可恢复`;
  const h = Math.ceil(m / 60);
  return `约 ${h} 小时后可恢复`;
}
