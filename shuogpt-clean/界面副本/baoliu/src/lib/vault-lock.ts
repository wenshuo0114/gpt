/**
 * Browser-side vault master password for folder lock UI.
 *
 * - Password: salted SHA-256 only (never plaintext)
 * - Fail 3 times → temporary lockout
 * - Optional timed auto-relock for unlocked folders (caller stores unlockUntil)
 * - Optional 2FA (TOTP) step after password when enabled
 *
 * Real OS folder encryption / file manager / memory cleanup → desktop client.
 */

const HASH_KEY = "mgpt.vault.pin.hash.v1";
const SALT_KEY = "mgpt.vault.pin.salt.v1";
const SESSION_UNLOCK_KEY = "mgpt.vault.session.unlocked.v1";
const FAIL_KEY = "mgpt.vault.pin.fails.v1";
const LOCKOUT_UNTIL_KEY = "mgpt.vault.pin.lockout_until.v1";
const TOTP_REQUIRED_KEY = "mgpt.vault.require_totp.v1";

export const VAULT_MAX_FAILS = 3;
export const VAULT_LOCKOUT_MS = 5 * 60 * 1000; // 5 minutes after 3 fails
export const VAULT_TIMED_UNLOCK_OPTIONS_MIN = [5, 15, 30, 60] as const;

function randomSalt(): string {
  const a = new Uint8Array(16);
  crypto.getRandomValues(a);
  return Array.from(a, (b) => b.toString(16).padStart(2, "0")).join("");
}

async function sha256Hex(text: string): Promise<string> {
  const data = new TextEncoder().encode(text);
  const buf = await crypto.subtle.digest("SHA-256", data);
  return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, "0")).join("");
}

export function hasVaultPassword(): boolean {
  if (typeof localStorage === "undefined") return false;
  return Boolean(localStorage.getItem(HASH_KEY) && localStorage.getItem(SALT_KEY));
}

export async function setVaultPassword(password: string): Promise<void> {
  const p = password.trim();
  if (p.length < 6) throw new Error("密码至少 6 位");
  const salt = randomSalt();
  const hash = await sha256Hex(`${salt}:${p}`);
  localStorage.setItem(SALT_KEY, salt);
  localStorage.setItem(HASH_KEY, hash);
  clearFailState();
  markVaultSessionUnlocked();
}

export function getLockoutRemainingMs(): number {
  try {
    const until = Number(localStorage.getItem(LOCKOUT_UNTIL_KEY) || 0);
    return Math.max(0, until - Date.now());
  } catch {
    return 0;
  }
}

export function isVaultLockedOut(): boolean {
  return getLockoutRemainingMs() > 0;
}

export function getFailCount(): number {
  try {
    return Math.min(VAULT_MAX_FAILS, Number(localStorage.getItem(FAIL_KEY) || 0));
  } catch {
    return 0;
  }
}

function clearFailState() {
  try {
    localStorage.removeItem(FAIL_KEY);
    localStorage.removeItem(LOCKOUT_UNTIL_KEY);
  } catch {
    /* ignore */
  }
}

function recordFail(): { lockedOut: boolean; fails: number; remainingMs: number } {
  const fails = getFailCount() + 1;
  localStorage.setItem(FAIL_KEY, String(fails));
  if (fails >= VAULT_MAX_FAILS) {
    const until = Date.now() + VAULT_LOCKOUT_MS;
    localStorage.setItem(LOCKOUT_UNTIL_KEY, String(until));
    return { lockedOut: true, fails, remainingMs: VAULT_LOCKOUT_MS };
  }
  return { lockedOut: false, fails, remainingMs: 0 };
}

export type VerifyResult =
  | { ok: true }
  | { ok: false; reason: "lockout" | "bad_password" | "no_password"; fails?: number; remainingMs?: number };

export async function verifyVaultPassword(password: string): Promise<VerifyResult> {
  if (isVaultLockedOut()) {
    return { ok: false, reason: "lockout", remainingMs: getLockoutRemainingMs(), fails: getFailCount() };
  }
  const salt = localStorage.getItem(SALT_KEY);
  const hash = localStorage.getItem(HASH_KEY);
  if (!salt || !hash) return { ok: false, reason: "no_password" };
  const next = await sha256Hex(`${salt}:${password.trim()}`);
  if (next !== hash) {
    const f = recordFail();
    return {
      ok: false,
      reason: f.lockedOut ? "lockout" : "bad_password",
      fails: f.fails,
      remainingMs: f.remainingMs,
    };
  }
  clearFailState();
  markVaultSessionUnlocked();
  return { ok: true };
}

export async function changeVaultPassword(oldPw: string, newPw: string): Promise<void> {
  const v = await verifyVaultPassword(oldPw);
  if (!v.ok) throw new Error(v.reason === "lockout" ? "已锁定，请稍后再试" : "原密码不正确");
  await setVaultPassword(newPw);
}

export function markVaultSessionUnlocked() {
  try {
    sessionStorage.setItem(SESSION_UNLOCK_KEY, "1");
  } catch {
    /* ignore */
  }
}

export function clearVaultSessionUnlocked() {
  try {
    sessionStorage.removeItem(SESSION_UNLOCK_KEY);
  } catch {
    /* ignore */
  }
}

export function isVaultSessionUnlocked(): boolean {
  try {
    return sessionStorage.getItem(SESSION_UNLOCK_KEY) === "1";
  } catch {
    return false;
  }
}

export function clearVaultPassword() {
  localStorage.removeItem(HASH_KEY);
  localStorage.removeItem(SALT_KEY);
  clearFailState();
  clearVaultSessionUnlocked();
}

/** Require TOTP after password when unlocking (uses same local TOTP setup as account). */
export function setVaultRequireTotp(on: boolean) {
  try {
    localStorage.setItem(TOTP_REQUIRED_KEY, on ? "1" : "0");
  } catch {
    /* ignore */
  }
}

export function getVaultRequireTotp(): boolean {
  try {
    return localStorage.getItem(TOTP_REQUIRED_KEY) === "1";
  } catch {
    return false;
  }
}

/** Timed unlock: return timestamp ms when auto-relock should fire. */
export function timedUnlockUntil(minutes: number): number {
  const m = Math.max(1, Math.min(24 * 60, minutes));
  return Date.now() + m * 60_000;
}

export function isTimedUnlockExpired(unlockUntil?: number | null): boolean {
  if (unlockUntil == null) return false;
  return Date.now() >= unlockUntil;
}
