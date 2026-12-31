/**
 * Local DEV only: skip AppShell login wall for a short window so UI can be fixed
 * without signing in. Auto-expires; production builds never activate.
 *
 * 临时用法：关约 30 分钟 → 到期自动恢复，勿提交长期打开。
 */
const UNTIL_KEY = "mgpt.dev.authBypassUntil";
/** Bump version when用户要求「再开门」，让过期会话能重新起算 */
const STARTED_KEY = "mgpt.dev.authBypassStarted.v5";
/** 本次「开门 30 分钟」只续一次，避免每页刷新都重置；改颜色要再开门就 bump 后缀 */
const BOOT_RENEW_KEY = "mgpt.dev.authBypassBootRenew.20260826-theme30m";
const WINDOW_MS = 30 * 60 * 1000;

function isDev(): boolean {
  try {
    return Boolean(import.meta.env?.DEV);
  } catch {
    return false;
  }
}

/** Force a fresh 30-minute window (DEV only). */
export function renewDevAuthBypass(): number | null {
  if (!isDev()) return null;
  if (typeof sessionStorage === "undefined") return null;
  try {
    const until = Date.now() + WINDOW_MS;
    sessionStorage.setItem(UNTIL_KEY, String(until));
    sessionStorage.setItem(STARTED_KEY, "1");
    return until;
  } catch {
    return null;
  }
}

/** Start or read the bypass deadline (ms epoch). Null when inactive / non-dev. */
export function ensureDevAuthBypass(): number | null {
  if (!isDev()) return null;
  if (typeof sessionStorage === "undefined") return null;
  try {
    // 用户点名「开门 30 分钟」：本标签页只强制续一次
    if (!sessionStorage.getItem(BOOT_RENEW_KEY)) {
      sessionStorage.setItem(BOOT_RENEW_KEY, "1");
      return renewDevAuthBypass();
    }
    const now = Date.now();
    const existing = Number(sessionStorage.getItem(UNTIL_KEY) || 0);
    if (existing > now) return existing;
    if (sessionStorage.getItem(STARTED_KEY) === "1") return null;
    return renewDevAuthBypass();
  } catch {
    return null;
  }
}

export function isDevAuthBypassActive(): boolean {
  if (!isDev()) return false;
  if (typeof sessionStorage === "undefined") return false;
  try {
    const until = Number(sessionStorage.getItem(UNTIL_KEY) || 0);
    return until > Date.now();
  } catch {
    return false;
  }
}

/** Remaining minutes (ceil), or 0. */
export function devAuthBypassMinutesLeft(): number {
  if (!isDevAuthBypassActive()) return 0;
  try {
    const until = Number(sessionStorage.getItem(UNTIL_KEY) || 0);
    return Math.max(0, Math.ceil((until - Date.now()) / 60_000));
  } catch {
    return 0;
  }
}

/** Force end early (optional). */
export function clearDevAuthBypass(): void {
  if (typeof sessionStorage === "undefined") return;
  try {
    sessionStorage.removeItem(UNTIL_KEY);
    sessionStorage.setItem(STARTED_KEY, "1");
  } catch {
    /* ignore */
  }
}

