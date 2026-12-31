import { describe, expect, it } from "vitest";
import { normalizeTone, TONE_PRESETS, MAX_TONE_LENGTH, detectSegmentTone } from "../tone";

describe("normalizeTone", () => {
  it("returns undefined for empty/whitespace/null/undefined", () => {
    expect(normalizeTone(undefined)).toBeUndefined();
    expect(normalizeTone(null)).toBeUndefined();
    expect(normalizeTone("")).toBeUndefined();
    expect(normalizeTone("   \t\n ")).toBeUndefined();
  });

  it("passes free-form English values through verbatim (trimmed)", () => {
    expect(normalizeTone("natural")).toBe("natural");
    expect(normalizeTone("  formal  ")).toBe("formal");
    expect(normalizeTone("neutral")).toBe("neutral");
    expect(normalizeTone("casual")).toBe("casual");
    expect(normalizeTone("business")).toBe("business");
    // Anything the backend didn't preset — still forwarded.
    expect(normalizeTone("Shakespearean 17th-century")).toBe(
      "Shakespearean 17th-century",
    );
  });

  it("passes custom Chinese tones through verbatim", () => {
    expect(normalizeTone("自然")).toBe("自然");
    expect(normalizeTone("正式商务")).toBe("正式商务");
    expect(normalizeTone("霸道总裁")).toBe("霸道总裁");
    expect(normalizeTone("像鲁迅一样冷峻讽刺")).toBe("像鲁迅一样冷峻讽刺");
    expect(normalizeTone("  友好亲切  ")).toBe("友好亲切");
  });

  it("preserves case, punctuation, emoji, mixed scripts", () => {
    expect(normalizeTone("Formal (礼貌敬语)")).toBe("Formal (礼貌敬语)");
    expect(normalizeTone("😎 chill")).toBe("😎 chill");
    expect(normalizeTone("UPPER_case-42")).toBe("UPPER_case-42");
  });

  it("truncates only when longer than MAX_TONE_LENGTH", () => {
    const long = "a".repeat(MAX_TONE_LENGTH + 50);
    const out = normalizeTone(long)!;
    expect(out.length).toBe(MAX_TONE_LENGTH);
    const exact = "b".repeat(MAX_TONE_LENGTH);
    expect(normalizeTone(exact)).toBe(exact);
  });

  it("exposes preset chips as convenience only (not an allow-list)", () => {
    // Presets exist for the UI…
    expect(TONE_PRESETS).toContain("natural");
    // …but normalization never coerces non-preset values.
    expect(normalizeTone("mystery-cached-value")).toBe("mystery-cached-value");
    expect(normalizeTone("diplomat")).toBe("diplomat");
  });
});

describe("detectSegmentTone", () => {
  it("classifies formal / professional sentences accurately", () => {
    expect(detectSegmentTone("Please find attached the quarterly audit report.").id).toBe("formal");
    expect(detectSegmentTone("特此通知，请查收合同文件").id).toBe("formal");
  });

  it("classifies friendly / polite sentences accurately", () => {
    expect(detectSegmentTone("Thank you so much, I am happy to help!").id).toBe("friendly");
    expect(detectSegmentTone("非常感谢您的配合，辛苦啦！").id).toBe("friendly");
  });

  it("classifies casual / conversational sentences accurately", () => {
    expect(detectSegmentTone("Hey there! That is super cool lol").id).toBe("casual");
    expect(detectSegmentTone("哈喽好嘞，收到哈~~").id).toBe("casual");
  });

  it("classifies slightly blunt sentences as a reminder", () => {
    expect(detectSegmentTone("Stop! Pay now").id).toBe("blunt");
    expect(detectSegmentTone("不行！").id).toBe("blunt");
  });

  it("falls back to concise for plain statements", () => {
    expect(detectSegmentTone("The system is currently running.").id).toBe("concise");
    expect(detectSegmentTone("订单编号为 1024。").id).toBe("concise");
  });
});
