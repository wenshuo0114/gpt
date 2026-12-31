import {
  CONTACT_BETA_LOCK_DETAIL,
  CONTACT_BETA_SURFACE_ONLY,
} from "./feature-gates";

const ALLOWED_PREFIXES = ["/contact", "/auth", "/terms", "/admin"] as const;

/** 生产构建 + 闸门开 → 现网只留联系人面；开发服全开。 */
export function isContactBetaSurfaceOnly(): boolean {
  try {
    if (import.meta.env?.DEV) return false;
  } catch {
    /* SSR / non-Vite */
  }
  return CONTACT_BETA_SURFACE_ONLY;
}

export function isContactBetaAllowedPath(pathname: string, opts?: { isAdmin?: boolean }): boolean {
  if (!isContactBetaSurfaceOnly()) return true;
  if (opts?.isAdmin) return true;
  const p = (pathname || "/").split("?")[0] || "/";
  if (p === "/") return false;
  return ALLOWED_PREFIXES.some((prefix) => p === prefix || p.startsWith(`${prefix}/`));
}

export { CONTACT_BETA_LOCK_DETAIL };
