import { beforeEach, describe, expect, it } from "vitest";
import {
  AI_DAILY_LIMIT,
  AI_HOURLY_LIMIT,
  consumeAiRate,
  getAiRateStatus,
} from "@/lib/ai-rate-limit";

function installMemoryStorage() {
  const map = new Map<string, string>();
  const storage = {
    getItem: (k: string) => (map.has(k) ? map.get(k)! : null),
    setItem: (k: string, v: string) => {
      map.set(k, String(v));
    },
    removeItem: (k: string) => {
      map.delete(k);
    },
    clear: () => {
      map.clear();
    },
    key: (i: number) => [...map.keys()][i] ?? null,
    get length() {
      return map.size;
    },
  };
  // jsdom resolves bare `localStorage` via window — must replace both.
  for (const target of [globalThis, globalThis.window].filter(Boolean)) {
    Object.defineProperty(target as object, "localStorage", {
      configurable: true,
      writable: true,
      value: storage,
    });
  }
}

describe("ai free rate limit", () => {
  beforeEach(() => {
    installMemoryStorage();
  });

  it("allows up to hourly limit then blocks", () => {
    const t0 = Date.UTC(2026, 6, 20, 12, 0, 0);
    for (let i = 0; i < AI_HOURLY_LIMIT; i++) {
      expect(getAiRateStatus(t0 + i * 1000).allowed).toBe(true);
      consumeAiRate(t0 + i * 1000);
    }
    const blocked = getAiRateStatus(t0 + AI_HOURLY_LIMIT * 1000);
    expect(blocked.allowed).toBe(false);
    expect(blocked.reason).toBe("hourly");
    expect(blocked.hourlyRemaining).toBe(0);
  });

  it("enforces daily cap across the same calendar day", () => {
    // Use local midnight so dayStart() matches local calendar.
    // Space every 7 minutes so any rolling hour stays under the hourly cap.
    const day = new Date();
    day.setHours(0, 5, 0, 0);
    const base = day.getTime();
    const step = 7 * 60 * 1000;
    for (let i = 0; i < AI_DAILY_LIMIT; i++) {
      const t = base + i * step;
      expect(getAiRateStatus(t).allowed).toBe(true);
      consumeAiRate(t);
    }
    const blocked = getAiRateStatus(base + AI_DAILY_LIMIT * step);
    expect(blocked.allowed).toBe(false);
    expect(blocked.reason).toBe("daily");
    expect(blocked.dailyRemaining).toBe(0);
  });

  it("resets hourly window after 1 hour", () => {
    const t0 = Date.UTC(2026, 6, 20, 12, 0, 0);
    for (let i = 0; i < AI_HOURLY_LIMIT; i++) {
      expect(getAiRateStatus(t0).allowed).toBe(true);
      consumeAiRate(t0);
    }
    expect(getAiRateStatus(t0 + 1000).allowed).toBe(false);
    expect(getAiRateStatus(t0 + 60 * 60 * 1000 + 1).allowed).toBe(true);
  });
});
