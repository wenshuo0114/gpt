import { describe, expect, it } from "vitest";
import { consumeServerAiRate } from "@/lib/server-rate-limit";

describe("server AI rate boundary", () => {
  it("limits one user and route after the minute allowance", () => {
    const now = Date.UTC(2026, 6, 26, 12, 0, 0);
    for (let i = 0; i < 20; i++) {
      expect(consumeServerAiRate("user-minute", "chat", now + i)).toEqual({
        allowed: true,
      });
    }
    const blocked = consumeServerAiRate("user-minute", "chat", now + 21);
    expect(blocked.allowed).toBe(false);
    if (!blocked.allowed) {
      expect(blocked.reason).toBe("minute");
      expect(blocked.retryAfterSeconds).toBeGreaterThan(0);
    }
  });

  it("keeps users and routes isolated", () => {
    const now = Date.UTC(2026, 6, 26, 13, 0, 0);
    for (let i = 0; i < 20; i++) {
      consumeServerAiRate("user-a", "translate", now + i);
    }
    expect(consumeServerAiRate("user-b", "translate", now + 21)).toEqual({
      allowed: true,
    });
    expect(consumeServerAiRate("user-a", "chat", now + 21)).toEqual({
      allowed: true,
    });
  });
});
