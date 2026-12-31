import { describe, it, expect } from "vitest";
import {
  en,
  zh,
  FULL_LOCALES,
  PARTIAL_LOCALES,
  TRANSLATED_LOCALES,
  UI_LOCALES_TRANSLATED,
  normalizeLocale,
  STANDARD_LOCALES,
  LOCALE_PACKS,
} from "../i18n";

const EDGE_LOCALES = ["fr", "de", "id", "ms", "tl", "hi", "my", "lo", "km", "yo"] as const;

const CORE_SMOKE = [
  "nav.workbench",
  "nav.translate",
  "landing.title",
  "auth.signin",
  "shell.expand_nav",
  "tr.translate",
  "workbench.hello",
] as const;

describe("i18n edge-market coverage", () => {
  it("registers every edge locale in the switcher and dictionary set", () => {
    for (const code of EDGE_LOCALES) {
      expect(TRANSLATED_LOCALES.has(code)).toBe(true);
      expect(PARTIAL_LOCALES.has(code)).toBe(true);
      expect(UI_LOCALES_TRANSLATED.find((l) => l.code === code)).toBeDefined();
    }
  });

  it("English source dictionary defines a string for every key (fallback safety)", () => {
    for (const [k, v] of Object.entries(en)) {
      expect(typeof v, `en[${k}] must be a string`).toBe("string");
    }
  });

  it("normalizeLocale keeps Traditional Chinese separate from Simplified", () => {
    expect(normalizeLocale("zh-CN")).toBe("zh");
    expect(normalizeLocale("zh-Hans")).toBe("zh");
    expect(normalizeLocale("zh-Hant")).toBe("zh-Hant");
    expect(normalizeLocale("zh-TW")).toBe("zh-Hant");
    expect(normalizeLocale("zh-HK")).toBe("zh-Hant");
    expect(normalizeLocale("en-US")).toBe("en");
    expect(normalizeLocale("ja-JP")).toBe("ja");
    expect(normalizeLocale("es-MX")).toBe("es");
    expect(normalizeLocale("pt-BR")).toBe("pt");
    expect(FULL_LOCALES.has("zh")).toBe(true);
    expect(FULL_LOCALES.has("zh-Hant")).toBe(true);
    expect(FULL_LOCALES.has("en")).toBe(true);
  });

  it("zh has full parity with en for landing + shell keys", () => {
    const critical = Object.keys(en).filter(
      (k) =>
        k.startsWith("landing.") ||
        k.startsWith("nav.") ||
        k.startsWith("tip.") ||
        k.startsWith("shell.") ||
        k.startsWith("auth."),
    );
    for (const k of critical) {
      expect(typeof zh[k], `zh missing ${k}`).toBe("string");
      expect(zh[k].length).toBeGreaterThan(0);
    }
  });
});

describe("standard locale packs (20–30 common languages)", () => {
  it("ships at least 20 standard packs plus en/zh full", () => {
    expect(STANDARD_LOCALES.length).toBeGreaterThanOrEqual(20);
    expect(Object.keys(LOCALE_PACKS).length).toBe(STANDARD_LOCALES.length);
    expect(FULL_LOCALES.size).toBe(3);
  });

  it("each standard pack covers core smoke keys with non-empty strings", () => {
    for (const code of STANDARD_LOCALES) {
      const pack = LOCALE_PACKS[code];
      expect(pack, `missing pack ${code}`).toBeTruthy();
      for (const k of CORE_SMOKE) {
        expect(typeof pack[k], `${code}.${k}`).toBe("string");
        expect(pack[k].length, `${code}.${k} empty`).toBeGreaterThan(0);
      }
    }
  });

  it("PARTIAL_LOCALES includes every standard pack code", () => {
    for (const code of STANDARD_LOCALES) {
      expect(PARTIAL_LOCALES.has(code)).toBe(true);
      expect(TRANSLATED_LOCALES.has(code)).toBe(true);
    }
  });
});
