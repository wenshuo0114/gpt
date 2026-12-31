import { describe, it, expect } from "vitest";
import { en, zh } from "@/lib/i18n";

const CJK = /[\u4e00-\u9fff\u3400-\u4dbf]/;

describe("i18n coverage — home + shell", () => {
  const requiredKeys = [
    // Sidebar / shell
    "nav.workbench", "nav.translate", "nav.bridge", "nav.chat",
    "nav.personas", "nav.apps", "nav.security", "nav.history",
    "nav.settings", "nav.accounts", "nav.ailab", "nav.plans",
    "workbench.plan",
    "premium.club", "premium.lab_badge", "premium.pro_badge", "premium.svip_badge",
    "premium.partner", "premium.partner_hint",
    "tip.security", "tip.models", "tip.topup", "tip.elite", "tip.langs",
    // Capability matrix
    "cap.matrix.eyebrow", "cap.matrix.subtitle",
    "cap.defense_label", "cap.audit_label",
    "cap.enter_module", "cap.aria_number", "cap.sr_summary",
    ...["01","02","03","04","05","06","07","08"].flatMap(k => [
      `cap.card.${k}.t`, `cap.card.${k}.d`, `cap.card.${k}.i`,
    ]),
    // Stats + upsell + audit
    "stat.lang_suffix", "stat.channel_suffix",
    "workbench.upsell_title", "workbench.upsell_body",
    "audit.sample_hint", "audit.preview_title",
    "audit.collapse", "audit.expand", "audit.body",
  ];

  const allowEmpty = new Set(["stat.lang_suffix", "stat.channel_suffix"]);
  for (const key of requiredKeys) {
    it(`en/zh define '${key}' as strings`, () => {
      expect(typeof (en as Record<string, string>)[key]).toBe("string");
      expect(typeof (zh as Record<string, string>)[key]).toBe("string");
      if (!allowEmpty.has(key)) {
        expect((en as Record<string, string>)[key].length).toBeGreaterThan(0);
        expect((zh as Record<string, string>)[key].length).toBeGreaterThan(0);
      }
    });
  }

  it("English strings contain no residual CJK characters", () => {
    for (const key of requiredKeys) {
      const v = (en as Record<string, string>)[key];
      expect(CJK.test(v), `en['${key}'] has CJK: ${v}`).toBe(false);
    }
  });

  it("English capability cards 04-08 use natural English (no residues)", () => {
    for (const k of ["04","05","06","07","08"] as const) {
      for (const suffix of ["t","d","i"] as const) {
        const key = `cap.card.${k}.${suffix}`;
        const v = (en as Record<string, string>)[key];
        expect(v).toMatch(/[A-Za-z]/);
        expect(CJK.test(v)).toBe(false);
      }
    }
  });
});
