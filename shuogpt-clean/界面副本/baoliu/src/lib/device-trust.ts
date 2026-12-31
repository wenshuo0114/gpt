/**
 * Device / environment trust for client-side 2FA policy:
 *  - All accounts should enroll TOTP after register
 *  - When the browsing environment changes, re-verify TOTP
 *
 * Trust is stored per user id in localStorage (fingerprint hash only, never the TOTP secret).
 */

const TRUST_KEY = "mgpt.device.trust.v1";
const SETUP_KEY = "mgpt.totp.setup.local.v1";

export type TrustRecord = {
  userId: string;
  email: string;
  envHash: string;
  verifiedAt: number;
};

function readMap(): Record<string, TrustRecord> {
  if (typeof localStorage === "undefined") return {};
  try {
    const raw = localStorage.getItem(TRUST_KEY);
    if (!raw) return {};
    const o = JSON.parse(raw) as Record<string, TrustRecord>;
    return o && typeof o === "object" ? o : {};
  } catch {
    return {};
  }
}

function writeMap(m: Record<string, TrustRecord>) {
  if (typeof localStorage === "undefined") return;
  try {
    localStorage.setItem(TRUST_KEY, JSON.stringify(m));
  } catch {
    /* ignore */
  }
}

async function sha256Hex(text: string): Promise<string> {
  if (typeof crypto !== "undefined" && crypto.subtle) {
    const data = new TextEncoder().encode(text);
    const buf = await crypto.subtle.digest("SHA-256", data);
    return Array.from(new Uint8Array(buf))
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");
  }
  // Fallback hash (non-crypto) for ancient environments
  let h = 0;
  for (let i = 0; i < text.length; i++) h = (Math.imul(31, h) + text.charCodeAt(i)) | 0;
  return `x${(h >>> 0).toString(16)}`;
}

/** Stable-ish environment fingerprint (browser + screen + timezone + UA). */
export async function getEnvironmentFingerprint(): Promise<string> {
  if (typeof window === "undefined" || typeof navigator === "undefined") {
    return "ssr";
  }
  const parts = [
    navigator.userAgent,
    navigator.language,
    (navigator.languages || []).join(","),
    String(screen.width),
    String(screen.height),
    String(screen.colorDepth),
    String(window.devicePixelRatio || 1),
    Intl.DateTimeFormat().resolvedOptions().timeZone || "",
    String(navigator.hardwareConcurrency || 0),
    String((navigator as Navigator & { deviceMemory?: number }).deviceMemory || 0),
    String(navigator.maxTouchPoints || 0),
    String(screen.orientation?.type || ""),
  ];
  return sha256Hex(parts.join("|"));
}

export function getTrustRecord(userId: string): TrustRecord | null {
  const m = readMap();
  return m[userId] || null;
}

export function markEnvironmentTrusted(userId: string, email: string, envHash: string): void {
  const m = readMap();
  m[userId] = {
    userId,
    email,
    envHash,
    verifiedAt: Date.now(),
  };
  writeMap(m);
}

export function clearTrust(userId?: string): void {
  if (!userId) {
    if (typeof localStorage !== "undefined") {
      try {
        localStorage.removeItem(TRUST_KEY);
      } catch {
        /* ignore */
      }
    }
    return;
  }
  const m = readMap();
  delete m[userId];
  writeMap(m);
}

/** True when no prior trust or fingerprint changed. */
export async function environmentChanged(userId: string): Promise<boolean> {
  const fp = await getEnvironmentFingerprint();
  const rec = getTrustRecord(userId);
  if (!rec) return true;
  return rec.envHash !== fp;
}

/** Local flag: user completed client-side setup flow at least once (backup if API flag lag). */
export function markLocalTotpSetup(userId: string): void {
  if (typeof localStorage === "undefined") return;
  try {
    const raw = localStorage.getItem(SETUP_KEY);
    const o = raw ? (JSON.parse(raw) as Record<string, number>) : {};
    o[userId] = Date.now();
    localStorage.setItem(SETUP_KEY, JSON.stringify(o));
  } catch {
    /* ignore */
  }
}

export function hasLocalTotpSetup(userId: string): boolean {
  if (typeof localStorage === "undefined") return false;
  try {
    const raw = localStorage.getItem(SETUP_KEY);
    if (!raw) return false;
    const o = JSON.parse(raw) as Record<string, number>;
    return Boolean(o[userId]);
  } catch {
    return false;
  }
}

export function clearLocalTotpSetup(userId?: string): void {
  if (typeof localStorage === "undefined") return;
  try {
    if (!userId) {
      localStorage.removeItem(SETUP_KEY);
      return;
    }
    const raw = localStorage.getItem(SETUP_KEY);
    if (!raw) return;
    const o = JSON.parse(raw) as Record<string, number>;
    delete o[userId];
    localStorage.setItem(SETUP_KEY, JSON.stringify(o));
  } catch {
    /* ignore */
  }
}
