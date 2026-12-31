import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  apiEntitlements,
  apiLogin,
  apiLogout,
  apiMe,
  apiRegister,
  getCurrentUser,
  type Entitlements,
  type User,
} from "./mock-api";
import { UNAUTH_EVENT, getToken } from "./api-client";
import { clearLocalTotpSetup, clearTrust } from "./device-trust";
import { MEMBERSHIP_SYNC_EVENT, requestMembershipSync } from "./membership-sync";
import { PUBLIC_HTTPS } from "./site-config";

type Theme = "system" | "light" | "dark";

export interface BillingNotifyPrefs {
  email: boolean;
  inApp: boolean;
  reminderDays: number; // days before next charge
  receipts: boolean;    // send receipt after successful charge
  failures: boolean;    // alert on failed charge
}

export type ProxyProtocol = "off" | "http" | "https" | "socks5";
export interface ProxyPrefs {
  protocol: ProxyProtocol;
  host: string; // hostname or ip
  port: string; // stored as string, numeric only
}

interface AppState {
  user: User | null;
  /** Convenience boolean: true iff a user session is active. */
  authed: boolean;
  entitlements: Entitlements | null;
  theme: Theme;
  resolvedTheme: "light" | "dark";
  /** Comfort-first scale; default lg is slightly larger for long reading. */
  fontSize: "sm" | "md" | "lg" | "xl";
  /** Body weight preference: regular → bold. */
  fontWeight: "regular" | "medium" | "semibold" | "bold";
  /** Canonical, non-editable production API base. Kept in state for legacy
   *  consumers (footer, diagnostics) that display it. */
  apiEndpoint: string;
  launchAtStartup: boolean;
  billingNotify: BillingNotifyPrefs;
  proxy: ProxyPrefs;

  loginWith: (email: string, password: string, totpCode?: string) => Promise<void>;
  registerWith: (email: string, password: string, name?: string) => Promise<void>;
  signOut: () => Promise<void>;
  refreshEntitlements: () => Promise<void>;
  /** Re-fetch /users/me into store (e.g. isAdmin may have changed server-side). */
  refreshUser: () => Promise<User | null>;
  setTheme: (t: Theme) => void;
  setFontSize: (s: "sm" | "md" | "lg" | "xl") => void;
  setFontWeight: (w: "regular" | "medium" | "semibold" | "bold") => void;
  setLaunchAtStartup: (v: boolean) => void;
  setBillingNotify: (p: Partial<BillingNotifyPrefs>) => void;
  setProxy: (p: Partial<ProxyPrefs>) => void;
}

/** 默认 API 基址 — 由 VITE_PUBLIC_API_HOST 覆盖，勿在业务里再写死域名。 */
export const DEFAULT_API_ENDPOINT = PUBLIC_HTTPS.api;

/** No-op retained for backward compatibility; the app no longer surfaces a
 *  migration toast because there is no user-editable endpoint anymore. */
export function consumeEndpointMigrationNotice(): string | null {
  // Clear any legacy storage on first read so old builds don't linger.
  if (typeof localStorage !== "undefined") {
    try {
      localStorage.removeItem("mgpt.endpoint");
      localStorage.removeItem("mgpt.endpoint.migrated.from");
    } catch {}
  }
  if (typeof sessionStorage !== "undefined") {
    try { sessionStorage.removeItem("mgpt.endpoint.migrated.from"); } catch {}
  }
  return null;
}

const Ctx = createContext<AppState | null>(null);

function readTheme(): Theme {
  if (typeof localStorage === "undefined") return "system";
  return (localStorage.getItem("mgpt.theme") as Theme) || "system";
}
function readFontSize(): "sm" | "md" | "lg" | "xl" {
  if (typeof localStorage === "undefined") return "lg";
  const v = localStorage.getItem("mgpt.fontsize");
  if (v === "sm" || v === "md" || v === "lg" || v === "xl") return v;
  // Previous default was md (15.5px); bump first-time / unknown to lg for comfort.
  return "lg";
}

export type FontWeightPref = "regular" | "medium" | "semibold" | "bold";

const FONT_WEIGHT_CSS: Record<FontWeightPref, string> = {
  regular: "400",
  medium: "500",
  semibold: "600",
  bold: "700",
};

function readFontWeight(): FontWeightPref {
  if (typeof localStorage === "undefined") return "regular";
  const v = localStorage.getItem("mgpt.fontweight");
  if (v === "regular" || v === "medium" || v === "semibold" || v === "bold") return v;
  return "regular";
}

function readProxy(): ProxyPrefs {
  const fallback: ProxyPrefs = { protocol: "off", host: "", port: "" };
  if (typeof localStorage === "undefined") return fallback;
  try {
    const raw = localStorage.getItem("mgpt.proxy");
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<ProxyPrefs>;
    return {
      protocol: (["off", "http", "https", "socks5"] as ProxyProtocol[]).includes(
        parsed.protocol as ProxyProtocol,
      )
        ? (parsed.protocol as ProxyProtocol)
        : "off",
      host: typeof parsed.host === "string" ? parsed.host : "",
      port: typeof parsed.port === "string" ? parsed.port.replace(/\D/g, "").slice(0, 5) : "",
    };
  } catch {
    return fallback;
  }
}

function resolveTheme(t: Theme): "light" | "dark" {
  if (t !== "system") return t;
  if (typeof window === "undefined") return "dark";
  return window.matchMedia?.("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

/** Avoid setUser(fresh) when fields that drive UI/gates are unchanged — stops refresh loops. */
function sameUserSession(a: User | null, b: User | null): boolean {
  if (a === b) return true;
  if (!a || !b) return false;
  return (
    a.id === b.id &&
    a.email === b.email &&
    a.name === b.name &&
    a.tier === b.tier &&
    a.isAdmin === b.isAdmin &&
    a.totpEnabled === b.totpEnabled &&
    a.emailVerified === b.emailVerified &&
    a.isSubAccount === b.isSubAccount &&
    a.parentEmail === b.parentEmail &&
    a.avatar === b.avatar
  );
}

function sameEntitlements(a: Entitlements | null, b: Entitlements | null): boolean {
  if (a === b) return true;
  if (!a || !b) return false;
  return (
    a.tier === b.tier &&
    a.planName === b.planName &&
    a.charsIncluded === b.charsIncluded &&
    a.charsUsed === b.charsUsed &&
    a.charsRemaining === b.charsRemaining &&
    a.renewsAt === b.renewsAt &&
    a.languagesUnlocked === b.languagesUnlocked &&
    a.permanentChars === b.permanentChars &&
    a.instances === b.instances &&
    a.personas === b.personas &&
    a.subAccounts === b.subAccounts &&
    a.dailyMessages === b.dailyMessages &&
    a.inheritedFromParent === b.inheritedFromParent
  );
}

function isAuthPath(): boolean {
  if (typeof window === "undefined") return false;
  const p = window.location.pathname;
  return p === "/auth" || p.startsWith("/auth/");
}

export function AppStoreProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [entitlements, setEntitlements] = useState<Entitlements | null>(null);
  const [theme, setThemeState] = useState<Theme>("system");
  const [resolvedTheme, setResolvedTheme] = useState<"light" | "dark">("dark");
  const [fontSize, setFontSizeState] = useState<"sm" | "md" | "lg" | "xl">("lg");
  const [fontWeight, setFontWeightState] = useState<FontWeightPref>("regular");
  const apiEndpoint = DEFAULT_API_ENDPOINT;
  const [launchAtStartup, setLaunchAtStartupState] = useState<boolean>(true);
  const [billingNotify, setBillingNotifyState] = useState<BillingNotifyPrefs>({
    email: true,
    inApp: true,
    reminderDays: 3,
    receipts: true,
    failures: true,
  });
  const [proxy, setProxyState] = useState<ProxyPrefs>({ protocol: "off", host: "", port: "" });

  // hydrate from localStorage on mount (client only, avoids SSR mismatch)
  useEffect(() => {
    const t = readTheme();
    setThemeState(t);
    setResolvedTheme(resolveTheme(t));
    setFontSizeState(readFontSize());
    setFontWeightState(readFontWeight());
    // apiEndpoint is fixed; drop any legacy stored override.
    if (typeof localStorage !== "undefined") {
      try { localStorage.removeItem("mgpt.endpoint"); } catch {}
    }
    setLaunchAtStartupState(localStorage.getItem("mgpt.startup") !== "0");
    setProxyState(readProxy());
    try {
      const raw = localStorage.getItem("mgpt.billing.notify");
      if (raw) setBillingNotifyState((prev) => ({ ...prev, ...JSON.parse(raw) }));
    } catch {}
    // Restore cached user immediately; then reconcile with server if we still
    // hold an access token. On 401 the api-client emits UNAUTH_EVENT and clears
    // the token, which this store handles below.
    const u = getCurrentUser();
    if (u) setUser(u);
    if (getToken()) {
      apiMe()
        .then((fresh) => {
          setUser((prev) => (sameUserSession(prev, fresh) ? prev : fresh));
          return apiEntitlements(fresh);
        })
        .then((ent) => setEntitlements((prev) => (sameEntitlements(prev, ent) ? prev : ent)))
        .catch(() => {
          /* handled by UNAUTH_EVENT listener */
        });
    }

    const onUnauth = () => {
      setUser(null);
      setEntitlements(null);
    };
    window.addEventListener(UNAUTH_EVENT, onUnauth);

    // Membership sync: focus / visibility / custom event / slow poll.
    // Debounced + skip /auth so Cursor/浏览器切焦点不会狂打 /users/me.
    let syncing = false;
    let lastSyncAt = 0;
    const MIN_GAP_MS = 8_000;
    const syncMembership = async (force = false) => {
      if (!getToken() || syncing) return;
      if (isAuthPath()) return;
      if (typeof document !== "undefined" && document.visibilityState === "hidden") return;
      const now = Date.now();
      if (!force && now - lastSyncAt < MIN_GAP_MS) return;
      syncing = true;
      lastSyncAt = now;
      try {
        const fresh = await apiMe();
        setUser((prev) => (sameUserSession(prev, fresh) ? prev : fresh));
        try {
          const ent = await apiEntitlements(fresh);
          setEntitlements((prev) => (sameEntitlements(prev, ent) ? prev : ent));
        } catch {
          /* ignore */
        }
      } catch {
        /* network / 401 handled elsewhere */
      } finally {
        syncing = false;
      }
    };

    const onVis = () => {
      if (document.visibilityState === "visible") void syncMembership();
    };
    const onFocus = () => {
      void syncMembership();
    };
    const onMembership = () => {
      void syncMembership(true);
    };
    document.addEventListener("visibilitychange", onVis);
    window.addEventListener("focus", onFocus);
    window.addEventListener(MEMBERSHIP_SYNC_EVENT, onMembership);
    // 90s heartbeat（运营改套餐后工作台自动解锁）；隐藏页不跑
    const iv = window.setInterval(() => {
      void syncMembership();
    }, 90_000);

    return () => {
      window.removeEventListener(UNAUTH_EVENT, onUnauth);
      document.removeEventListener("visibilitychange", onVis);
      window.removeEventListener("focus", onFocus);
      window.removeEventListener(MEMBERSHIP_SYNC_EVENT, onMembership);
      window.clearInterval(iv);
    };
  }, []);

  // apply theme to <html>
  useEffect(() => {
    if (typeof document === "undefined") return;
    const root = document.documentElement;
    if (resolvedTheme === "dark") root.classList.add("dark");
    else root.classList.remove("dark");
  }, [resolvedTheme]);

  // font size on root (matches FOUC script in __root.tsx)
  useEffect(() => {
    if (typeof document === "undefined") return;
    // Root rem scale — comfort default lg; slightly larger steps for long reading.
    const size =
      fontSize === "sm"
        ? "15px"
        : fontSize === "md"
          ? "16.5px"
          : fontSize === "xl"
            ? "19.5px"
            : "17.5px";
    document.documentElement.style.fontSize = size;
  }, [fontSize]);

  // font weight on root — drives body + default UI weight
  useEffect(() => {
    if (typeof document === "undefined") return;
    const w = FONT_WEIGHT_CSS[fontWeight] || "400";
    document.documentElement.style.setProperty("--app-font-weight", w);
    // Headings sit one step bolder than body when not already bold preference
    const head =
      fontWeight === "bold"
        ? "800"
        : fontWeight === "semibold"
          ? "700"
          : fontWeight === "medium"
            ? "650"
            : "600";
    document.documentElement.style.setProperty("--app-font-weight-heading", head);
    document.documentElement.dataset.fontWeight = fontWeight;
  }, [fontWeight]);

  // react to system theme changes when following system
  useEffect(() => {
    if (theme !== "system" || typeof window === "undefined") return;
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const handler = () => setResolvedTheme(mq.matches ? "dark" : "light");
    mq.addEventListener?.("change", handler);
    return () => mq.removeEventListener?.("change", handler);
  }, [theme]);

  const userRef = useRef(user);
  userRef.current = user;

  const refreshUser = useCallback(async (): Promise<User | null> => {
    if (!getToken()) {
      const cached = getCurrentUser();
      if (cached) {
        setUser((prev) => (sameUserSession(prev, cached) ? prev : cached));
        try {
          const ent = await apiEntitlements(cached);
          setEntitlements((prev) => (sameEntitlements(prev, ent) ? prev : ent));
        } catch {
          /* fallback */
        }
        return cached;
      }
      return null;
    }
    try {
      const prevTier = userRef.current?.tier;
      const fresh = await apiMe();
      setUser((prev) => (sameUserSession(prev, fresh) ? prev : fresh));
      try {
        const ent = await apiEntitlements(fresh);
        setEntitlements((prev) => (sameEntitlements(prev, ent) ? prev : ent));
        if (fresh.tier && fresh.tier !== prevTier) {
          requestMembershipSync(`tier:${prevTier}->${fresh.tier}`);
        }
      } catch {
        /* ignore entitlements failure */
      }
      return fresh;
    } catch {
      const cached = getCurrentUser();
      if (cached) {
        setUser((prev) => (sameUserSession(prev, cached) ? prev : cached));
        try {
          const ent = await apiEntitlements(cached);
          setEntitlements((prev) => (sameEntitlements(prev, ent) ? prev : ent));
        } catch {
          /* ignore */
        }
      }
      return cached;
    }
  }, []);

  const refreshEntitlements = useCallback(async () => {
    if (!userRef.current && !getToken()) return;
    const ent = await apiEntitlements(userRef.current ?? undefined);
    setEntitlements((prev) => (sameEntitlements(prev, ent) ? prev : ent));
  }, []);

  const value = useMemo<AppState>(
    () => ({
      user,
      authed: !!user,
      entitlements,
      theme,
      resolvedTheme,
      fontSize,
      fontWeight,
      apiEndpoint,
      launchAtStartup,
      billingNotify,
      proxy,
      async loginWith(email, password, totpCode) {
        const u = await apiLogin(email, password, totpCode);
        // Password-only login → drop device trust so TotpSecurityGate will re-prompt
        // (verify mode) when the account already has 2FA. Login forms that submit a
        // 6-digit code re-mark trust themselves after success.
        if (!totpCode?.trim()) {
          clearTrust(u.id);
        }
        setUser(u);
        const ent = await apiEntitlements(u);
        setEntitlements(ent);
      },

      async registerWith(email, password, name) {
        const u = await apiRegister(email, password, name);
        // New accounts must enroll 2FA — clear any stale local flags for this id
        clearTrust(u.id);
        clearLocalTotpSetup(u.id);
        setUser(u);
        const ent = await apiEntitlements(u);
        setEntitlements(ent);
      },
      async signOut() {
        const id = userRef.current?.id;
        await apiLogout();
        if (id) clearTrust(id);
        setUser(null);
        setEntitlements(null);
      },
      refreshEntitlements,
      refreshUser,
      setTheme(t) {
        setThemeState(t);
        setResolvedTheme(resolveTheme(t));
        localStorage.setItem("mgpt.theme", t);
      },
      setFontSize(s) {
        setFontSizeState(s);
        localStorage.setItem("mgpt.fontsize", s);
      },
      setFontWeight(w) {
        setFontWeightState(w);
        localStorage.setItem("mgpt.fontweight", w);
      },
      // No setApiEndpoint: base URL is fixed through site-config.
      setLaunchAtStartup(v) {
        setLaunchAtStartupState(v);
        localStorage.setItem("mgpt.startup", v ? "1" : "0");
      },
      setBillingNotify(p) {
        setBillingNotifyState((prev) => {
          const next = { ...prev, ...p };
          if (typeof next.reminderDays === "number") {
            next.reminderDays = Math.min(14, Math.max(0, Math.round(next.reminderDays)));
          }
          try { localStorage.setItem("mgpt.billing.notify", JSON.stringify(next)); } catch {}
          return next;
        });
      },
      setProxy(p) {
        setProxyState((prev) => {
          const next: ProxyPrefs = { ...prev, ...p };
          // Sanitize: no credentials allowed — strip any "user:pass@" if pasted into host.
          next.host = (next.host || "")
            .trim()
            .replace(/^[a-z0-9+]+:\/\//i, "") // strip scheme
            .replace(/^[^/@\s]+@/, "")         // strip user[:pass]@
            .replace(/\/.*$/, "")               // strip path
            .slice(0, 253);
          next.port = (next.port || "").replace(/\D/g, "").slice(0, 5);
          if (!(["off", "http", "https", "socks5"] as ProxyProtocol[]).includes(next.protocol)) {
            next.protocol = "off";
          }
          try { localStorage.setItem("mgpt.proxy", JSON.stringify(next)); } catch {}
          return next;
        });
      },
    }),
    [
      user,
      entitlements,
      theme,
      resolvedTheme,
      fontSize,
      fontWeight,
      apiEndpoint,
      launchAtStartup,
      billingNotify,
      proxy,
      refreshUser,
      refreshEntitlements,
    ],
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAppStore() {
  const c = useContext(Ctx);
  if (!c) throw new Error("useAppStore must be used within AppStoreProvider");
  return c;
}
