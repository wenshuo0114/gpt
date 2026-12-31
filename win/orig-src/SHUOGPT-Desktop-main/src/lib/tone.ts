/**
 * Tone handling for POST /translate.
 *
 * Backend contract (SHUOGPT Core, updated): `tone` is a free-form string,
 * 1–200 characters. Empty / whitespace-only → the field is omitted.
 * The frontend must NOT constrain the value to a preset whitelist —
 * users can type any language/style hint (Chinese, English, emoji, …)
 * and we forward it verbatim.
 *
 * Presets are convenience fillers only. `TONE_PRESETS` seeds the picker
 * buttons; users can pick one, edit it, or type something entirely custom.
 */

export const MAX_TONE_LENGTH = 200;

/** Convenience preset buttons. NOT an allow-list. */
export const TONE_PRESETS = [
  "natural",
  "formal",
  "friendly",
  "concise",
] as const;

export type TonePreset = (typeof TONE_PRESETS)[number];

export type DetectedToneBadge = {
  id: "formal" | "friendly" | "concise" | "casual" | "blunt";
  labelKey: string;
  defaultZh: string;
  defaultEn: string;
  colorClass: string;
  badgeClass: string;
  hint: string;
};

/**
 * 启发式分析译文文本的语气与表达倾向标签
 */
export function detectSegmentTone(text: string): DetectedToneBadge {
  const t = text.trim().toLowerCase();

  // 1. 商务正式 (Formal / Professional)
  if (
    /hereby|pursuant|in accordance with|furthermore|consequently|sincerely|regards|please find attached|we kindly request|we appreciate your cooperation|阁下|谨致|顺祝|遵照|函达|特此通知|敬请查收/.test(
      t,
    ) ||
    /please be advised|as discussed|per your request|with respect to|terms and conditions/.test(
      t,
    )
  ) {
    return {
      id: "formal",
      labelKey: "tr.tone_badge.formal",
      defaultZh: "商务正式",
      defaultEn: "Formal / Professional",
      colorClass: "text-blue-500 dark:text-blue-400",
      badgeClass: "border-blue-500/30 bg-blue-500/10 text-blue-600 dark:text-blue-400",
      hint: "句式严谨规范，适合商务往来与正式沟通",
    };
  }

  // 2. 友好礼貌 (Friendly / Polite)
  if (
    /please|thank you|thanks|kindly|happy to help|appreciate|warm regards|glad to|feel free|cheers|hope this helps|谢谢|麻烦您|请问|辛苦|祝好|非常感谢|不客气|很高兴/.test(
      t,
    ) ||
    /have a great day|have a wonderful|looking forward to/.test(t)
  ) {
    return {
      id: "friendly",
      labelKey: "tr.tone_badge.friendly",
      defaultZh: "友好礼貌",
      defaultEn: "Friendly / Polite",
      colorClass: "text-emerald-500 dark:text-emerald-400",
      badgeClass: "border-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400",
      hint: "语气柔和得体，兼具礼貌与亲和力",
    };
  }

  // 3. 口语亲切 (Casual / Conversational)
  if (
    /hey|hi |hello|yeah|yep|nope|gonna|wanna|cool|awesome|no worries|got it|btw|haha|lol|嗨|哈喽|好嘞|收到哈|好滴|聊聊|别担心|嘿嘿/.test(
      t,
    ) ||
    /!{2,}|\?{2,}|~/.test(t)
  ) {
    return {
      id: "casual",
      labelKey: "tr.tone_badge.casual",
      defaultZh: "口语亲切",
      defaultEn: "Casual / Conversational",
      colorClass: "text-amber-500 dark:text-amber-400",
      badgeClass: "border-amber-500/30 bg-amber-500/10 text-amber-600 dark:text-amber-400",
      hint: "日常口语自然亲切，适合社媒与即时聊天",
    };
  }

  // 4. 略带生硬/生冷 (Slightly Blunt - 提醒用户可微调)
  // 极短命令句式、无礼貌前缀词且包含否定/催促
  if (
    /^(no|do not|don't|stop|must|pay now|give me|tell me|wrong|bad|fail)\b/i.test(
      t,
    ) ||
    /^(不行|不可以|立刻|马上|必须|交出来|别废话|快点)[！!]?$/.test(t)
  ) {
    return {
      id: "blunt",
      labelKey: "tr.tone_badge.blunt",
      defaultZh: "略带生硬/生冷",
      defaultEn: "Slightly Blunt",
      colorClass: "text-rose-500 dark:text-rose-400",
      badgeClass: "border-rose-500/30 bg-rose-500/10 text-rose-600 dark:text-rose-400",
      hint: "语气较为生硬直接，如用于客户沟通建议补充礼貌修饰词",
    };
  }

  // 5. 默认归类为 直接简明 (Direct / Concise)
  return {
    id: "concise",
    labelKey: "tr.tone_badge.concise",
    defaultZh: "直接简明",
    defaultEn: "Direct / Concise",
    colorClass: "text-primary dark:text-primary",
    badgeClass: "border-primary/30 bg-primary/10 text-primary",
    hint: "陈述清晰客观，直接传递核心信息",
  };
}

/**
 * Normalize a UI-provided tone value for transport.
 *
 * - Trims surrounding whitespace.
 * - Empty / whitespace-only / null / undefined → `undefined` so callers
 *   omit the field entirely.
 * - Anything else is returned verbatim (Chinese, English, mixed, custom).
 * - Values longer than {@link MAX_TONE_LENGTH} are truncated to match the
 *   backend limit, so a bad paste can't produce a 422.
 */
export function normalizeTone(input: unknown): string | undefined {
  if (input == null) return undefined;
  const raw = String(input).trim();
  if (!raw) return undefined;
  return raw.length > MAX_TONE_LENGTH ? raw.slice(0, MAX_TONE_LENGTH) : raw;
}
