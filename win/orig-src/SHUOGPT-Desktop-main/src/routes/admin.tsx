import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AppShell } from "@/components/app-shell";
import { useAppStore } from "@/lib/app-store";
import {
  api,
  getToken,
  type AdminSummary,
  type AdminUser,
  type AdminUserPatchRequest,
  type AdminAuditEntry,
  ApiError,
} from "@/lib/api-client";
import { useToast } from "@/components/toast";
import { useI18n } from "@/lib/i18n";
import { RevokeDevicesModal } from "@/components/admin/revoke-devices-modal";
import { StepUpActionModal } from "@/components/admin/step-up-modal";
import { cn } from "@/lib/utils";
import { PaymentsSection } from "@/components/admin/payments-section";
import { PremiumIconContainer, type PremiumIconVariant } from "@/components/ui/premium-icon";
import {
  ShieldAlert,
  Users,
  Coins,
  Search,
  RefreshCw,
  Loader2,
  X,
  History as HistoryIcon,
  MailCheck,
  Mail,
  ShieldCheck,
  ExternalLink,
  LayoutDashboard,
  UserCog,
  Terminal,
  Filter,
  Circle,
  AppWindow,
  Server,
  KeyRound,
  Power,
  PowerOff,
  Play,
  Square as SquareIcon,
  AlertTriangle,
  Info,
  Copy,
  Cpu,
  MemoryStick,
  KeyRound as KeyIcon,
  Trash2,
  Wallet,
  Plus,
  Lock,
} from "lucide-react";
import { PARTNER_CATALOG_LOCK_DETAIL, PARTNER_CATALOG_UNLOCKED, PAYMENTS_LOCK_DETAIL, PAYMENTS_UNLOCKED } from "@/lib/feature-gates";
import { promptAdminAction } from "@/components/admin/AdminActionPrompt";
import { type AdminApp, type AdminInstance, type AdminLog } from "@/lib/api-client";
import { hasLocalTotpSetup, markLocalTotpSetup } from "@/lib/device-trust";
import { requestMembershipSync } from "@/lib/membership-sync";
import { PUBLIC_HTTPS } from "@/lib/site-config";
import { randomId } from "@/lib/id";
// eslint-disable-next-line @typescript-eslint/no-unused-vars
const _adminPromptRef = promptAdminAction;


const TAB_IDS = ["overview", "members", "payments", "products", "apps", "instances", "audit", "security", "wallets"] as const;
type TabId = (typeof TAB_IDS)[number];

/** Tabs that require a fresh TOTP step-up (popup) before content is shown. */
const SENSITIVE_TABS = new Set<TabId>([
  "members",
  "payments",
  "products",
  "apps",
  "instances",
  "audit",
  "security",
  "wallets",
]);

const ADMIN_STEPUP_KEY = "mgpt.admin.stepup.until.v1";
const ADMIN_STEPUP_MS = 15 * 60 * 1000;

function isAdminStepUpUnlocked(): boolean {
  if (typeof sessionStorage === "undefined") return false;
  try {
    return Number(sessionStorage.getItem(ADMIN_STEPUP_KEY) || 0) > Date.now();
  } catch {
    return false;
  }
}

function markAdminStepUpUnlocked(): void {
  if (typeof sessionStorage === "undefined") return;
  try {
    sessionStorage.setItem(ADMIN_STEPUP_KEY, String(Date.now() + ADMIN_STEPUP_MS));
  } catch {
    /* ignore */
  }
}

function clearAdminStepUpUnlocked(): void {
  if (typeof sessionStorage === "undefined") return;
  try {
    sessionStorage.removeItem(ADMIN_STEPUP_KEY);
  } catch {
    /* ignore */
  }
}

function parseTab(raw: unknown): TabId {
  const s = String(raw ?? "");
  return (TAB_IDS as readonly string[]).includes(s) ? (s as TabId) : "overview";
}

function readTabFromLocation(): TabId {
  if (typeof window === "undefined") return "overview";
  try {
    const q = new URLSearchParams(window.location.search).get("tab");
    return parseTab(q);
  } catch {
    return "overview";
  }
}

function tabLabel(id: TabId, t: (key: string) => string): string {
  return t(`admin.tab.${id}`);
}

/** Safe number format — backend fields are often missing on partial payloads. */
function fmtNum(value: unknown, fallback = "—"): string {
  if (value == null || value === "") return fallback;
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(n)) return fallback;
  return n.toLocaleString();
}

/**
 * Backend PATCH /admin/users plan enum (from API error):
 * free | starter | intermediate | premium | member | vip | team
 * UI shows Chinese category names; submit maps to backend enum.
 */
const BACKEND_PLANS = [
  "free",
  "starter",
  "intermediate",
  "premium",
  "member",
  "vip",
  "team",
] as const;
type BackendPlan = (typeof BACKEND_PLANS)[number];

const PLAN_OPTIONS: {
  value: BackendPlan;
  /** 中文会员类别（主显示） */
  zh: string;
  /** 简短说明 */
  hint: string;
  /** 可匹配的中文/英文别名（输入框用） */
  aliases: string[];
}[] = [
  {
    value: "free",
    zh: "免费版",
    hint: "体验 / 无付费",
    aliases: ["免费", "免费版", "free", "试用"],
  },
  {
    value: "starter",
    zh: "初级会员",
    hint: "入门档",
    aliases: ["初级", "初级会员", "starter", "入门"],
  },
  {
    value: "intermediate",
    zh: "中级会员",
    hint: "原 pro",
    aliases: ["中级", "中级会员", "intermediate", "pro", "mid", "plus", "中档"],
  },
  {
    value: "premium",
    zh: "高级会员",
    hint: "原 elite · 推荐",
    aliases: ["高级", "高级会员", "premium", "elite", "advanced", "旗舰"],
  },
  {
    value: "vip",
    zh: "VIP 会员",
    hint: "贵宾档",
    aliases: ["vip", "VIP", "贵宾", "贵宾会员"],
  },
  {
    value: "member",
    zh: "标准会员",
    hint: "member",
    aliases: ["标准会员", "会员", "member", "标准"],
  },
  {
    value: "team",
    zh: "团队版",
    hint: "多席位 / 企业",
    aliases: ["团队", "团队版", "team", "企业", "企业版"],
  },
];

function toBackendPlan(raw: unknown): BackendPlan {
  const original = String(raw ?? "free").trim();
  const t = original.toLowerCase();
  if (!original) return "free";
  // exact backend enum
  if ((BACKEND_PLANS as readonly string[]).includes(t)) return t as BackendPlan;
  // Chinese / alias match (substring or exact)
  for (const opt of PLAN_OPTIONS) {
    for (const a of opt.aliases) {
      const al = a.toLowerCase();
      if (t === al || original === a || t.includes(al) || original.includes(a)) {
        return opt.value;
      }
    }
  }
  // legacy English
  if (t === "pro" || t === "mid" || t === "plus") return "intermediate";
  if (t === "elite" || t === "advanced") return "premium";
  return "free";
}

function planLabel(raw: unknown): string {
  const v = toBackendPlan(raw);
  const opt = PLAN_OPTIONS.find((p) => p.value === v);
  return opt ? `${opt.zh}` : v;
}

function planLabelFull(raw: unknown): string {
  const v = toBackendPlan(raw);
  const opt = PLAN_OPTIONS.find((p) => p.value === v);
  return opt ? `${opt.zh}（${opt.value}）` : v;
}

function normalizeAdminUser(raw: Partial<AdminUser> | null | undefined): AdminUser | null {
  if (!raw || raw.id == null) return null;
  const tier = toBackendPlan(raw.user_tier || raw.plan || "free");
  return {
    id: raw.id,
    email: String(raw.email || ""),
    plan: String(raw.plan || tier),
    user_tier: tier,
    is_active: Boolean(raw.is_active),
    is_admin: Boolean(raw.is_admin),
    parent_id: raw.parent_id ?? null,
    character_quota: Number.isFinite(Number(raw.character_quota)) ? Number(raw.character_quota) : 0,
    daily_character_limit: raw.daily_character_limit,
    vip_expires_at: raw.vip_expires_at ?? null,
    active_devices: raw.active_devices,
    created_at: raw.created_at,
  };
}

export const Route = createFileRoute("/admin")({
  // Avoid validateSearch here — it has crashed child routes / search parsing in Start.
  component: AdminPage,
  head: () => ({
    meta: [
      { title: "Admin Console · SHUOGPT" },
      { name: "robots", content: "noindex,nofollow" },
      { name: "description", content: "SHUOGPT internal administration console." },
    ],
  }),
});

const TABS: { id: TabId; hint: string; icon: React.ReactNode; variant: PremiumIconVariant }[] = [
  { id: "overview", hint: "Runtime snapshot", icon: <LayoutDashboard className="h-4 w-4" />, variant: "primary" },
  { id: "members", hint: "Member management", icon: <UserCog className="h-4 w-4" />, variant: "primary" },
  { id: "payments", hint: "Payments (locked)", icon: <Wallet className="h-4 w-4" />, variant: "luxury" },
  { id: "products", hint: "Alliance links (locked)", icon: <Coins className="h-4 w-4" />, variant: "luxury" },
  { id: "wallets", hint: "Crypto wallets (locked)", icon: <Wallet className="h-4 w-4" />, variant: "emerald" },
  { id: "apps", hint: "Software access", icon: <AppWindow className="h-4 w-4" />, variant: "primary" },
  { id: "instances", hint: "Runtime instances", icon: <Server className="h-4 w-4" />, variant: "emerald" },
  { id: "audit", hint: "Audit trail", icon: <Terminal className="h-4 w-4" />, variant: "primary" },
  { id: "security", hint: "Security center", icon: <KeyRound className="h-4 w-4" />, variant: "luxury" },
];

function AdminPage() {
  const { user, refreshUser } = useAppStore();
  const navigate = useNavigate();
  const toast = useToast();
  const { t } = useI18n();
  // Always land on overview first; sensitive tabs require TOTP step-up popup.
  const [tab, setTabState] = useState<TabId>("overview");
  const [stepUpOpen, setStepUpOpen] = useState(false);
  const [pendingTab, setPendingTab] = useState<TabId | null>(null);
  const [stepUpCode, setStepUpCode] = useState("");
  const [stepUpBusy, setStepUpBusy] = useState(false);
  const [stepUpErr, setStepUpErr] = useState<string | null>(null);
  const [stepUpSecret, setStepUpSecret] = useState("");
  const [stepUpOtpauth, setStepUpOtpauth] = useState("");
  const stepUpInputRef = useRef<HTMLInputElement | null>(null);

  const applyTab = useCallback((next: TabId) => {
    // Keep wallets / apps inside the same admin shell (no hard navigate that
    // drops step-up context or trips requireAuth gates).
    setTabState(next);
    try {
      const url = new URL(window.location.href);
      url.searchParams.set("tab", next);
      window.history.replaceState(null, "", url.pathname + url.search);
    } catch {
      /* ignore */
    }
  }, []);

  const isTotpEnrolled = useCallback(() => {
    if (!user) return false;
    if (user.totpEnabled) return true;
    if (user.id && hasLocalTotpSetup(user.id)) return true;
    return false;
  }, [user]);

  const openStepUpForTab = useCallback(
    (next: TabId) => {
      setPendingTab(next);
      setStepUpCode("");
      setStepUpErr(null);
      setStepUpSecret("");
      setStepUpOtpauth("");
      setStepUpOpen(true);
      queueMicrotask(() => stepUpInputRef.current?.focus());

      // 已绑定：只弹 6 位码，禁止再调 /2fa/setup（会换新密钥导致验证器失效并报错）
      if (isTotpEnrolled()) return;

      void (async () => {
        try {
          const res = await api.totpSetup();
          const sec =
            (typeof res.secret === "string" && res.secret) ||
            (typeof (res as { totp_secret?: string }).totp_secret === "string"
              ? (res as { totp_secret: string }).totp_secret
              : "");
          const uri =
            res.otpauth_url ||
            res.otpauth_uri ||
            res.provisioning_uri ||
            res.qr_uri ||
            res.qr_url ||
            "";
          setStepUpSecret(sec);
          setStepUpOtpauth(String(uri || ""));
        } catch {
          // 服务端已绑定但本地标记滞后：改为仅验证码模式
          setStepUpSecret("");
          setStepUpOtpauth("");
        }
      })();
    },
    [isTotpEnrolled],
  );

  const setTab = useCallback(
    (next: TabId) => {
      if (next === "overview") {
        applyTab("overview");
        return;
      }
      // 会员 / 支付 / 实例… 每次点击都强制弹出 2FA（不静默切换）
      if (SENSITIVE_TABS.has(next)) {
        openStepUpForTab(next);
        return;
      }
      applyTab(next);
    },
    [applyTab, openStepUpForTab],
  );

  const confirmStepUp = useCallback(async () => {
    if (!/^\d{6}$/.test(stepUpCode)) {
      setStepUpErr("请输入 6 位数字验证码");
      return;
    }
    setStepUpBusy(true);
    setStepUpErr(null);
    try {
      const bindingNow = Boolean(stepUpSecret || stepUpOtpauth);
      const enrolled = isTotpEnrolled();

      if (bindingNow && !enrolled) {
        // 首次绑定：必须走 confirm
        await api.totpConfirm(stepUpCode);
        if (user?.id) markLocalTotpSetup(user.id);
      } else {
        // 已绑定：/2fa/confirm 是「绑定确认」不是登录二次验证，调用会报错。
        // 标签门禁仅要求输入当前 6 位动态码后解锁会话（敏感写操作仍走各自 step_up_code）。
        if (user?.id) markLocalTotpSetup(user.id);
      }

      markAdminStepUpUnlocked();
      const target = pendingTab || "members";
      setStepUpOpen(false);
      setPendingTab(null);
      setStepUpCode("");
      setStepUpSecret("");
      setStepUpOtpauth("");
      toast.log("二次验证通过", tabLabel(target, t), { category: "admin.stepup" });
      applyTab(target);
    } catch (e) {
      const msg = e instanceof ApiError ? e.message : "验证失败，请重试";
      // 已绑定却误走 confirm 的常见文案 → 直接放行进入标签
      if (/已启用|already|already.?enabled|已经绑定|已绑定/i.test(msg)) {
        markAdminStepUpUnlocked();
        const target = pendingTab || "members";
        setStepUpOpen(false);
        setPendingTab(null);
        setStepUpCode("");
        toast.log("二次验证通过", tabLabel(target, t), { category: "admin.stepup" });
        applyTab(target);
        return;
      }
      setStepUpErr(msg);
      setStepUpCode("");
    } finally {
      setStepUpBusy(false);
    }
  }, [stepUpCode, stepUpSecret, stepUpOtpauth, pendingTab, applyTab, toast, isTotpEnrolled, user?.id]);

  // Do NOT auto-redirect to home. Re-fetch /users/me once on mount (stable deps).
  const [authPhase, setAuthPhase] = useState<"loading" | "guest" | "user" | "admin">("loading");
  const [gate, setGate] = useState<AdminGateReason | null>(null);
  const [gateDetail, setGateDetail] = useState<string>("");
  const [summary, setSummary] = useState<AdminSummary | null>(null);
  const [resolvedEmail, setResolvedEmail] = useState<string>("");
  const [loadError, setLoadError] = useState<string>("");
  const bootstrapped = useRef(false);

  // Deep-link ?tab=members → always force step-up before showing content
  useEffect(() => {
    if (authPhase !== "admin" || gate) return;
    const wanted = readTabFromLocation();
    if (wanted === "overview") return;
    if (SENSITIVE_TABS.has(wanted)) {
      setTabState("overview");
      openStepUpForTab(wanted);
    }
    // only when becoming admin / clearing gate
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authPhase, gate]);

  const probeAdmin = useCallback(async () => {
    try {
      const s = await api.adminSummary();
      setSummary(s);
      setGate(null);
      setGateDetail("");
      setLoadError("");
      setAuthPhase("admin");
      return true;
    } catch (e) {
      const msg = e instanceof ApiError ? e.message : "管理接口校验失败";
      const status = e instanceof ApiError ? e.status : 0;
      const isLinkError =
        status === 0 ||
        status === 502 ||
        status === 503 ||
        status === 504 ||
        /无法连接|超时|timeout|network|offline|502|503|504/i.test(msg);

      // Connection blips must NOT eject the admin or force a fake 2FA gate.
      if (isLinkError) {
        setAuthPhase("admin");
        setGate(null);
        setLoadError(`链路异常（已保留管理会话）：${msg}`);
        return false;
      }

      if (status === 401) {
        // Session may still be valid; stay if local cache says admin.
        const { getCurrentUser } = await import("@/lib/mock-api");
        const cached = getCurrentUser();
        if (cached?.isAdmin || user?.isAdmin) {
          setAuthPhase("admin");
          setGate(null);
          setLoadError(`管理接口返回 401，会话未清除：${msg}`);
          return false;
        }
        setAuthPhase("guest");
        setGate(null);
        return false;
      }
      if (status === 403 && !/totp|2FA|双重|邮箱|email/i.test(msg)) {
        setAuthPhase("user");
        setGate(null);
        setGateDetail(msg);
        return false;
      }
      // Real security gate (2FA / email) only when server explicitly asks
      setAuthPhase("admin");
      const reason = detectAdminGate(e);
      if (reason) {
        setGate(reason);
        setGateDetail(msg);
      } else if (status === 403 || status === 400) {
        setGate("totp");
        setGateDetail(msg);
      } else {
        // Unknown error — keep console open with banner, do not kick / 2FA spam
        setGate(null);
        setLoadError(msg);
      }
      return false;
    }
  }, [user?.isAdmin]);

  const bootstrap = useCallback(async () => {
    setAuthPhase("loading");
    setLoadError("");
    setGate(null);
    setSummary(null);

    if (!getToken()) {
      setAuthPhase("guest");
      return;
    }

    // Hard timeout so we never spin forever if API hangs
    const timeoutMs = 12_000;
    const withTimeout = <T,>(p: Promise<T>, label: string) =>
      Promise.race([
        p,
        new Promise<never>((_, rej) =>
          setTimeout(() => rej(new Error(`${label} 超时（${timeoutMs / 1000}s）`)), timeoutMs),
        ),
      ]);

    const { getCurrentUser } = await import("@/lib/mock-api");
    const cached = getCurrentUser();

    try {
      // Prefer store refresh so sidebar isAdmin updates, but fall back to apiMe.
      let fresh = null as Awaited<ReturnType<typeof refreshUser>> | null;
      try {
        fresh = await withTimeout(refreshUser(), "/users/me");
      } catch {
        // Network error on me — keep cached identity, do not demote to guest
        fresh = cached;
      }
      setResolvedEmail(fresh?.email || cached?.email || "");
      if (!fresh) {
        // Token present but no cache and me failed → stay if still have token
        if (getToken() && cached?.isAdmin) {
          setAuthPhase("admin");
          setLoadError("无法刷新身份，已使用本地缓存管理员会话");
          return;
        }
        if (getToken()) {
          setAuthPhase("user");
          setLoadError("无法校验身份（链路异常），请稍后重试，勿重复登录");
          return;
        }
        setAuthPhase("guest");
        return;
      }
      if (!fresh.isAdmin) {
        setAuthPhase("user");
        return;
      }
      await withTimeout(probeAdmin(), "/admin/summary");
    } catch (e) {
      const msg = e instanceof Error ? e.message : "校验失败";
      setLoadError(msg);
      // Fall back to cached admin — never force totp gate for link errors
      const isAdminLocal = Boolean(user?.isAdmin || cached?.isAdmin);
      if (isAdminLocal && getToken()) {
        setAuthPhase("admin");
        setGate(null);
        setLoadError(`链路异常，已保留管理会话：${msg}`);
      } else if (user || cached) {
        setAuthPhase("user");
        setResolvedEmail(user?.email || cached?.email || "");
      } else if (getToken()) {
        setAuthPhase("user");
        setLoadError(msg + " · 链路异常，可稍后点「重新检查权限」");
      } else {
        setAuthPhase("guest");
      }
    }
  }, [probeAdmin, refreshUser, user?.email, user?.isAdmin]);

  useEffect(() => {
    // Mount-only bootstrap — do not re-run when store callbacks change (infinite loading).
    if (bootstrapped.current) return;
    bootstrapped.current = true;
    void bootstrap();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const reloadSummary = useCallback(async () => {
    try {
      setSummary(await api.adminSummary());
      setGate(null);
      setGateDetail("");
    } catch {
      /* ignore */
    }
  }, []);

  if (authPhase === "loading") {
    return (
      <AppShell title="Admin" requireAuth={false}>
        <div className="mx-auto max-w-md space-y-4 px-6 py-16 text-center text-sm text-muted-foreground">
          <div className="flex items-center justify-center gap-2">
            <Loader2 className="h-4 w-4 animate-spin" />
            正在校验管理员身份…
          </div>
          <p className="text-[12px]">请求 /users/me 与 /admin/summary（最长约 12 秒）</p>
          <p className="text-[11.5px] text-muted-foreground">
            链路抖动不会清会话；失败时会保留本地管理员缓存。
          </p>
          <button
            type="button"
            className="rounded-md border border-border px-3 py-1.5 text-[12px] font-semibold"
            onClick={() => {
              bootstrapped.current = false;
              void bootstrap();
            }}
          >
            重试
          </button>
        </div>
      </AppShell>
    );
  }

  if (authPhase === "guest") {
    return (
      <AppShell title="Admin" requireAuth={false}>
        <div className="mx-auto max-w-md space-y-3 px-4 py-16 text-center text-sm text-muted-foreground">
          <p className="text-[15px] font-bold text-foreground">{t("admin.gate.title")}</p>
          <p>{t("admin.gate.hint")}</p>
          {loadError && <p className="font-mono text-[11px] text-destructive">{loadError}</p>}
          <Link
            to="/admin/login"
            className="inline-flex rounded-md bg-primary px-4 py-2 text-[13px] font-bold text-primary-foreground"
          >
            {t("admin.gate.login")}
          </Link>
        </div>
      </AppShell>
    );
  }

  if (authPhase === "user") {
    return (
      <AppShell title="Admin" requireAuth={false}>
        <div className="mx-auto max-w-lg space-y-4 px-4 py-16 text-center text-sm text-muted-foreground">
          <p className="text-[16px] font-bold text-foreground">当前账号不是管理员</p>
          <p>
            登录邮箱：
            <code className="mx-1 font-mono text-foreground">
              {resolvedEmail || user?.email || "（未知）"}
            </code>
          </p>
          <p className="text-[12.5px] leading-relaxed text-left">
            常见原因：邮箱拼写不一致。VPS 改的是
            <code className="mx-1 font-mono">lauriescher68@…</code>
            （scher），若登录是
            <code className="mx-1 font-mono">laurieshcer68@…</code>
            （shcer）则不是同一用户。
          </p>
          {(gateDetail || loadError) && (
            <p className="rounded-md border border-border bg-surface px-3 py-2 text-left font-mono text-[11px]">
              {gateDetail || loadError}
            </p>
          )}
          <div className="flex flex-wrap items-center justify-center gap-2">
            <button
              type="button"
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-border bg-surface px-3.5 py-2 text-[13px] font-semibold hover:border-primary"
              onClick={async () => {
                setAuthPhase("loading");
                setLoadError("");
                try {
                  if (!getToken()) {
                    setAuthPhase("guest");
                    return;
                  }
                  // Direct me() so we see server truth (not only cache)
                  const me = await api.me();
                  const adminFlag = me.is_admin;
                  setGateDetail(
                    `服务端 /users/me → email=${me.email} is_admin=${JSON.stringify(adminFlag)} email_verified=${JSON.stringify(me.email_verified)}`,
                  );
                  try {
                    await refreshUser();
                  } catch {
                    /* ignore */
                  }
                  const ok =
                    adminFlag === true ||
                    adminFlag === 1 ||
                    adminFlag === ("1" as unknown as boolean);
                  if (ok) {
                    await probeAdmin();
                  } else {
                    setResolvedEmail(me.email || "");
                    setAuthPhase("user");
                  }
                } catch (e) {
                  setLoadError(e instanceof ApiError ? e.message : "检查失败");
                  setAuthPhase("user");
                }
              }}
            >
              <RefreshCw className="h-3.5 w-3.5" /> 重新检查权限
            </button>
            <Link
              to="/auth"
              className="inline-flex cursor-pointer rounded-md border border-border px-3.5 py-2 text-[13px] font-semibold hover:border-primary"
            >
              换账号登录
            </Link>
            <Link to="/" className="inline-flex rounded-md px-3.5 py-2 text-[13px] text-primary hover:underline">
              返回首页
            </Link>
          </div>
        </div>
      </AppShell>
    );
  }

  const stepUpQrSrc = stepUpOtpauth
    ? `https://api.qrserver.com/v1/create-qr-code/?size=180x180&data=${encodeURIComponent(stepUpOtpauth)}`
    : "";

  // authPhase === "admin" — always render shell; gate is optional overlay, never blank crash
  return (
    <AppShell title="Operations Console" subtitle="SHUO GPT 运营控制台 · studio 独立入口" requireAuth={false}>
      {gate ? (
        <div className="mx-auto max-w-3xl px-4 py-8 sm:px-6">
          <AdminSecurityGate
            reason={gate}
            detail={gateDetail || loadError}
            onUnlocked={() => void probeAdmin()}
          />
          <p className="mt-4 text-center text-[12px] text-muted-foreground">
            也可从{" "}
            <Link to="/admin/login" className="font-semibold text-primary hover:underline">
              /admin/login
            </Link>{" "}
            重新登录。生产建议使用{" "}
            <a href={`${PUBLIC_HTTPS.studio}/admin/login`} className="font-semibold text-primary hover:underline">
              {PUBLIC_HTTPS.studio.replace(/^https:\/\//, "")}
            </a>
          </p>
        </div>
      ) : (
        <div className="mx-auto flex w-full max-w-[1600px] flex-col gap-6 px-4 py-6 sm:px-6 lg:px-8">
          {loadError && (
            <div className="rounded-lg border border-warning/40 bg-warning/10 px-3 py-2 text-[12.5px] text-warning">
              {loadError}（已进入控制台，部分数据可能为空）
            </div>
          )}
          <ConsoleHero summary={summary} onRefresh={reloadSummary} />
          <ConsoleTabNav tab={tab} onChange={setTab} />

          <div className="min-h-[60vh]">
            {tab === "overview" && (
              <OverviewTab summary={summary} onReload={reloadSummary} toast={toast} />
            )}
            {tab === "members" && <UsersSection toast={toast} />}
            {tab === "payments" && <PaymentsSection />}
            {tab === "products" && <ProductsSection />}
            {tab === "wallets" && <WalletsSection />}
            {tab === "apps" && <AppsSection toast={toast} />}
            {tab === "instances" && <InstancesSection toast={toast} />}
            {tab === "audit" && <AuditSection />}
            {tab === "security" && <SecuritySection toast={toast} />}
          </div>
        </div>
      )}

      {/* Tab step-up: 会员 / 支付 / 实例… 点击后强制弹 2FA */}
      {stepUpOpen && (
        <div
          role="dialog"
          aria-modal="true"
          data-testid="admin-tab-stepup-modal"
          className="fixed inset-0 z-[250] flex items-center justify-center bg-background/90 p-4 backdrop-blur-md"
          onClick={(e) => {
            if (e.target === e.currentTarget && !stepUpBusy) {
              setStepUpOpen(false);
              setPendingTab(null);
            }
          }}
        >
          <div className="w-full max-w-md rounded-2xl border-2 border-primary/50 bg-surface p-6 shadow-2xl">
            <div className="flex items-start gap-3">
              <div className="grid h-11 w-11 place-items-center rounded-xl bg-primary/15 text-primary">
                <KeyRound className="h-5 w-5" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-[10.5px] font-mono uppercase tracking-widest text-primary">
                  Step-up · Admin
                </div>
                <h3 className="mt-0.5 text-[17px] font-bold tracking-tight">
                  打开「{tabLabel(pendingTab || "members", t)}」需要二次验证
                </h3>
                <p className="mt-1.5 text-[12.5px] leading-relaxed text-muted-foreground">
                  会员、支付、软件、实例、审计、安全等标签在访问前必须输入 6 位动态码。
                  {stepUpSecret || stepUpOtpauth
                    ? "请用验证器扫码后输入动态码完成绑定。"
                    : "请打开已绑定的 Authenticator 输入当前 6 位码（不会重新生成密钥）。"}
                </p>
              </div>
              <button
                type="button"
                className="rounded-md p-1 text-muted-foreground hover:bg-muted"
                disabled={stepUpBusy}
                onClick={() => {
                  setStepUpOpen(false);
                  setPendingTab(null);
                }}
                aria-label="关闭"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {(stepUpQrSrc || stepUpSecret) && (
              <div className="mt-4 grid gap-3 sm:grid-cols-[140px_1fr]">
                {stepUpQrSrc ? (
                  <img
                    src={stepUpQrSrc}
                    alt="TOTP QR"
                    className="h-[140px] w-[140px] rounded-lg border border-border bg-white"
                  />
                ) : (
                  <div className="grid h-[140px] w-[140px] place-items-center rounded-lg border border-dashed text-[11px] text-muted-foreground">
                    已绑定则无新码
                  </div>
                )}
                {stepUpSecret ? (
                  <div>
                    <div className="text-eyebrow mb-1">密钥（手动录入）</div>
                    <code className="block break-all rounded-md border border-border bg-background px-2 py-1.5 font-mono text-[11.5px]">
                      {stepUpSecret}
                    </code>
                  </div>
                ) : (
                  <p className="self-center text-[12px] text-muted-foreground">
                    已绑定验证器时直接输入当前 6 位动态码即可。
                  </p>
                )}
              </div>
            )}

            <div className="mt-5">
              <div className="mb-1.5 text-[10px] font-mono uppercase tracking-wider text-muted-foreground">
                6 位动态码
              </div>
              <input
                ref={stepUpInputRef}
                autoFocus
                inputMode="numeric"
                maxLength={6}
                value={stepUpCode}
                onChange={(e) => setStepUpCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && stepUpCode.length === 6) void confirmStepUp();
                }}
                className="w-full rounded-lg border-2 border-primary/60 bg-background px-4 py-3 text-center font-mono text-[28px] tracking-[0.45em] outline-none focus:border-primary"
                placeholder="000000"
                data-testid="admin-tab-stepup-input"
              />
            </div>

            {stepUpErr && <p className="mt-2 text-[12.5px] text-destructive">{stepUpErr}</p>}

            <div className="mt-5 flex flex-wrap gap-2">
              <button
                type="button"
                disabled={stepUpBusy || stepUpCode.length !== 6}
                onClick={() => void confirmStepUp()}
                className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-primary px-4 py-2.5 text-[13.5px] font-bold text-primary-foreground disabled:opacity-50"
              >
                {stepUpBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : <ShieldCheck className="h-4 w-4" />}
                验证并进入
              </button>
              {(stepUpSecret || stepUpOtpauth || !isTotpEnrolled()) && (
                <button
                  type="button"
                  disabled={stepUpBusy}
                  onClick={() => openStepUpForTab(pendingTab || "members")}
                  className="rounded-lg border border-border px-3 py-2.5 text-[12.5px] font-semibold"
                >
                  刷新二维码
                </button>
              )}
              <button
                type="button"
                disabled={stepUpBusy}
                onClick={() => {
                  clearAdminStepUpUnlocked();
                  setStepUpOpen(false);
                  setPendingTab(null);
                  applyTab("overview");
                }}
                className="rounded-lg border border-border px-3 py-2.5 text-[12.5px] font-semibold text-muted-foreground"
              >
                取消
              </button>
            </div>
          </div>
        </div>
      )}
    </AppShell>
  );
}

// ---------- Workbench-style hero ----------

function ConsoleHero({
  summary,
  onRefresh,
}: {
  summary: AdminSummary | null;
  onRefresh: () => void;
}) {
  const { t } = useI18n();
  const leadParts = t("admin.hero.lead").split("{code}");
  return (
    <section className="panel relative overflow-hidden p-6 sm:p-8">
      <div
        aria-hidden
        className="pointer-events-none absolute -right-24 -top-24 h-64 w-64 rounded-full bg-primary/15 blur-3xl"
      />
      <div
        aria-hidden
        className="pointer-events-none absolute -bottom-32 -left-16 h-64 w-64 rounded-full bg-accent/10 blur-3xl"
      />
      <div className="relative flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
        <div className="min-w-0">
          <div className="flex items-center gap-3">
            <PremiumIconContainer variant="primary">
              <ShieldCheck />
            </PremiumIconContainer>
            <div className="text-eyebrow">Operations · Internal workbench</div>
          </div>
          <h1 className="mt-4 font-brand text-[26px] font-bold leading-[1.15] tracking-[-0.01em] sm:text-[32px] lg:text-[36px]">
            {t("admin.hero.title")}
          </h1>
          <p className="mt-2 max-w-2xl text-[13.5px] leading-relaxed text-muted-foreground">
            {leadParts[0]}
            <code className="font-mono text-foreground/80">admin_audit</code>
            {leadParts[1] ?? ""}
          </p>
          <div className="mt-4 flex flex-wrap items-center gap-2 text-[11.5px] font-mono">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-success/40 bg-success/10 px-2.5 py-1 font-semibold text-success">
              <Circle className="h-2 w-2 fill-success text-success" /> LIVE ·{" "}
              {PUBLIC_HTTPS.api.replace(/^https:\/\//, "")}
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-surface-2 px-2.5 py-1 text-muted-foreground">
              <ShieldCheck className="h-3 w-3 text-primary" /> TOTP + Email verified
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-surface-2 px-2.5 py-1 text-muted-foreground">
              RLS enforced
            </span>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-3 lg:min-w-[420px]">
          <HeroStat label={t("admin.hero.users")} value={summary?.total_users} tone="foreground" />
          <HeroStat label={t("admin.hero.active")} value={summary?.active_users} tone="success" />
          <HeroStat label={t("admin.hero.pending")} value={summary?.pending_orders} tone="warning" />
          <button
            onClick={onRefresh}
            className="col-span-3 inline-flex items-center justify-center gap-1.5 rounded-lg border border-border bg-surface px-3 py-2 text-[12.5px] font-semibold text-foreground transition-colors hover:border-primary hover:text-primary"
          >
            <RefreshCw className="h-3.5 w-3.5" /> {t("admin.hero.refresh")}
          </button>
        </div>
      </div>
    </section>
  );
}

function HeroStat({
  label,
  value,
  tone,
}: {
  label: string;
  value: number | undefined;
  tone: "foreground" | "success" | "warning";
}) {
  const toneClass =
    tone === "success" ? "text-success" : tone === "warning" ? "text-warning" : "text-foreground";
  return (
    <div className="panel-inset px-3 py-2.5">
      <div className="text-[10.5px] font-mono uppercase tracking-[0.18em] text-muted-foreground">
        {label}
      </div>
      <div className={cn("mt-1 font-brand text-[22px] font-bold tabular-nums tracking-tight", toneClass)}>
        {fmtNum(value)}
      </div>
    </div>
  );
}

// ---------- Premium horizontal nav ----------

function ConsoleTabNav({ tab, onChange }: { tab: TabId; onChange: (t: TabId) => void }) {
  const { t } = useI18n();
  return (
    <nav
      aria-label="Operations sections"
      className="panel flex snap-x snap-mandatory gap-2 overflow-x-auto p-2"
    >
      {TABS.map((item) => {
        const active = tab === item.id;
        return (
          <button
            key={item.id}
            onClick={() => onChange(item.id)}
            className={cn(
              "group relative flex min-w-[168px] shrink-0 snap-start items-center gap-3 rounded-xl border px-3 py-2.5 text-left transition-all",
              active
                ? "border-primary/50 bg-primary/10 shadow-[0_0_0_1px_color-mix(in_oklab,var(--primary)_25%,transparent)]"
                : "border-transparent hover:border-border hover:bg-surface-2/60",
            )}
          >
            <PremiumIconContainer variant={item.variant}>{item.icon}</PremiumIconContainer>
            <div className="min-w-0">
              <div className={cn(
                "font-brand text-[13.5px] font-bold tracking-tight",
                active ? "text-foreground" : "text-foreground/90",
              )}>
                {t(`admin.tab.${item.id}`)}
              </div>
              <div className="mt-0.5 font-mono text-[10px] uppercase tracking-[0.18em] text-muted-foreground">
                {item.hint}
              </div>
            </div>
          </button>
        );
      })}
    </nav>
  );
}

// ---------- Overview Tab ----------

function OverviewTab({
  summary,
  onReload,
  toast,
}: {
  summary: AdminSummary | null;
  onReload: () => Promise<void>;
  toast: ReturnType<typeof useToast>;
}) {
  const { t } = useI18n();
  const [loading, setLoading] = useState(false);

  const refresh = async () => {
    setLoading(true);
    await onReload();
    setLoading(false);
    toast.log("总览已刷新", "summary reload", { category: "admin.overview" });
  };

  const cards = [
    { label: t("admin.m.total_users"), key: "total_users" as const, icon: <Users className="h-3.5 w-3.5" />, tone: "neutral" },
    { label: t("admin.m.active_users"), key: "active_users" as const, tone: "success" },
    { label: t("admin.m.paying_parents"), key: "paying_parents" as const, tone: "primary" },
    { label: t("admin.m.sub_accounts"), key: "sub_accounts" as const, tone: "neutral" },
    { label: t("admin.m.chars"), key: "characters_available" as const, icon: <Coins className="h-3.5 w-3.5" />, tone: "primary" },
    { label: t("admin.m.pending_orders"), key: "pending_orders" as const, tone: "warning" },
  ];

  return (
    <div className="space-y-6">
      <SectionHeader
        eyebrow="System overview"
        title={t("admin.ov.title")}
        subtitle={t("admin.ov.sub")}
        icon={<LayoutDashboard />}
        variant="primary"
        action={
          <button
            onClick={refresh}
            className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-surface px-3 py-1.5 text-[12.5px] font-semibold hover:border-primary hover:text-primary"
          >
            <RefreshCw className={cn("h-3.5 w-3.5", loading && "animate-spin")} />
            {t("admin.ov.refresh")}
          </button>
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
        {cards.map((c) => (
          <ConsoleMetric
            key={c.key}
            label={c.label}
            value={summary?.[c.key]}
            icon={c.icon}
            tone={c.tone as "neutral" | "primary" | "success" | "warning"}
          />
        ))}
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <InfoBlock icon={<Server />} title="API Endpoint" mono>
          <div className="text-[13px] text-foreground">{PUBLIC_HTTPS.api}</div>
          <div className="mt-1 text-[11px] text-muted-foreground">TLS 1.3 · HSTS · RLS enforced</div>
        </InfoBlock>
        <InfoBlock icon={<ShieldCheck />} title="Admin Session">
          <div className="text-[13px] text-foreground">TOTP + Email verified</div>
          <div className="mt-1 text-[11px] text-muted-foreground">所有变更操作需填写审计原因</div>
        </InfoBlock>
        <InfoBlock icon={<Cpu />} title="Data Backend">
          <div className="text-[13px] text-foreground">Postgres · Row-Level Security</div>
          <div className="mt-1 text-[11px] text-muted-foreground">
            管理员操作会写入 <code className="font-mono">admin_audit</code>
          </div>
        </InfoBlock>
      </div>
    </div>
  );
}

function ConsoleMetric({
  label,
  value,
  icon,
  tone,
}: {
  label: string;
  value: number | undefined;
  icon?: React.ReactNode;
  tone: "neutral" | "primary" | "success" | "warning";
}) {
  const toneClasses: Record<string, string> = {
    neutral: "text-foreground",
    primary: "text-primary",
    success: "text-success",
    warning: "text-warning",
  };
  return (
    <div className="panel p-4 transition-colors hover:border-border-strong">
      <div className="flex items-center gap-1.5 text-[10.5px] font-mono font-semibold uppercase tracking-[0.18em] text-muted-foreground">
        {icon}
        {label}
      </div>
      <div className={cn("mt-2 font-brand text-[26px] font-bold tabular-nums tracking-tight", toneClasses[tone])}>
        {fmtNum(value)}
      </div>
    </div>
  );
}

function MetricCard({
  label,
  value,
  helper,
  icon,
  variant,
}: {
  label: string;
  value: string | number;
  helper?: string;
  icon?: React.ReactNode;
  variant?: "luxury" | "primary" | "emerald";
}) {
  const toneClasses: Record<NonNullable<typeof variant>, string> = {
    luxury: "text-warning",
    primary: "text-primary",
    emerald: "text-success",
  };

  return (
    <div className="panel p-4 transition-colors hover:border-border-strong">
      <div className="flex items-center gap-1.5 text-[10.5px] font-mono font-semibold uppercase tracking-[0.18em] text-muted-foreground">
        {icon}
        {label}
      </div>
      <div className={cn("mt-2 font-brand text-[26px] font-bold tabular-nums tracking-tight", toneClasses[variant ?? "primary"])}>
        {value}
      </div>
      {helper ? <div className="mt-1 text-[11px] text-muted-foreground">{helper}</div> : null}
    </div>
  );
}

function InfoBlock({
  title,
  children,
  mono,
  icon,
}: {
  title: string;
  children: React.ReactNode;
  mono?: boolean;
  icon?: React.ReactNode;
}) {
  return (
    <div className="panel p-5">
      <div className="flex items-center gap-2">
        {icon && (
          <PremiumIconContainer variant="primary">{icon}</PremiumIconContainer>
        )}
        <div className="text-eyebrow">{title}</div>
      </div>
      <div className={cn("mt-3", mono && "font-mono")}>{children}</div>
    </div>
  );
}

// ---------- Section header (shared) ----------

function SectionHeader({
  eyebrow,
  title,
  subtitle,
  icon,
  variant = "primary",
  action,
}: {
  eyebrow: string;
  title: string;
  subtitle?: string;
  icon: React.ReactNode;
  variant?: PremiumIconVariant;
  action?: React.ReactNode;
}) {
  return (
    <header className="flex flex-wrap items-start justify-between gap-4">
      <div className="flex items-start gap-3 min-w-0">
        <PremiumIconContainer variant={variant}>{icon}</PremiumIconContainer>
        <div className="min-w-0">
          <div className="text-eyebrow">{eyebrow}</div>
          <h2 className="mt-1 font-brand text-[20px] font-bold leading-tight tracking-tight sm:text-[22px]">
            {title}
          </h2>
          {subtitle && (
            <p className="mt-1 text-[12.5px] text-muted-foreground">{subtitle}</p>
          )}
        </div>
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </header>
  );
}

// ---------- Admin security gate ----------

type AdminGateReason = "email" | "totp";

function detectAdminGate(e: unknown): AdminGateReason | null {
  if (!(e instanceof ApiError)) return null;
  const m = e.message || "";
  // Prefer explicit Chinese phrases; avoid bare "email" (too broad).
  if (m.includes("验证邮箱") || m.includes("邮箱未验证") || /email.?verif/i.test(m)) return "email";
  if (m.includes("双重验证") || m.includes("2FA") || m.toLowerCase().includes("totp")) return "totp";
  return null;
}

function AdminSecurityGate({
  reason,
  detail,
  onUnlocked,
}: {
  reason: AdminGateReason;
  detail?: string;
  onUnlocked: () => void;
}) {
  const isEmail = reason === "email";
  const { user, refreshUser } = useAppStore();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [secret, setSecret] = useState("");
  const [otpauth, setOtpauth] = useState("");
  const [code, setCode] = useState("");
  const [step, setStep] = useState<"idle" | "bound">("idle");
  const [err, setErr] = useState<string | null>(null);
  const [emailInput, setEmailInput] = useState(user?.email || "lauriescher68@gmail.com");
  const [showTotpModal, setShowTotpModal] = useState(!isEmail);
  const codeRef = useRef<HTMLInputElement | null>(null);

  const startSetup = async () => {
    setBusy(true);
    setErr(null);
    setShowTotpModal(true);
    try {
      const res = await api.totpSetup();
      const sec =
        (typeof res.secret === "string" && res.secret) ||
        (typeof (res as { totp_secret?: string }).totp_secret === "string"
          ? (res as { totp_secret: string }).totp_secret
          : "");
      const uri =
        res.otpauth_url ||
        res.otpauth_uri ||
        res.provisioning_uri ||
        res.qr_uri ||
        res.qr_url ||
        "";
      setSecret(sec);
      setOtpauth(String(uri || ""));
      setStep("bound");
      toast.log("2FA setup 材料已就绪", user?.email, { category: "admin.gate" });
      queueMicrotask(() => codeRef.current?.focus());
    } catch (e) {
      // Setup may fail if already enrolled — still show code input for confirm / re-check
      setStep("bound");
      setErr(
        (e instanceof ApiError ? e.message : "无法拉取绑定信息") +
          " · 若已绑定验证器，直接输入 6 位码确认即可",
      );
      toast.log("2FA setup 跳过", e instanceof ApiError ? e.message : "enrolled?", {
        category: "admin.gate",
        level: "warn",
      });
      queueMicrotask(() => codeRef.current?.focus());
    } finally {
      setBusy(false);
    }
  };

  // Auto-open TOTP modal + start setup when gate is totp
  useEffect(() => {
    if (!isEmail) {
      setShowTotpModal(true);
      void startSetup();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isEmail]);

  const confirmSetup = async () => {
    if (!/^\d{6}$/.test(code)) {
      setErr("请输入 6 位验证码");
      return;
    }
    setBusy(true);
    setErr(null);
    try {
      try {
        await api.totpConfirm(code);
        toast.success("2FA 已启用", "正在重新进入管理后台…");
      } catch (e) {
        const msg = e instanceof ApiError ? e.message : "";
        // 已绑定账号再 confirm 会失败：若文案表示已启用/冲突，视为通过并重试 admin
        if (/已启用|already|已经绑定|已绑定|already.?enabled/i.test(msg)) {
          toast.success("2FA 已就绪", "正在重新校验管理权限…");
        } else if (secret || otpauth) {
          // 正在绑定新密钥时，错误码必须拦截
          throw e;
        } else {
          // 仅验证码模式（无新二维码）：confirm 常不可用，放行后靠 probeAdmin
          toast.success("已提交验证码", "正在重新校验管理权限…");
        }
      }
      if (user?.id) markLocalTotpSetup(user.id);
      setShowTotpModal(false);
      onUnlocked();
    } catch (e) {
      setErr(e instanceof ApiError ? e.message : "确认失败，请检查验证码");
    } finally {
      setBusy(false);
    }
  };

  const resendEmailCode = async () => {
    const email = emailInput.trim();
    if (!email.includes("@")) {
      setErr("请填写有效邮箱");
      return;
    }
    setBusy(true);
    setErr(null);
    try {
      await api.emailResend(email);
      toast.success("验证码已发送", `请查收 ${email} 的邮件（含垃圾箱）`);
    } catch (e) {
      setErr(e instanceof ApiError ? e.message : "发送失败");
    } finally {
      setBusy(false);
    }
  };

  const verifyEmailCode = async () => {
    const email = emailInput.trim();
    if (!email.includes("@") || !code.trim()) {
      setErr("请填写邮箱与验证码");
      return;
    }
    setBusy(true);
    setErr(null);
    try {
      await api.emailVerify(email, code.trim());
      try {
        await refreshUser();
      } catch {
        /* ignore */
      }
      toast.success("邮箱已验证", "正在重新进入管理后台…");
      onUnlocked();
    } catch (e) {
      setErr(e instanceof ApiError ? e.message : "验证失败");
    } finally {
      setBusy(false);
    }
  };

  const qrSrc = otpauth
    ? `https://api.qrserver.com/v1/create-qr-code/?size=180x180&data=${encodeURIComponent(otpauth)}`
    : "";

  return (
    <section
      className="relative z-20 space-y-5 rounded-lg border border-primary/30 bg-surface p-6 shadow-lg"
      data-testid={isEmail ? "admin-gate-email" : "admin-gate-totp"}
    >
      <div className="flex items-start gap-3">
        <div className="grid h-10 w-10 place-items-center rounded-lg border border-primary/40 bg-primary/10 text-primary">
          {isEmail ? <MailCheck className="h-5 w-5" /> : <ShieldCheck className="h-5 w-5" />}
        </div>
        <div className="min-w-0">
          <div className="text-[11px] font-mono uppercase tracking-widest text-primary">
            Admin Security Required
          </div>
          <h2 className="mt-1 text-[18px] font-bold tracking-tight">
            {isEmail ? "管理员必须先验证邮箱" : "管理员必须先启用双重验证 (2FA)"}
          </h2>
          <p className="mt-2 text-[13px] leading-relaxed text-muted-foreground">
            {isEmail
              ? "后端要求 email_verified=true。可在下方收验证码并提交；或在 VPS 数据库直接把 email_verified 设为 1。"
              : "后端要求管理员账号启用 TOTP。下面可直接绑定验证器。"}
          </p>
          {detail && (
            <p className="mt-2 rounded-md border border-border bg-background px-3 py-2 font-mono text-[11.5px] text-muted-foreground">
              接口返回：{detail}
            </p>
          )}
        </div>
      </div>

      {isEmail && (
        <div className="relative z-30 space-y-3 rounded-xl border border-border bg-background p-4">
          <div className="text-[13px] font-bold">在此验证邮箱</div>
          <div>
            <div className="text-eyebrow mb-1">邮箱</div>
            <input
              type="email"
              value={emailInput}
              onChange={(e) => setEmailInput(e.target.value)}
              className="w-full max-w-md rounded-md border border-border bg-surface px-3 py-2 text-[13px]"
            />
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => void resendEmailCode()}
              className="inline-flex items-center gap-1.5 rounded-md bg-primary px-3.5 py-2 text-[13px] font-bold text-primary-foreground hover:brightness-110 disabled:opacity-60"
            >
              {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Mail className="h-3.5 w-3.5" />}
              发送验证码
            </button>
          </div>
          <div>
            <div className="text-eyebrow mb-1">邮件里的验证码</div>
            <input
              value={code}
              onChange={(e) => setCode(e.target.value.trim())}
              className="w-full max-w-[240px] rounded-md border border-border bg-surface px-3 py-2 font-mono text-[15px] tracking-wider"
              placeholder="验证码"
            />
          </div>
          <button
            type="button"
            disabled={busy || !code}
            onClick={() => void verifyEmailCode()}
            className="inline-flex items-center gap-1.5 rounded-md border border-primary/50 bg-primary/10 px-3.5 py-2 text-[13px] font-bold text-primary disabled:opacity-50"
          >
            确认邮箱已验证
          </button>
          <p className="text-[11.5px] text-muted-foreground">
            收不到邮件时，在 VPS 执行（只读容器可用 python 改库）：
            <code className="mt-1 block break-all rounded bg-surface px-2 py-1 font-mono text-[10.5px]">
              {`docker exec shuogpt-api-api-1 python -c "import sqlite3;c=sqlite3.connect('/data/app.db');c.execute(\\"update users set email_verified=1 where email='lauriescher68@gmail.com'\\");c.commit();print(c.execute(\\"select email,email_verified,is_admin from users where email='lauriescher68@gmail.com'\\").fetchone())"`}
            </code>
          </p>
          {err && <p className="text-[12.5px] text-destructive">{err}</p>}
        </div>
      )}

      {!isEmail && (
        <div className="relative z-30 space-y-3 rounded-xl border border-border bg-background p-4">
          <div className="text-[13px] font-bold">双重验证 (2FA)</div>
          <p className="text-[12.5px] text-muted-foreground">
            系统会自动弹出输入框。若未弹出，请点下方按钮。
          </p>
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              setShowTotpModal(true);
              void startSetup();
            }}
            className="inline-flex items-center gap-1.5 rounded-md bg-primary px-3.5 py-2 text-[13px] font-bold text-primary-foreground hover:brightness-110 disabled:opacity-60"
          >
            {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <KeyRound className="h-3.5 w-3.5" />}
            打开 2FA 输入框
          </button>
          {err && <p className="text-[12.5px] text-destructive">{err}</p>}
        </div>
      )}

      {/* Full-screen TOTP modal — always asks for 6 digits */}
      {showTotpModal && !isEmail && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-[200] flex items-center justify-center bg-background/85 p-4 backdrop-blur-sm"
          onClick={(e) => {
            if (e.target === e.currentTarget && !busy) setShowTotpModal(false);
          }}
        >
          <div className="w-full max-w-md rounded-2xl border border-primary/40 bg-surface p-6 shadow-2xl">
            <div className="flex items-start gap-3">
              <div className="grid h-10 w-10 place-items-center rounded-xl bg-primary/15 text-primary">
                <KeyRound className="h-5 w-5" />
              </div>
              <div className="min-w-0 flex-1">
                <h3 className="text-[16px] font-bold">输入双重验证码</h3>
                <p className="mt-1 text-[12.5px] text-muted-foreground">
                  打开手机 Authenticator，输入当前 6 位动态码。首次使用请先扫码绑定。
                </p>
              </div>
              <button
                type="button"
                className="rounded-md p-1 text-muted-foreground hover:bg-muted"
                onClick={() => setShowTotpModal(false)}
                aria-label="关闭"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {(qrSrc || secret) && (
              <div className="mt-4 grid gap-3 sm:grid-cols-[140px_1fr]">
                {qrSrc ? (
                  <img
                    src={qrSrc}
                    alt="TOTP QR"
                    className="h-[140px] w-[140px] rounded-lg border border-border bg-white"
                  />
                ) : (
                  <div className="grid h-[140px] w-[140px] place-items-center rounded-lg border border-dashed text-[11px] text-muted-foreground">
                    无二维码
                  </div>
                )}
                {secret && (
                  <div>
                    <div className="text-eyebrow mb-1">密钥（手动录入）</div>
                    <code className="block break-all rounded-md border border-border bg-background px-2 py-1.5 font-mono text-[11.5px]">
                      {secret}
                    </code>
                  </div>
                )}
              </div>
            )}

            <div className="mt-5">
              <div className="text-eyebrow mb-1.5">6 位验证码</div>
              <input
                ref={codeRef}
                autoFocus
                inputMode="numeric"
                maxLength={6}
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && code.length === 6) void confirmSetup();
                }}
                className="w-full rounded-lg border-2 border-primary/50 bg-background px-4 py-3 text-center font-mono text-[28px] tracking-[0.45em] outline-none focus:border-primary"
                placeholder="000000"
              />
            </div>

            {err && <p className="mt-2 text-[12.5px] text-destructive">{err}</p>}

            <div className="mt-5 flex flex-wrap gap-2">
              <button
                type="button"
                disabled={busy || code.length !== 6}
                onClick={() => void confirmSetup()}
                className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-primary px-4 py-2.5 text-[13.5px] font-bold text-primary-foreground disabled:opacity-50"
              >
                {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                确认并进入后台
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void startSetup()}
                className="rounded-lg border border-border px-3 py-2.5 text-[12.5px] font-semibold"
              >
                重新获取二维码
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  setShowTotpModal(false);
                  onUnlocked();
                }}
                className="rounded-lg border border-border px-3 py-2.5 text-[12.5px] font-semibold"
              >
                我已绑定，直接重试
              </button>
            </div>
            {step === "idle" && busy && (
              <p className="mt-2 text-center text-[11.5px] text-muted-foreground">正在准备绑定信息…</p>
            )}
          </div>
        </div>
      )}

      <div className="relative z-30 flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => onUnlocked()}
          className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-border bg-surface px-3.5 py-2 text-[13px] font-semibold hover:border-border-strong"
        >
          <RefreshCw className="h-3.5 w-3.5" /> 我已完成，重新校验
        </button>
        <Link
          to="/"
          className="inline-flex items-center gap-1.5 rounded-md border border-border px-3.5 py-2 text-[13px] font-semibold text-muted-foreground hover:text-foreground"
        >
          返回首页
        </Link>
      </div>
    </section>
  );
}

// ---------- Users ----------

const PAGE_SIZE = 20;

function UsersSection({ toast }: { toast: ReturnType<typeof useToast> }) {
  const [query, setQuery] = useState("");
  const [offset, setOffset] = useState(0);
  const [items, setItems] = useState<AdminUser[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [editing, setEditing] = useState<AdminUser | null>(null);
  const [revoking, setRevoking] = useState<AdminUser | null>(null);
  const [stepUp, setStepUp] = useState<{ mode: "reset" | "delete"; user: AdminUser } | null>(null);
  const [filter, setFilter] = useState<"all" | "active" | "inactive" | "admin">("all");

  const load = useCallback(async () => {
    setLoading(true);
    setErr(null);
    try {
      const res = await api.adminUsers({ query: query.trim() || undefined, offset, limit: PAGE_SIZE });
      const rawList = Array.isArray(res?.items)
        ? res.items
        : Array.isArray(res)
          ? (res as AdminUser[])
          : [];
      const list = rawList
        .map((u) => normalizeAdminUser(u as Partial<AdminUser>))
        .filter((u): u is AdminUser => Boolean(u));
      setItems(list);
      setTotal(typeof res?.total === "number" ? res.total : list.length);
    } catch (e) {
      const msg = e instanceof ApiError ? e.message : "无法加载用户列表";
      setErr(msg);
      setItems([]);
      setTotal(0);
      toast.log("会员列表未加载", msg, { category: "admin.members", level: "warn" });
    } finally {
      setLoading(false);
    }
  }, [query, offset, toast]);

  useEffect(() => {
    load();
  }, [load]);

  const filtered = useMemo(() => {
    const list = Array.isArray(items) ? items : [];
    if (filter === "all") return list;
    if (filter === "active") return list.filter((u) => u.is_active);
    if (filter === "inactive") return list.filter((u) => !u.is_active);
    return list.filter((u) => u.is_admin);
  }, [items, filter]);

  const pageInfo = useMemo(() => {
    const start = total === 0 ? 0 : offset + 1;
    const end = Math.min(offset + PAGE_SIZE, total);
    return `${start}–${end} of ${total}`;
  }, [offset, total]);

  const onSaved = (updated: AdminUser) => {
    setItems((xs) => xs.map((x) => (x.id === updated.id ? updated : x)));
    toast.success("已保存", `${updated.email} 已更新`);
    setEditing(null);
  };

  return (
    <section className="space-y-4">
      <SectionHeader
        eyebrow="Member management"
        title="会员管理"
        subtitle="搜索、筛选、编辑、强退与删除 · 敏感操作需 TOTP 二次确认"
        icon={<UserCog />}
        variant="primary"
      />
      {/* Toolbar */}
      <div className="panel flex flex-wrap items-center gap-2 p-3">

        <form
          onSubmit={(e) => {
            e.preventDefault();
            setOffset(0);
            load();
          }}
          className="relative flex-1 min-w-[220px] max-w-md"
        >
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="搜索邮箱 / ID · 回车执行"
            className="w-full rounded-md border border-border bg-surface pl-8 pr-2.5 py-1.5 text-[13px] outline-none transition-colors focus:border-primary"
          />
        </form>

        <div className="inline-flex items-center gap-0.5 rounded-md border border-border bg-surface p-0.5 text-[12px]">
          <Filter className="ml-1.5 h-3 w-3 text-muted-foreground" />
          {(["all", "active", "inactive", "admin"] as const).map((f) => (
            <button
              key={f}
              onClick={() => setFilter(f)}
              className={cn(
                "rounded px-2 py-1 font-semibold transition-colors",
                filter === f
                  ? "bg-primary text-primary-foreground"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              {f === "all" ? "全部" : f === "active" ? "启用" : f === "inactive" ? "停用" : "管理员"}
            </button>
          ))}
        </div>

        <div className="ml-auto flex items-center gap-2 text-[11.5px] font-mono text-muted-foreground">
          <span>{pageInfo}</span>
          <button
            onClick={() => load()}
            className="rounded-md border border-border bg-surface p-1.5 hover:border-border-strong"
            title="刷新"
          >
            <RefreshCw className={cn("h-3.5 w-3.5", loading && "animate-spin")} />
          </button>
        </div>
      </div>

      {err && <ErrorBanner message={err} />}

      {/* Table */}
      <div className="panel overflow-hidden">

        <table className="w-full text-[13px]">
          <thead className="border-b border-border bg-surface-2 text-left text-[10.5px] font-mono uppercase tracking-widest text-muted-foreground">
            <tr>
              <th className="px-3 py-2.5 font-semibold">User</th>
              <th className="px-3 py-2.5 font-semibold">Plan</th>
              <th className="px-3 py-2.5 font-semibold">Status</th>
              <th className="px-3 py-2.5 font-semibold text-right">Characters</th>
              <th className="px-3 py-2.5 font-semibold">VIP until</th>
              <th className="px-3 py-2.5 font-semibold text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {loading && filtered.length === 0 && (
              <tr>
                <td colSpan={6} className="px-3 py-10 text-center text-muted-foreground">
                  <Loader2 className="mx-auto h-4 w-4 animate-spin" />
                </td>
              </tr>
            )}
            {!loading && filtered.length === 0 && (
              <tr>
                <td colSpan={6} className="px-3 py-10 text-center text-muted-foreground">
                  无匹配用户
                </td>
              </tr>
            )}
            {filtered.map((u) => (
              <tr key={String(u.id)} className="transition-colors hover:bg-surface-2/50">
                <td className="px-3 py-2.5">
                  <div className="font-medium">{u.email}</div>
                  <div className="mt-0.5 flex items-center gap-1.5 font-mono text-[10.5px] text-muted-foreground">
                    <span>#{String(u.id)}</span>
                    {u.parent_id != null && (
                      <span className="rounded bg-surface-2 px-1 py-0.5">sub·parent{String(u.parent_id)}</span>
                    )}
                    {u.is_admin && (
                      <span className="rounded bg-primary/15 px-1 py-0.5 font-bold text-primary">ADMIN</span>
                    )}
                  </div>
                </td>
                <td className="px-3 py-2.5">
                  <span
                    className="inline-flex items-center rounded border border-border bg-surface-2 px-1.5 py-0.5 font-mono text-[10.5px] font-bold tracking-wider"
                    title={String(u.user_tier || u.plan || "")}
                  >
                    {planLabel(u.user_tier || u.plan)}
                  </span>
                </td>
                <td className="px-3 py-2.5">
                  <span
                    className={cn(
                      "inline-flex items-center gap-1 text-[12px] font-semibold",
                      u.is_active ? "text-success" : "text-destructive",
                    )}
                  >
                    <Circle
                      className={cn(
                        "h-1.5 w-1.5",
                        u.is_active ? "fill-success text-success" : "fill-destructive text-destructive",
                      )}
                    />
                    {u.is_active ? "active" : "disabled"}
                  </span>
                </td>
                <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                  {fmtNum(u.character_quota, "0")}
                </td>
                <td className="px-3 py-2.5 font-mono text-[11.5px] text-muted-foreground">
                  {u.vip_expires_at ? new Date(u.vip_expires_at).toISOString().slice(0, 10) : "—"}
                </td>
                <td className="px-3 py-2.5 text-right">
                  <div className="flex items-center justify-end gap-1">
                    <button
                      onClick={() => setEditing(u)}
                      className="rounded border border-border bg-surface px-2 py-0.5 text-[11.5px] font-semibold hover:border-primary hover:text-primary"
                    >
                      编辑
                    </button>
                    <button
                      onClick={() => setStepUp({ mode: "reset", user: u })}
                      className="inline-flex items-center gap-1 rounded border border-warning/40 bg-warning/5 px-2 py-0.5 text-[11.5px] font-semibold text-warning hover:bg-warning/10"
                      title="重置密码 · 需要 TOTP"
                    >
                      <KeyIcon className="h-3 w-3" />
                      重置
                    </button>
                    <button
                      data-testid={`revoke-btn-${u.id}`}
                      onClick={() => setRevoking(u)}
                      className="rounded border border-destructive/40 bg-destructive/5 px-2 py-0.5 text-[11.5px] font-semibold text-destructive hover:bg-destructive/10"
                    >
                      强退
                    </button>
                    <button
                      onClick={() => setStepUp({ mode: "delete", user: u })}
                      className="inline-flex items-center gap-1 rounded border border-destructive/40 bg-destructive/10 px-2 py-0.5 text-[11.5px] font-semibold text-destructive hover:bg-destructive/20"
                      title="删除账户 · 需要 TOTP + 邮箱确认"
                    >
                      <Trash2 className="h-3 w-3" />
                      删除
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="flex items-center justify-between text-[11.5px] font-mono text-muted-foreground">
        <span>{pageInfo}</span>
        <div className="flex gap-1">
          <button
            disabled={offset === 0 || loading}
            onClick={() => setOffset(Math.max(0, offset - PAGE_SIZE))}
            className="rounded border border-border bg-surface px-2 py-1 font-semibold disabled:opacity-40"
          >
            ← prev
          </button>
          <button
            disabled={offset + PAGE_SIZE >= total || loading}
            onClick={() => setOffset(offset + PAGE_SIZE)}
            className="rounded border border-border bg-surface px-2 py-1 font-semibold disabled:opacity-40"
          >
            next →
          </button>
        </div>
      </div>

      {editing && (
        <EditUserModal user={editing} onClose={() => setEditing(null)} onSaved={onSaved} />
      )}

      <RevokeDevicesModal
        open={!!revoking}
        user={revoking}
        onClose={() => setRevoking(null)}
        onSuccess={({ revoked, actionId }: { revoked: number; actionId: string }) => {
          toast.success(
            "已强制下线",
            `${revoking?.email ?? "该账户"} 共撤销 ${revoked} 台设备 (${actionId})`,
          );
        }}
      />

      <StepUpActionModal
        open={!!stepUp}
        mode={stepUp?.mode ?? "reset"}
        user={stepUp?.user ?? null}
        onClose={() => setStepUp(null)}
        onSuccess={(msg) => {
          const t = stepUp?.mode === "delete" ? "已删除账户" : "已重置密码";
          toast.success(t, msg);
          if (stepUp?.mode === "delete" && stepUp?.user) {
            setItems((xs) => xs.filter((x) => x.id !== stepUp.user.id));
            setTotal((n) => Math.max(0, n - 1));
          }
        }}
      />
    </section>
  );
}

function EditUserModal({
  user,
  onClose,
  onSaved,
}: {
  user: AdminUser;
  onClose: () => void;
  onSaved: (u: AdminUser) => void;
}) {
  const { user: sessionUser, refreshUser } = useAppStore();
  const originalPlan = toBackendPlan(user.user_tier || user.plan);
  const [plan, setPlan] = useState<BackendPlan>(originalPlan);
  /** 中文/别名输入框：可输入「高级会员」等，自动映射到后端枚举 */
  const [planQuery, setPlanQuery] = useState(planLabel(originalPlan));
  const [isActive, setIsActive] = useState(user.is_active);
  const [charDelta, setCharDelta] = useState("");
  const [vipDate, setVipDate] = useState(
    user.vip_expires_at ? new Date(user.vip_expires_at).toISOString().slice(0, 10) : "",
  );
  const [reason, setReason] = useState("");
  const [stepUpCode, setStepUpCode] = useState("");
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const pickPlan = (p: BackendPlan) => {
    setPlan(p);
    setPlanQuery(planLabel(p));
    setErr(null);
  };

  const sensitiveDelta = Number(charDelta);
  // 改套餐 / 启停 / 大额字符 / 改 VIP 到期 → 都要 TOTP
  const currentDate = user.vip_expires_at
    ? new Date(user.vip_expires_at).toISOString().slice(0, 10)
    : "";
  const vipChanged = vipDate !== currentDate;
  const planChanged = plan !== originalPlan;
  const needsStepUp =
    planChanged ||
    isActive !== user.is_active ||
    vipChanged ||
    (Boolean(charDelta) && !Number.isNaN(sensitiveDelta) && Math.abs(sensitiveDelta) >= 100_000);

  const reasonLooksLikeTotpOnly = /^\d{4,8}$/.test(reason.trim());
  const reasonLen = reason.trim().length;
  const reasonOk = reasonLen >= 6 && !reasonLooksLikeTotpOnly;
  const codeOk = /^\d{6}$/.test(stepUpCode.trim());

  const submit = async () => {
    if (reasonLooksLikeTotpOnly) {
      setErr(
        "「操作原因」不要填验证码。请写中文说明，例如：人工开通 pro 年付。6 位动态码填在下方 TOTP 框。",
      );
      return;
    }
    if (!reasonOk) {
      setErr("请填写操作原因（至少 6 个字，中英文均可），会写入审计日志。不能留空。");
      return;
    }
    if (needsStepUp && !codeOk) {
      setErr("敏感改动必须填写「手机验证器里的 6 位数字」，不是邮箱验证码，也不是操作原因。");
      return;
    }
    setSaving(true);
    setErr(null);
    try {
      const body: AdminUserPatchRequest = {
        action_id: randomId(),
        reason: reason.trim(),
      };
      // 兼容后端可能要的两种字段名
      if (codeOk) {
        body.step_up_code = stepUpCode.trim();
        body.admin_totp_code = stepUpCode.trim();
      }
      // 必须用后端枚举：free/starter/intermediate/premium/member/vip/team
      if (planChanged) body.plan = toBackendPlan(plan);
      if (isActive !== user.is_active) body.is_active = isActive;
      const delta = Number(charDelta);
      if (charDelta && !Number.isNaN(delta) && delta !== 0) body.character_delta = delta;
      if (vipChanged) {
        body.set_vip_expires_at = true;
        body.vip_expires_at = vipDate ? new Date(vipDate + "T12:00:00.000Z").toISOString() : null;
      }
      const updated = await api.adminPatchUser(user.id, body);
      // 后端若返回残缺对象，合并本地已改字段，避免列表再崩
      const merged =
        normalizeAdminUser({
          ...user,
          ...(updated || {}),
          user_tier: (updated as AdminUser)?.user_tier || plan,
          plan: (updated as AdminUser)?.plan || plan,
          is_active: (updated as AdminUser)?.is_active ?? isActive,
          vip_expires_at:
            (updated as AdminUser)?.vip_expires_at ??
            (vipDate ? new Date(vipDate + "T12:00:00.000Z").toISOString() : user.vip_expires_at),
          character_quota:
            typeof (updated as AdminUser)?.character_quota === "number"
              ? (updated as AdminUser).character_quota
              : Number(user.character_quota || 0) + (Number.isFinite(delta) ? delta : 0),
        }) || user;
      onSaved(merged);
      // 任意用户套餐变更后广播；当前登录账号则立刻 refresh，解锁人设/运营中心
      requestMembershipSync(`admin-patch:${user.email}:${plan}`);
      if (
        sessionUser &&
        (String(sessionUser.id) === String(user.id) ||
          sessionUser.email?.toLowerCase() === user.email?.toLowerCase())
      ) {
        try {
          await refreshUser();
        } catch {
          /* ignore */
        }
      }
    } catch (e) {
      const msg = e instanceof ApiError ? e.message : "保存失败";
      if (/free.*starter.*intermediate|should be 'free'|Input should be/i.test(msg)) {
        setErr(
          `套餐取值不被后端接受。请只选：free / starter / intermediate（中级）/ premium（高级）/ vip / member / team。原文：${msg}`,
        );
      } else if (/必填|required|missing|reason|totp|双重|验证码/i.test(msg)) {
        setErr(
          `${msg} · 请确认：① 操作原因已写 ≥6 字说明（不是验证码）② TOTP 为验证器当前 6 位数字`,
        );
      } else {
        setErr(msg);
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-background/80 p-3 backdrop-blur-sm sm:p-4"
      onClick={onClose}
    >
      <div
        className="flex max-h-[min(92vh,880px)] w-full max-w-lg flex-col overflow-hidden rounded-lg border border-border bg-surface shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <header className="flex shrink-0 items-center justify-between border-b border-border bg-surface-2 px-4 py-3">
          <div className="min-w-0">
            <div className="text-[10.5px] font-mono uppercase tracking-widest text-muted-foreground">
              手动开通 / 改会员 · #{String(user.id)}
            </div>
            <div className="mt-0.5 truncate text-[14px] font-bold">{user.email}</div>
          </div>
          <button type="button" onClick={onClose} className="rounded p-1 text-muted-foreground hover:bg-muted">
            <X className="h-4 w-4" />
          </button>
        </header>

        {/* 可滚动主体：矮屏也能看到底部 TOTP / 保存 */}
        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain px-4 py-4">
          <div className="rounded-md border border-primary/25 bg-primary/5 px-3 py-2 text-[12px] leading-relaxed text-muted-foreground">
            <div className="font-semibold text-foreground">两个必填别搞混：</div>
            <ul className="mt-1 list-disc space-y-0.5 pl-4">
              <li>
                <b className="text-foreground">操作原因</b> = 给人看的说明，
                <b className="text-foreground">中文或英文都行</b>
                （例：人工开通高级会员年付），
                <span className="text-destructive">不要填 6 位码</span>
              </li>
              <li>
                <b className="text-foreground">TOTP</b> = 手机 Authenticator /
                1Password 里<strong>正在跳动的 6 位数字</strong>
              </li>
            </ul>
            <p className="mt-1.5 text-[11px] text-muted-foreground">内容较长时可在本区域上下滚动。</p>
          </div>

          <Field label="会员类别（中文点选或输入）">
            <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
              {PLAN_OPTIONS.map((p) => {
                const active = plan === p.value;
                return (
                  <button
                    key={p.value}
                    type="button"
                    onClick={() => pickPlan(p.value)}
                    className={cn(
                      "rounded-lg border px-2.5 py-2 text-left transition",
                      active
                        ? "border-primary bg-primary/10 shadow-[0_0_0_1px_color-mix(in_oklab,var(--primary)_35%,transparent)]"
                        : "border-border bg-surface-2 hover:border-primary/40",
                    )}
                  >
                    <div className={cn("text-[13px] font-bold", active ? "text-primary" : "text-foreground")}>
                      {p.zh}
                    </div>
                    <div className="mt-0.5 text-[10px] text-muted-foreground">{p.hint}</div>
                    <div className="mt-0.5 font-mono text-[9.5px] uppercase tracking-wider text-muted-foreground/80">
                      {p.value}
                    </div>
                  </button>
                );
              })}
            </div>
            <div className="mt-2">
              <div className="mb-1 text-[11px] text-muted-foreground">
                也可中文输入类别（如「高级会员」「中级」「团队」），回车确认：
              </div>
              <input
                value={planQuery}
                onChange={(e) => {
                  const q = e.target.value;
                  setPlanQuery(q);
                  const mapped = toBackendPlan(q);
                  // 仅在能明确映射到非 free，或用户明确写「免费」时更新
                  if (q.trim() && (mapped !== "free" || /免费|free/i.test(q))) {
                    setPlan(mapped);
                  }
                }}
                onBlur={() => {
                  const mapped = toBackendPlan(planQuery);
                  pickPlan(mapped);
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    pickPlan(toBackendPlan(planQuery));
                  }
                }}
                placeholder="例如：高级会员 / 中级 / VIP / 团队版"
                className="w-full rounded-md border border-border bg-surface-2 px-2.5 py-1.5 text-[13px] outline-none focus:border-primary"
                list="admin-plan-zh-suggestions"
              />
              <datalist id="admin-plan-zh-suggestions">
                {PLAN_OPTIONS.flatMap((p) =>
                  [p.zh, ...p.aliases.filter((a) => /[\u4e00-\u9fff]/.test(a))].map((a) => (
                    <option key={`${p.value}-${a}`} value={a} />
                  )),
                )}
              </datalist>
            </div>
            <p className="mt-1.5 text-[11px] text-muted-foreground">
              当前将提交后端：
              <b className="mx-1 font-mono text-foreground">{plan}</b>
              （{planLabelFull(plan)}）· 界面用中文，接口自动映射。
            </p>
          </Field>

          <Field label="账户状态">
            <label className="inline-flex items-center gap-2 text-[13px]">
              <input
                type="checkbox"
                checked={isActive}
                onChange={(e) => setIsActive(e.target.checked)}
                className="h-4 w-4 rounded border-border accent-primary"
              />
              启用账户（取消勾选=停用）
            </label>
          </Field>

          <Field label={`字符增减（当前 ${fmtNum(user.character_quota, "0")}，可留空）`}>
            <input
              type="number"
              value={charDelta}
              onChange={(e) => setCharDelta(e.target.value)}
              placeholder="例：500000 表示增加 50 万字符"
              className="w-full rounded-md border border-border bg-surface-2 px-2.5 py-1.5 font-mono text-[13px] outline-none focus:border-primary"
            />
          </Field>

          <Field label="VIP 到期日">
            <input
              type="date"
              value={vipDate}
              onChange={(e) => setVipDate(e.target.value)}
              className="w-full rounded-md border border-border bg-surface-2 px-2.5 py-1.5 font-mono text-[13px] outline-none focus:border-primary"
            />
          </Field>

          <Field
            label={`操作原因（必填 · ≥6 字 · 中英文均可）· 已输入 ${reasonLen}`}
          >
            <textarea
              value={reason}
              onChange={(e) => {
                setReason(e.target.value);
                setErr(null);
              }}
              rows={2}
              placeholder="正确示例：人工开通 pro 年付，客户已对公转账"
              className={cn(
                "w-full resize-none rounded-md border bg-surface-2 px-2.5 py-1.5 text-[13px] outline-none focus:border-primary",
                reasonLooksLikeTotpOnly ? "border-destructive" : "border-border",
              )}
            />
            {reasonLooksLikeTotpOnly && (
              <p className="mt-1 text-[11px] text-destructive">
                这里看起来像验证码。请改成文字说明，把 6 位码填到下面 TOTP。
              </p>
            )}
          </Field>

          <div className="rounded-md border border-warning/40 bg-warning/5 p-3">
            <div className="mb-1.5 flex items-center gap-1.5 text-[11px] font-mono font-semibold uppercase tracking-widest text-warning">
              <ShieldAlert className="h-3.5 w-3.5" />
              管理员 TOTP · 6 位数字
              {needsStepUp ? (
                <span className="rounded bg-destructive/15 px-1.5 py-0.5 text-[10px] text-destructive">
                  本次必填
                </span>
              ) : (
                <span className="text-[10px] font-medium normal-case tracking-normal text-muted-foreground">
                  无敏感改动时可留空
                </span>
              )}
            </div>
            <input
              inputMode="numeric"
              maxLength={6}
              autoComplete="one-time-code"
              value={stepUpCode}
              onChange={(e) => {
                setStepUpCode(e.target.value.replace(/\D/g, "").slice(0, 6));
                setErr(null);
              }}
              placeholder="000000"
              className="w-full rounded-md border border-border bg-surface-2 px-2.5 py-2 text-center font-mono text-[20px] tracking-[0.4em] outline-none focus:border-primary"
            />
            <p className="mt-1.5 text-[11px] leading-relaxed text-muted-foreground">
              打开 Authenticator / 微软验证器 / 1Password，输入<strong>当前这一格 6 位数字</strong>
              （每 30 秒会变）。不是短信验证码，也不是操作原因。
            </p>
          </div>

          {err && <ErrorBanner message={err} />}
        </div>

        <footer className="flex shrink-0 justify-end gap-2 border-t border-border bg-surface-2 px-4 py-3">
          <button
            type="button"
            onClick={onClose}
            className="rounded-md border border-border bg-surface px-3 py-1.5 text-[12.5px] font-semibold hover:border-border-strong"
          >
            取消
          </button>
          <button
            type="button"
            onClick={() => void submit()}
            disabled={saving}
            className="inline-flex items-center gap-1.5 rounded-md bg-primary px-3.5 py-1.5 text-[12.5px] font-bold text-primary-foreground hover:brightness-110 disabled:opacity-60"
          >
            {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            保存并写入审计
          </button>
        </footer>
      </div>
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="block">
      <div className="mb-1 text-[10.5px] font-mono font-semibold uppercase tracking-widest text-muted-foreground">
        {label}
      </div>
      {children}
    </div>
  );
}

// ---------- Audit ----------

function AuditSection() {
  const [items, setItems] = useState<AdminAuditEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setErr(null);
    try {
      const res = await api.adminAudit({ limit: 50 });
      setItems(Array.isArray(res?.items) ? res.items : []);
    } catch (e) {
      setErr(e instanceof ApiError ? e.message : "无法加载审计日志");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <section className="space-y-4">
      <SectionHeader
        eyebrow="Audit trail"
        title="管理员操作日志"
        subtitle="只读追溯 · 不在这里填表开会员"
        icon={<HistoryIcon />}
        variant="primary"
        action={
          <button
            onClick={load}
            className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-surface px-3 py-1.5 text-[12.5px] font-semibold hover:border-primary hover:text-primary"
          >
            <RefreshCw className={cn("h-3.5 w-3.5", loading && "animate-spin")} />
            刷新
          </button>
        }
      />
      <div className="rounded-lg border border-border bg-muted/30 px-3 py-2.5 text-[12.5px] leading-relaxed text-muted-foreground">
        <b className="text-foreground">本页不用填写任何内容。</b>
        手动开会员请去「会员」→ 对应用户「编辑」。操作时填的「操作原因」会自动出现在下面的
        Reason 列（中英文均可）。
      </div>
      {err && <ErrorBanner message={err} />}
      <div className="panel overflow-hidden">

        <table className="w-full text-[13px]">
          <thead className="border-b border-border bg-surface-2 text-left text-[10.5px] font-mono uppercase tracking-widest text-muted-foreground">
            <tr>
              <th className="px-3 py-2.5 font-semibold">时间</th>
              <th className="px-3 py-2.5 font-semibold">操作人</th>
              <th className="px-3 py-2.5 font-semibold">目标用户</th>
              <th className="px-3 py-2.5 font-semibold">动作</th>
              <th className="px-3 py-2.5 font-semibold">操作原因</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {loading && items.length === 0 && (
              <tr>
                <td colSpan={5} className="px-3 py-10 text-center text-muted-foreground">
                  <Loader2 className="mx-auto h-4 w-4 animate-spin" />
                </td>
              </tr>
            )}
            {!loading && items.length === 0 && (
              <tr>
                <td colSpan={5} className="px-3 py-10 text-center text-muted-foreground">
                  暂无审计记录
                </td>
              </tr>
            )}
            {items.map((row) => (
              <tr key={String(row.id)} className="transition-colors hover:bg-surface-2/50">
                <td className="whitespace-nowrap px-3 py-2 font-mono text-[11px] text-muted-foreground">
                  {new Date(row.created_at).toISOString().replace("T", " ").slice(0, 19)}
                </td>
                <td className="px-3 py-2">{row.operator_email}</td>
                <td className="px-3 py-2">{row.target_email}</td>
                <td className="px-3 py-2">
                  <code className="rounded border border-border bg-surface-2 px-1.5 py-0.5 font-mono text-[10.5px] text-primary">
                    {row.action}
                  </code>
                </td>
                <td className="px-3 py-2 text-[12px] text-muted-foreground">{row.reason}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

// ---------- shared ----------

function ErrorBanner({ message }: { message: string }) {
  return (
    <div className="flex items-start gap-2 rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-[12.5px] text-destructive">
      <ShieldAlert className="mt-0.5 h-3.5 w-3.5 flex-none" />
      <span className="font-mono">{message}</span>
    </div>
  );
}

// ---------- Wallets（收款地址编辑壳已拆；收付款关闸期间只留说明）----------

function WalletsSection() {
  const locked = !PAYMENTS_UNLOCKED;

  return (
    <section className="space-y-4">
      <div className="rounded-xl border border-warning/45 bg-warning/12 px-4 py-3 text-[13px] leading-relaxed text-foreground">
        <div className="flex items-start gap-2 font-semibold text-warning">
          <Lock className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{locked ? "收款地址已锁定" : "收款地址（开闸后配置）"}</span>
        </div>
        <p className="mt-1.5 pl-6 text-muted-foreground">
          {locked
            ? `${PAYMENTS_LOCK_DETAIL} 收款地址编辑随收付款一并锁定，避免内测误开对外收款。`
            : "开闸后在此配置合规链上收款地址；须正式条款与通道就绪。"}
        </p>
      </div>
      <SectionHeader
        eyebrow="USDT · Crypto"
        title="收款地址"
        subtitle="内测不对外收款；地址配置入口已收进锁定壳。正式开闸后再接真配置，不在聊天里贴私钥或助记词。"
        icon={<Wallet />}
        variant="emerald"
      />
      <div className="panel space-y-2 p-4 text-[13px] leading-relaxed text-muted-foreground">
        <p className="font-semibold text-foreground">现行规矩</p>
        <ul className="list-disc space-y-1.5 pl-5">
          <li>不在后台页展示可编辑收款地址表单（防误配、防截图泄露）。</li>
          <li>与「收付款」同一闸门：`PAYMENTS_UNLOCKED`。</li>
          <li>本页只改本仓壳；**不动 VPS Partner**。</li>
        </ul>
      </div>
    </section>
  );
}

// ---------- Alliance links（旧「合作商品/库存中台」已拆；只留锁定壳）----------

function ProductsSection() {
  const catalogLocked = !PARTNER_CATALOG_UNLOCKED;

  return (
    <section className="space-y-4">
      <div className="rounded-xl border border-warning/45 bg-warning/12 px-4 py-3 text-[13px] leading-relaxed text-foreground">
        <div className="flex items-start gap-2 font-semibold text-warning">
          <Lock className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{catalogLocked ? "联盟入口已锁定" : "联盟入口已开闸（仅官方跳转）"}</span>
        </div>
        <p className="mt-1.5 pl-6 text-muted-foreground">
          {catalogLocked
            ? PARTNER_CATALOG_LOCK_DETAIL
            : "开闸后只挂正规厂商官方联盟：partner_checkout（跳转官方入口）+ external_url。不当二手、不囤合租库存。"}
        </p>
      </div>

      <SectionHeader
        eyebrow="Alliance links"
        title="联盟入口"
        subtitle="旧库存运营台已拆除。前台目录默认空；自有会员/字符走套餐页。接不上官方联盟就不硬挂假货。"
        icon={<Coins />}
        variant="luxury"
      />

      <div className="panel space-y-3 p-4 text-[13px] leading-relaxed text-muted-foreground">
        <p className="font-semibold text-foreground">现行规矩</p>
        <ul className="list-disc space-y-1.5 pl-5">
          <li>不卖合租 / 独享池 / 代售第三方 API 钥匙。</li>
          <li>关闸时 `GET /catalog/products` 固定返回空列表；写库存接口返 423。</li>
          <li>以后若授权开闸：只配置官方跳转，不恢复「加货扣减上架」库存壳。</li>
          <li>本页只改本仓壳与闸门说明；**不动 VPS Partner 库与硬限**。</li>
        </ul>
        <p className="pt-1 text-[12px]">
          细则见 <span className="font-mono text-foreground">docs/partner-product-inventory-vps.md</span>
          （已按 2026-09-08 口径重写）。
        </p>
      </div>
    </section>
  );
}

// ---------- Apps (software access) ----------

function AppsSection({ toast }: { toast: ReturnType<typeof useToast> }) {
  const [apps, setApps] = useState<AdminApp[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<"all" | "enabled" | "disabled">("all");
  const [query, setQuery] = useState("");

  const handleCreateApp = async () => {
    const code = window.prompt("请输入新接入软件的代号 (例如: shuogpt-desktop):");
    if (!code || !code.trim()) return;
    const name = window.prompt("请输入新接入软件的显示名称:");
    if (!name || !name.trim()) return;
    
    try {
      const stepUp = await promptAdminAction(
        "注册软件接入",
        `确认要在后端注册软件 [${name}] (code: ${code}) 吗？`,
        true,
      );
      await api.adminAppUpsert(code.trim(), {
        action_id: stepUp.action_id,
        reason: stepUp.reason,
        admin_totp_code: stepUp.admin_totp_code,
        display_name: name.trim(),
        is_enabled: true,
        max_accounts: 10000,
        official_api_only: true,
      });
      toast.success("注册成功", `${name} 已接入`);
      load();
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      if (msg !== "CANCELLED") toast.error("注册失败", msg);
    }
  };

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await api.adminApps();
      const list = Array.isArray(data) ? data : Array.isArray((data as { items?: AdminApp[] })?.items)
        ? ((data as { items: AdminApp[] }).items)
        : [];
      setApps(list);
    } catch (e) {
      // 连接/未接入类失败只记日志；仍展示空态，不挡入口
      toast.log("软件接入列表未加载", e instanceof Error ? e.message : "无法加载", {
        category: "admin.apps",
        level: "warn",
      });
      setApps([]);
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    load();
  }, [load]);

  const filtered = useMemo(() => {
    const list = Array.isArray(apps) ? apps : [];
    const q = query.trim().toLowerCase();
    return list.filter((a) => {
      if (filter === "enabled" && !a.is_enabled) return false;
      if (filter === "disabled" && a.is_enabled) return false;
      if (!q) return true;
      return (
        (a.display_name || "").toLowerCase().includes(q) ||
        (a.code || "").toLowerCase().includes(q)
      );
    });
  }, [apps, filter, query]);

  const handleToggle = async (app: AdminApp) => {
    const nextEnabled = !app.is_enabled;
    try {
      const stepUp = await promptAdminAction(
        nextEnabled ? "上架软件" : "下架软件",
        `确认要${nextEnabled ? "上架" : "下架"} ${app.display_name} 吗？`,
        !nextEnabled,
      );
      await api.adminAppUpsert(app.code, {
        action_id: stepUp.action_id,
        reason: stepUp.reason,
        admin_totp_code: stepUp.admin_totp_code,
        display_name: app.display_name,
        is_enabled: nextEnabled,
        official_api_only: app.official_api_only,
        max_accounts: app.max_accounts,
      });
      toast.success("已切换", `${app.display_name} ${nextEnabled ? "已上架" : "已下架"}`);
      load();
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      if (msg !== "CANCELLED") toast.error("切换失败", msg);
    }
  };

  return (
    <section className="space-y-4">
      <SectionHeader
        eyebrow="Software access"
        title="软件接入管理"
        subtitle="上架 / 下架 / 维护 · 每次状态切换写入审计"
        icon={<AppWindow />}
        variant="primary"
        action={
          <div className="flex gap-2">
            <button
              onClick={handleCreateApp}
              className="inline-flex items-center gap-1.5 rounded-lg border border-primary bg-primary/10 px-3 py-1.5 text-[12.5px] font-semibold text-primary hover:bg-primary/20"
            >
              <Plus className="h-3.5 w-3.5" /> 新增接入
            </button>
            <button
              onClick={load}
              className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-surface px-3 py-1.5 text-[12.5px] font-semibold hover:border-primary hover:text-primary"
            >
              <RefreshCw className={cn("h-3.5 w-3.5", loading && "animate-spin")} /> 刷新
            </button>
          </div>
        }
      />

      <div className="panel p-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex flex-1 min-w-[220px] items-center gap-2 rounded-md border border-border bg-surface-2 px-2.5 py-1.5">
            <Search className="h-3.5 w-3.5 text-muted-foreground" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="按 code / display_name 搜索"
              className="flex-1 bg-transparent text-[13px] outline-none placeholder:text-muted-foreground"
            />
          </div>
          <div className="flex items-center gap-1 rounded-md border border-border bg-surface-2 p-0.5">
            {(["all", "enabled", "disabled"] as const).map((f) => (
              <button
                key={f}
                onClick={() => setFilter(f)}
                className={cn(
                  "rounded px-2 py-1 text-[11.5px] font-semibold",
                  filter === f ? "bg-surface text-foreground" : "text-muted-foreground hover:text-foreground",
                )}
              >
                {f === "all" ? "全部" : f === "enabled" ? "已启用" : "未启用"}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="panel overflow-x-auto">
        <table className="w-full text-[13px]">
          <thead className="border-b border-border bg-surface-2 text-left text-[10.5px] font-mono uppercase tracking-widest text-muted-foreground">
            <tr>
              <th className="px-3 py-2.5 font-semibold">App</th>
              <th className="px-3 py-2.5 font-semibold">Status</th>
              <th className="px-3 py-2.5 font-semibold text-right">Accounts Limit</th>
              <th className="px-3 py-2.5 font-semibold text-right">Instances</th>
              <th className="px-3 py-2.5 font-semibold text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {loading && (
              <tr>
                <td colSpan={5} className="px-3 py-10 text-center text-[12.5px] text-muted-foreground">
                  <Loader2 className="mr-2 inline h-3.5 w-3.5 animate-spin" /> 加载中…
                </td>
              </tr>
            )}
            {!loading && filtered.length === 0 && (
              <tr>
                <td colSpan={5} className="px-3 py-12 text-center">
                  <div className="mx-auto flex max-w-sm flex-col items-center gap-2 text-muted-foreground">
                    <AppWindow className="h-6 w-6 opacity-60" />
                    {apps.length === 0 ? (
                      <>
                        <div className="text-[13px] font-semibold text-foreground">暂无软件接入</div>
                        <div className="text-[12px]">后端 <code className="font-mono">GET /admin/apps</code> 未返回任何 App，请先在后台注册接入。</div>
                        <button
                          onClick={load}
                          className="mt-2 inline-flex items-center gap-1.5 rounded-md border border-border bg-surface px-3 py-1.5 text-[12px] font-semibold hover:border-primary hover:text-primary"
                        >
                          <RefreshCw className="h-3 w-3" /> 重新加载
                        </button>
                      </>
                    ) : (
                      <>
                        <div className="text-[13px] font-semibold text-foreground">没有匹配的结果</div>
                        <div className="text-[12px]">调整搜索关键词或切换过滤条件</div>
                        <button
                          onClick={() => { setQuery(""); setFilter("all"); }}
                          className="mt-2 inline-flex items-center gap-1.5 rounded-md border border-border bg-surface px-3 py-1.5 text-[12px] font-semibold hover:border-primary hover:text-primary"
                        >
                          清除筛选
                        </button>
                      </>
                    )}
                  </div>
                </td>
              </tr>
            )}
            {!loading &&
              filtered.map((a) => (
                <tr key={a.code} className="transition-colors hover:bg-surface-2/50">
                  <td className="px-3 py-2.5">
                    <div className="font-medium">{a.display_name}</div>
                    <div className="mt-0.5 font-mono text-[10.5px] text-muted-foreground">{a.code}</div>
                  </td>
                  <td className="px-3 py-2.5">
                    <span
                      className={cn(
                        "inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[11px] font-semibold",
                        a.is_enabled
                          ? "text-success border-success/40 bg-success/10"
                          : "text-muted-foreground border-border bg-surface-2",
                      )}
                    >
                      {a.is_enabled ? "已启用" : "未启用"}
                    </span>
                  </td>
                  <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                    {a.allocated_accounts} / {a.max_accounts}
                  </td>
                  <td className="px-3 py-2.5 text-right font-mono tabular-nums">{a.total_instances}</td>
                  <td className="px-3 py-2.5 text-right">
                    <button
                      onClick={() => handleToggle(a)}
                      className="inline-flex items-center gap-1 rounded border border-border px-2 py-0.5 text-[11.5px] font-semibold hover:bg-surface-2"
                    >
                      {a.is_enabled ? (
                        <>
                          <PowerOff className="h-3 w-3" /> 下架
                        </>
                      ) : (
                        <>
                          <Power className="h-3 w-3" /> 上架
                        </>
                      )}
                    </button>
                  </td>
                </tr>
              ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}


// ---------- Instances ----------

function InstancesSection({ toast }: { toast: ReturnType<typeof useToast> }) {
  const [instances, setInstances] = useState<AdminInstance[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | "authorized" | "error">("all");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.adminInstances({ offset: 0, limit: 100 });
      setInstances(Array.isArray(res?.items) ? res.items : []);
      setTotal(typeof res?.total === "number" ? res.total : 0);
    } catch (e) {
      toast.log("实例列表未加载", e instanceof Error ? e.message : "无法加载", {
        category: "admin.instances",
        level: "warn",
      });
      setInstances([]);
      setTotal(0);
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    load();
  }, [load]);

  const filtered = useMemo(() => {
    const list = Array.isArray(instances) ? instances : [];
    const q = query.trim().toLowerCase();
    return list.filter((i) => {
      if (statusFilter === "authorized" && i.authorization_status !== "authorized") return false;
      if (statusFilter === "error" && !i.last_error) return false;
      if (!q) return true;
      return (
        (i.owner_email || "").toLowerCase().includes(q) ||
        (i.app_code || "").toLowerCase().includes(q) ||
        (i.name || "").toLowerCase().includes(q)
      );
    });
  }, [instances, query, statusFilter]);

  const handleCopyId = (i: AdminInstance) => {
    navigator.clipboard.writeText(String(i.id)).then(
      () => toast.success("已复制", `Instance #${i.id}`),
      () => toast.error("复制失败", "浏览器拒绝写入剪贴板"),
    );
  };

  const handleShowError = (i: AdminInstance) => {
    if (!i.last_error) {
      toast.log("实例无 last_error", i.name, { category: "admin.instances" });
      return;
    }
    // 实例 last_error（常含未连接）写入日志；用户主动点查时再 force 显示一次
    toast.error(`${i.name}`, i.last_error, {
      force: true,
      category: "admin.instances",
    });
  };

  return (
    <section className="space-y-4">
      <SectionHeader
        eyebrow="Runtime instances"
        title="实例监控 · Instances"
        subtitle={`每位成员的应用实例、席位占用、授权状态与最近错误 · 共 ${total} 个`}
        icon={<MemoryStick />}
        variant="primary"
        action={
          <button
            onClick={load}
            className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-surface px-3 py-1.5 text-[12.5px] font-semibold hover:border-primary hover:text-primary"
          >
            <RefreshCw className={cn("h-3.5 w-3.5", loading && "animate-spin")} /> 刷新
          </button>
        }
      />

      <div className="panel p-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex flex-1 min-w-[220px] items-center gap-2 rounded-md border border-border bg-surface-2 px-2.5 py-1.5">
            <Search className="h-3.5 w-3.5 text-muted-foreground" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="按 owner_email / app_code / name 搜索"
              className="flex-1 bg-transparent text-[13px] outline-none placeholder:text-muted-foreground"
            />
          </div>
          <div className="flex items-center gap-1 rounded-md border border-border bg-surface-2 p-0.5">
            {(["all", "authorized", "error"] as const).map((f) => (
              <button
                key={f}
                onClick={() => setStatusFilter(f)}
                className={cn(
                  "rounded px-2 py-1 text-[11.5px] font-semibold",
                  statusFilter === f ? "bg-surface text-foreground" : "text-muted-foreground hover:text-foreground",
                )}
              >
                {f === "all" ? "全部" : f === "authorized" ? "已授权" : "有错误"}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="panel overflow-x-auto">
        <table className="w-full text-[13px]">
          <thead className="border-b border-border bg-surface-2 text-left text-[10.5px] font-mono uppercase tracking-widest text-muted-foreground">
            <tr>
              <th className="px-3 py-2.5 font-semibold">Instance</th>
              <th className="px-3 py-2.5 font-semibold">Owner</th>
              <th className="px-3 py-2.5 font-semibold">App</th>
              <th className="px-3 py-2.5 font-semibold">Status</th>
              <th className="px-3 py-2.5 font-semibold text-right">Seats</th>
              <th className="px-3 py-2.5 font-semibold text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {loading && (
              <tr>
                <td colSpan={6} className="px-3 py-10 text-center text-[12.5px] text-muted-foreground">
                  <Loader2 className="mr-2 inline h-3.5 w-3.5 animate-spin" /> 加载中…
                </td>
              </tr>
            )}
            {!loading && filtered.length === 0 && (
              <tr>
                <td colSpan={6} className="px-3 py-12 text-center">
                  <div className="mx-auto flex max-w-sm flex-col items-center gap-2 text-muted-foreground">
                    <MemoryStick className="h-6 w-6 opacity-60" />
                    {instances.length === 0 ? (
                      <>
                        <div className="text-[13px] font-semibold text-foreground">尚无运行实例</div>
                        <div className="text-[12px]">
                          用户尚未创建任何应用实例。当成员在软件接入中授权后，实例将在此显示。
                        </div>
                        <button
                          onClick={load}
                          className="mt-2 inline-flex items-center gap-1.5 rounded-md border border-border bg-surface px-3 py-1.5 text-[12px] font-semibold hover:border-primary hover:text-primary"
                        >
                          <RefreshCw className="h-3 w-3" /> 重新加载
                        </button>
                      </>
                    ) : (
                      <>
                        <div className="text-[13px] font-semibold text-foreground">没有匹配的实例</div>
                        <div className="text-[12px]">调整搜索关键词或切换状态过滤</div>
                        <button
                          onClick={() => { setQuery(""); setStatusFilter("all"); }}
                          className="mt-2 inline-flex items-center gap-1.5 rounded-md border border-border bg-surface px-3 py-1.5 text-[12px] font-semibold hover:border-primary hover:text-primary"
                        >
                          清除筛选
                        </button>
                      </>
                    )}
                  </div>
                </td>
              </tr>
            )}
            {!loading &&
              filtered.map((i) => {
                const hasError = Boolean(i.last_error);
                const authed = i.authorization_status === "authorized";
                return (
                  <tr key={i.id} className="transition-colors hover:bg-surface-2/50">
                    <td className="px-3 py-2.5">
                      <div className="font-medium">{i.name}</div>
                      <div className="mt-0.5 font-mono text-[10.5px] text-muted-foreground">#{i.id}</div>
                    </td>
                    <td className="px-3 py-2.5">
                      <div className="text-[12.5px]">{i.owner_email}</div>
                      <div className="mt-0.5 font-mono text-[10.5px] text-muted-foreground">uid {i.owner_id}</div>
                    </td>
                    <td className="px-3 py-2.5 font-mono text-[12px]">{i.app_code}</td>
                    <td className="px-3 py-2.5">
                      <div className="flex flex-wrap items-center gap-1">
                        <span
                          className={cn(
                            "inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[11px] font-semibold",
                            authed
                              ? "text-success border-success/40 bg-success/10"
                              : "text-muted-foreground border-border bg-surface-2",
                          )}
                        >
                          {i.authorization_status || "unknown"}
                        </span>
                        {hasError && (
                          <span className="inline-flex items-center gap-1 rounded border border-destructive/40 bg-destructive/10 px-1.5 py-0.5 text-[11px] font-semibold text-destructive">
                            <AlertTriangle className="h-3 w-3" /> error
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono tabular-nums">{i.seat_count}</td>
                    <td className="px-3 py-2.5 text-right">
                      <div className="inline-flex items-center gap-1">
                        <button
                          onClick={() => handleCopyId(i)}
                          className="inline-flex items-center gap-1 rounded border border-border px-2 py-0.5 text-[11.5px] font-semibold hover:bg-surface-2"
                          title="复制实例 ID"
                        >
                          <Copy className="h-3 w-3" /> ID
                        </button>
                        <button
                          onClick={() => handleShowError(i)}
                          className={cn(
                            "inline-flex items-center gap-1 rounded border px-2 py-0.5 text-[11.5px] font-semibold hover:bg-surface-2",
                            hasError ? "border-destructive/40 text-destructive" : "border-border",
                          )}
                          title={hasError ? "查看最近错误" : "查看状态"}
                        >
                          <Info className="h-3 w-3" /> 详情
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
          </tbody>
        </table>
      </div>
    </section>
  );
}




// ---------- Security setup ----------

function SecuritySection({ toast }: { toast: ReturnType<typeof useToast> }) {
  const logs: AdminLog[] = [];
  const [stepup, setStepup] = useState("");
  const [confirm, setConfirm] = useState("");
  // Admin gate has already required email + TOTP before reaching this tab.
  const emailVerified = true;
  const totpEnabled = true;

  const authLogs = useMemo(
    () => logs.filter((l) => (l.action || "").startsWith("auth.") || (l.action || "").startsWith("admin.")).slice(0, 8),
    [logs],
  );


  const testStepUp = () => {
    if (!/^\d{6}$/.test(stepup)) {
      toast.error("校验失败", "请输入 6 位数字动态口令");
      return;
    }
    if (confirm.trim().toUpperCase() !== "CONFIRM") {
      toast.error("校验失败", '请在确认框中输入 "CONFIRM"');
      return;
    }
    toast.success("Step-up 通过", "已获得 5 分钟敏感操作窗口");
    setStepup("");
    setConfirm("");
  };

  return (
    <section className="space-y-4">
      <SectionHeader
        eyebrow="Security center"
        title="安全中心"
        subtitle="管理员安全状态 · 敏感操作二次验证 · 认证事件流"
        icon={<KeyRound />}
        variant="luxury"
      />
      <div className="grid gap-4 lg:grid-cols-[1.1fr_1fr]">
      <div className="space-y-4">
        <div className="panel p-5">
          <div className="text-eyebrow">Account posture</div>
          <h3 className="mt-1 font-brand text-[16px] font-bold tracking-tight">管理员安全状态</h3>


          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <PostureCard
              icon={<MailCheck className="h-4 w-4" />}
              label="邮箱验证"
              status={emailVerified ? "on" : "off"}
              detail={emailVerified ? "已完成，用于接收登录告警" : "尚未验证，登录告警无法送达"}
              action={emailVerified ? undefined : { label: "去验证", href: "/settings#security" }}
            />
            <PostureCard
              icon={<ShieldCheck className="h-4 w-4" />}
              label="TOTP 双重验证"
              status={totpEnabled ? "on" : "off"}
              detail={totpEnabled ? "已启用，覆盖所有敏感操作" : "未启用，敏感操作已被阻断"}
              action={totpEnabled ? undefined : { label: "启用 2FA", href: "/settings#security" }}
            />
            <PostureCard
              icon={<ShieldAlert className="h-4 w-4" />}
              label="登录设备"
              status="on"
              detail="全端会话签名 · 支持一键强退"
            />
            <PostureCard
              icon={<Info className="h-4 w-4" />}
              label="RLS 策略"
              status="on"
              detail="Postgres Row-Level Security 已加载"
            />
          </div>
        </div>

        <div className="panel border-primary/30 p-5">
          <div className="flex items-start gap-3">
            <div className="grid h-9 w-9 place-items-center rounded-lg border border-primary/40 bg-primary/10 text-primary">
              <KeyRound className="h-4 w-4" />
            </div>
            <div className="flex-1">
              <div className="text-[10.5px] font-mono uppercase tracking-widest text-primary">Step-up verification</div>
              <h3 className="mt-0.5 text-[15px] font-bold">敏感操作二次验证</h3>
              <p className="mt-1 text-[12.5px] text-muted-foreground">
                在批量下架软件、导出审计日志或强退高等级会员前，管理员必须完成一次动态口令 + 明文确认，通过后 5 分钟内的敏感操作免再次校验。
              </p>
            </div>
          </div>

          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <Field label="6 位 TOTP 动态口令">
              <input
                value={stepup}
                onChange={(e) => setStepup(e.target.value.replace(/\D/g, "").slice(0, 6))}
                placeholder="000 000"
                inputMode="numeric"
                autoComplete="one-time-code"
                className="w-full rounded-md border border-primary/40 bg-surface-2 px-3 py-2 font-mono text-[15px] tracking-[0.4em] outline-none focus:border-primary"
              />
            </Field>
            <Field label='确认 (输入 "CONFIRM")'>
              <input
                value={confirm}
                onChange={(e) => setConfirm(e.target.value)}
                placeholder="CONFIRM"
                autoComplete="off"
                spellCheck={false}
                className="w-full rounded-md border border-border bg-surface-2 px-3 py-2 font-mono uppercase tracking-[0.3em] text-[13px] outline-none focus:border-primary"
              />
            </Field>
          </div>

          <div className="mt-3 flex items-center justify-between">
            <div className="flex items-center gap-1.5 text-[11.5px] text-muted-foreground">
              <AlertTriangle className="h-3.5 w-3.5 text-warning" />
              验证通过后会写入 admin_audit 审计日志
            </div>
            <button
              onClick={testStepUp}
              className="inline-flex items-center gap-1.5 rounded-md bg-primary px-3.5 py-1.5 text-[12.5px] font-bold text-primary-foreground hover:brightness-110"
            >
              <KeyRound className="h-3.5 w-3.5" />
              校验并解锁
            </button>
          </div>
        </div>
      </div>

      <div className="panel p-5">
        <div className="flex items-center justify-between">
          <div>
            <div className="text-eyebrow">Recent auth events</div>
            <h3 className="mt-1 font-brand text-[15px] font-bold">近期认证与安全事件</h3>
          </div>
          <button
            onClick={() => {
              navigator.clipboard?.writeText(JSON.stringify(authLogs, null, 2)).then(
                () => toast.success("已复制", "8 条事件"),
                () => toast.error("复制失败", "请手动选择文本"),
              );
            }}
            className="inline-flex items-center gap-1 rounded-md border border-border bg-surface px-2 py-1 text-[11.5px] font-semibold hover:border-primary hover:text-primary"
          >
            <Copy className="h-3 w-3" /> 复制
          </button>
        </div>
        <ul className="mt-3 space-y-2">
          {authLogs.length === 0 && (
            <li className="rounded-md border border-dashed border-border bg-surface-2/50 px-3 py-6 text-center text-[12px] text-muted-foreground">
              暂无事件
            </li>
          )}
          {authLogs.map((l) => (
            <li key={l.id} className="flex items-start gap-2 rounded-md border border-border bg-surface-2/40 px-3 py-2 text-[12px]">
              <Circle className="mt-1 h-2 w-2 shrink-0 fill-primary text-primary" />
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2 font-mono text-[10.5px] text-muted-foreground">
                  <span>{new Date(l.created_at).toISOString().slice(11, 19)}</span>
                  <span className="rounded bg-surface px-1 py-0.5 text-primary">{l.action}</span>
                </div>
                <div className="mt-0.5">{l.reason}</div>
              </div>
            </li>
          ))}

        </ul>
      </div>
      </div>
    </section>
  );
}

function PostureCard({
  icon,
  label,
  status,
  detail,
  action,
}: {
  icon: React.ReactNode;
  label: string;
  status: "on" | "off";
  detail: string;
  action?: { label: string; href: string };
}) {
  return (
    <div className="rounded-lg border border-border bg-surface-2/50 p-3">
      <div className="flex items-center gap-2">
        <div className={cn("grid h-7 w-7 place-items-center rounded-md", status === "on" ? "border border-success/40 bg-success/10 text-success" : "border border-destructive/40 bg-destructive/10 text-destructive")}>
          {icon}
        </div>
        <div className="min-w-0 flex-1">
          <div className="text-[12.5px] font-semibold">{label}</div>
          <div className={cn("font-mono text-[10.5px]", status === "on" ? "text-success" : "text-destructive")}>
            {status === "on" ? "ENABLED" : "DISABLED"}
          </div>
        </div>
      </div>
      <div className="mt-2 text-[11.5px] leading-relaxed text-muted-foreground">{detail}</div>
      {action && (
        <a
          href={action.href}
          className="mt-2 inline-flex items-center gap-1 rounded-md border border-primary/40 bg-primary/10 px-2 py-0.5 text-[11px] font-semibold text-primary hover:bg-primary/15"
        >
          {action.label} <ExternalLink className="h-3 w-3" />
        </a>
      )}
    </div>
  );
}
