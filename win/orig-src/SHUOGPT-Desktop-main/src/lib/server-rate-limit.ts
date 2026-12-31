type Bucket = { minute: number[]; day: number[]; touchedAt: number };

const buckets = new Map<string, Bucket>();
const MAX_BUCKETS = 10_000;
const MINUTE_LIMIT = 20;
const DAILY_LIMIT = 500;

export type ServerRateResult =
  | { allowed: true }
  | { allowed: false; retryAfterSeconds: number; reason: "minute" | "daily" };

function trim(list: number[], floor: number): number[] {
  return list.filter((stamp) => stamp >= floor);
}

function evictIfNeeded(now: number): void {
  if (buckets.size < MAX_BUCKETS) return;
  for (const [key, bucket] of buckets) {
    if (bucket.touchedAt < now - 24 * 60 * 60 * 1000) buckets.delete(key);
    if (buckets.size < MAX_BUCKETS) return;
  }
  const oldest = [...buckets.entries()].sort((a, b) => a[1].touchedAt - b[1].touchedAt);
  for (const [key] of oldest.slice(0, Math.max(1, Math.ceil(MAX_BUCKETS * 0.1)))) {
    buckets.delete(key);
  }
}

/**
 * Per-process defense-in-depth limit. Production still needs a shared
 * Redis/Durable Object boundary when multiple Worker instances are active.
 */
export function consumeServerAiRate(
  userId: string,
  route: string,
  now = Date.now(),
): ServerRateResult {
  evictIfNeeded(now);
  const key = `${route}:${userId}`;
  const bucket = buckets.get(key) || { minute: [], day: [], touchedAt: now };
  bucket.minute = trim(bucket.minute, now - 60_000);
  bucket.day = trim(bucket.day, now - 24 * 60 * 60 * 1000);
  bucket.touchedAt = now;

  if (bucket.minute.length >= MINUTE_LIMIT) {
    buckets.set(key, bucket);
    return {
      allowed: false,
      retryAfterSeconds: Math.max(1, Math.ceil((bucket.minute[0] + 60_000 - now) / 1000)),
      reason: "minute",
    };
  }
  if (bucket.day.length >= DAILY_LIMIT) {
    buckets.set(key, bucket);
    return {
      allowed: false,
      retryAfterSeconds: Math.max(
        1,
        Math.ceil((bucket.day[0] + 24 * 60 * 60 * 1000 - now) / 1000),
      ),
      reason: "daily",
    };
  }

  bucket.minute.push(now);
  bucket.day.push(now);
  buckets.set(key, bucket);
  return { allowed: true };
}
