/**
 * Admin console can run on a dedicated host so it is not tangled with the
 * public workbench auth / onboarding / 2FA product gates.
 *
 * Hosts come from site-config (env-overridable) — never only one hard disk path.
 */

import {
  ADMIN_PUBLIC_HOSTS,
  PUBLIC_HTTPS,
  STUDIO_HOST,
  WORKBENCH_HOST,
} from "./site-config";

export { ADMIN_PUBLIC_HOSTS };

export function getHostname(): string {
  if (typeof window === "undefined") return "";
  return window.location.hostname.toLowerCase();
}

/** True when this origin is the dedicated admin console host. */
export function isAdminConsoleHost(hostname = getHostname()): boolean {
  if (!hostname) return false;
  if ((ADMIN_PUBLIC_HOSTS as readonly string[]).includes(hostname)) return true;
  // Local aliases: studio.localtest.me etc.
  if (hostname.startsWith("studio.") || hostname.startsWith("admin.")) return true;
  return false;
}

/** Prefer absolute studio URL in production; relative /admin on localhost. */
export function adminConsoleUrl(path = "/admin"): string {
  const p = path.startsWith("/") ? path : `/${path}`;
  if (typeof window === "undefined") return p;
  const host = getHostname();
  if (host === "localhost" || host === "127.0.0.1") {
    return `${window.location.origin}${p}`;
  }
  // Same deploy, dedicated host
  if (isAdminConsoleHost(host) || !STUDIO_HOST) return p;
  const proto = window.location.protocol === "http:" ? "http:" : "https:";
  return `${proto}//${STUDIO_HOST}${p}`;
}

export function workbenchUrl(path = "/"): string {
  const p = path.startsWith("/") ? path : `/${path}`;
  if (typeof window === "undefined") return p;
  const host = getHostname();
  if (host === "localhost" || host === "127.0.0.1") {
    return `${window.location.origin}${p === "/admin" ? "/" : p}`;
  }
  if (isAdminConsoleHost(host) && WORKBENCH_HOST) {
    const proto = window.location.protocol === "http:" ? "http:" : "https:";
    return `${proto}//${WORKBENCH_HOST}${p === "/admin" ? "/" : p}`;
  }
  return p;
}

/** For docs / settings UI */
export function publicSiteUrls() {
  return PUBLIC_HTTPS;
}
