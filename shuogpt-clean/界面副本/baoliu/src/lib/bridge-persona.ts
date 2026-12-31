/**
 * Bridge-side persona + script loader.
 * Shares localStorage overrides with /personas so edits there show up in Live Bridge.
 */

export const PERSONA_EXT_KEY = "mgpt.persona.ext.v1";
export const BRIDGE_PERSONA_KEY = "mgpt.bridge.personaId";
export const BRIDGE_AUTO_REPLY_KEY = "mgpt.bridge.autoReply";

export const BUILTIN_PERSONA_IDS = [
  "neutral",
  "diplomat",
  "sales",
  "support",
  "engineer",
  "flirty",
] as const;

const BUILTIN_QUICK_COUNT: Record<string, number> = {
  neutral: 0,
  diplomat: 2,
  sales: 2,
  support: 2,
  engineer: 2,
  flirty: 2,
};

export type BridgePersona = {
  id: string;
  name: string;
  description: string;
  instructions: string;
  quickReplies: string[];
  custom?: boolean;
};

function loadJson<T>(key: string, fallback: T): T {
  if (typeof localStorage === "undefined") return fallback;
  try {
    return JSON.parse(localStorage.getItem(key) || "null") ?? fallback;
  } catch {
    return fallback;
  }
}

type PersonaExt = { instructions?: string; quickReplies?: string[] };

export type BridgeCustomPersona = {
  id: string | number;
  name: string;
  description?: string | null;
};

/** Resolve built-in + custom personas with instructions & quick replies for Bridge. */
export function loadBridgePersonas(
  t: (key: string, fallback?: string) => string,
  customs: BridgeCustomPersona[] = [],
): BridgePersona[] {
  const ext = loadJson<Record<string, PersonaExt>>(PERSONA_EXT_KEY, {});

  const builtins: BridgePersona[] = BUILTIN_PERSONA_IDS.map((id) => {
    const override = ext[id];
    const n = BUILTIN_QUICK_COUNT[id] ?? 0;
    const defaults: string[] = [];
    for (let i = 1; i <= n; i++) {
      defaults.push(t(`persona.${id}.quick.${i}`, ""));
    }
    return {
      id,
      name: t(`persona.${id}.name`, id),
      description: t(`persona.${id}.description`, ""),
      instructions:
        override?.instructions?.trim() ||
        t(`persona.${id}.instructions`, ""),
      quickReplies:
        override?.quickReplies && override.quickReplies.length > 0
          ? override.quickReplies.filter((s) => s.trim())
          : defaults.filter((s) => s.trim()),
    };
  });

  const customList: BridgePersona[] = customs.map((c) => {
    const override = ext[c.id];
    return {
      id: String(c.id),
      name: c.name,
      description: c.description || "",
      instructions: override?.instructions || "",
      quickReplies: (override?.quickReplies || []).filter((s) => s.trim()),
      custom: true,
    };
  });

  return [...builtins, ...customList];
}

export function loadBridgePersonaId(): string {
  if (typeof localStorage === "undefined") return "support";
  return localStorage.getItem(BRIDGE_PERSONA_KEY) || "support";
}

export function saveBridgePersonaId(id: string) {
  try {
    localStorage.setItem(BRIDGE_PERSONA_KEY, id);
  } catch {
    /* ignore */
  }
}

export function loadBridgeAutoReply(): boolean {
  if (typeof localStorage === "undefined") return false;
  return localStorage.getItem(BRIDGE_AUTO_REPLY_KEY) === "1";
}

export function saveBridgeAutoReply(on: boolean) {
  try {
    localStorage.setItem(BRIDGE_AUTO_REPLY_KEY, on ? "1" : "0");
  } catch {
    /* ignore */
  }
}
