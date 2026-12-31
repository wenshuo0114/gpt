import { Link, useRouterState } from "@tanstack/react-router";
import type { ReactNode, PointerEvent as ReactPointerEvent } from "react";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  Home,
  Languages,
  MessagesSquare,
  Plug,
  FlaskConical,
  Crown,
  ShieldCheck,
  Settings as SettingsIcon,
  LogOut,
  Menu,
  X,
  PlugZap,
  LockKeyhole,
  Clock3,
  ArrowLeftRight,
  PanelLeftOpen,
  PanelLeft,
  Camera,
  LifeBuoy,
  UserSquare2,
  UsersRound,
  Sparkles,
  Megaphone,
  Zap,
  Shield,
  TrendingUp,
  ShieldAlert,
  Phone,
  AudioLines,
  Clapperboard,
  ChevronDown,
  ChevronUp,
  Pin,
  ScrollText,
  Lock,
} from "lucide-react";
import { useI18n } from "@/lib/i18n";
import { useAppStore } from "@/lib/app-store";
import { ApiDrawer } from "./api-drawer";
import { UILanguagePicker } from "./ui-language-picker";
import { ShuogptLogo } from "./shuogpt-logo";
import { useSupport } from "./support-drawer";
import { DevThemeTuner } from "./dev-theme-tuner";
import { cn } from "@/lib/utils";
import { fileToAvatarDataUrl, loadLocalAvatar, saveLocalAvatar } from "@/lib/local-avatar";
import {
  clearDevAuthBypass,
  devAuthBypassMinutesLeft,
  ensureDevAuthBypass,
  isDevAuthBypassActive,
} from "@/lib/dev-auth-bypass";
import {
  CONTACT_BETA_LOCK_DETAIL,
  isContactBetaSurfaceOnly,
} from "@/lib/contact-beta-surface";

export interface AppShellProps {
  children: ReactNode;
  title?: string;
  subtitle?: string;
  toolbar?: ReactNode;
  /** When true, this route requires an authenticated user; unauthenticated
   * visitors see a small "sign in on home" notice instead of the page body. */
  requireAuth?: boolean;
}

export function AppShell({
  children,
  title,
  subtitle,
  toolbar,
  requireAuth = true,
}: AppShellProps) {
  const { t, locale, setLocale } = useI18n();
  const { user, entitlements, signOut } = useAppStore();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const [mobileOpen, setMobileOpen] = useState(false);
  const [apiOpen, setApiOpen] = useState(false);
  // SSR + first client paint MUST match (no localStorage/matchMedia in useState init),
  // or React hydration hits insertBefore / NotFound parentNode errors.
  const [collapsed, setCollapsed] = useState(false);
  const [navHidden, setNavHidden] = useState(false);
  const [sidebarW, setSidebarW] = useState(288);
  const [mounted, setMounted] = useState(false);
  const [authBypassMin, setAuthBypassMin] = useState(0);
  /** Fixed-position tip for collapsed rail (avoids overflow clipping). */
  type PremiumBadge = "member" | "lab" | "pro" | "vip" | "svip";
  const [railTip, setRailTip] = useState<null | {
    label: string;
    top: number;
    left: number;
    premium?: boolean;
    badge?: PremiumBadge;
  }>(null);
  const sidebarRef = useRef<HTMLElement>(null);
  const support = useSupport();
  const dragRef = useRef<{ startX: number; startW: number } | null>(null);
  const avatarInputRef = useRef<HTMLInputElement>(null);
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  const [planOpen, setPlanOpen] = useState(true);
  const [planPinned, setPlanPinned] = useState(false);
  const RAIL_W = 76;
  const SIDEBAR_MIN = 200;
  const SIDEBAR_MAX = 420;

  useEffect(() => {
    setMounted(true);
    try {
      const mode = localStorage.getItem("mgpt.sidebar.mode");
      if (mode === "hidden") {
        setNavHidden(true);
        setCollapsed(false);
      } else if (mode === "icon" || localStorage.getItem("mgpt.sidebar.collapsed") === "1") {
        setNavHidden(false);
        setCollapsed(true);
      } else if (mode === "expanded" || localStorage.getItem("mgpt.sidebar.collapsed") === "0") {
        setNavHidden(false);
        setCollapsed(false);
      } else if (typeof window !== "undefined" && !window.matchMedia("(min-width: 1024px)").matches) {
        setCollapsed(true);
      }
      const n = Number(localStorage.getItem("mgpt.sidebar.width"));
      if (Number.isFinite(n) && n >= SIDEBAR_MIN && n <= SIDEBAR_MAX) setSidebarW(n);
      setPlanPinned(localStorage.getItem("mgpt.sidebar.planPinned") === "1");
    } catch {
      /* ignore */
    }
    ensureDevAuthBypass();
    setAuthBypassMin(devAuthBypassMinutesLeft());
    const id = window.setInterval(() => setAuthBypassMin(devAuthBypassMinutesLeft()), 15_000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    if (!planOpen || planPinned || collapsed) return;
    const id = window.setTimeout(() => setPlanOpen(false), 3000);
    return () => window.clearTimeout(id);
  }, [planOpen, planPinned, collapsed]);

  const togglePlanPin = () => {
    setPlanPinned((prev) => {
      const next = !prev;
      try {
        localStorage.setItem("mgpt.sidebar.planPinned", next ? "1" : "0");
      } catch {
        /* ignore */
      }
      if (next) setPlanOpen(true);
      return next;
    });
  };
  const skipAuthWall = Boolean(user) || (mounted && isDevAuthBypassActive());
  useEffect(() => {
    if (!user) {
      setAvatarUrl(null);
      return;
    }
    setAvatarUrl(loadLocalAvatar(user.id, user.avatar));
  }, [user?.id, user?.avatar]);

  const showRailTip = (el: HTMLElement, label: string, premium?: boolean, badge?: PremiumBadge) => {
    if (!collapsed) return;
    const r = el.getBoundingClientRect();
    setRailTip({
      label,
      top: r.top + r.height / 2,
      left: r.right + 10,
      premium,
      badge,
    });
  };
  const hideRailTip = () => setRailTip(null);

  const premiumBadgeLabel = (badge: PremiumBadge) => {
    if (badge === "member") return t("premium.member_badge");
    if (badge === "lab") return t("premium.lab_badge");
    if (badge === "pro") return t("premium.pro_badge");
    if (badge === "vip") return t("premium.vip_badge");
    return t("premium.svip_badge");
  };

  /** 会员入口=玫紫 · 实验室=青蓝 · 中级档=青蓝文案「中级」· 高级档=琥珀「高级」 */
  const premiumBadgeClass = (badge: PremiumBadge) => {
    if (badge === "member") {
      return "bg-fuchsia-500/14 text-fuchsia-800 ring-1 ring-fuchsia-400/35 dark:text-fuchsia-200";
    }
    if (badge === "lab" || badge === "pro") {
      return "bg-sky-500/15 text-sky-800 ring-1 ring-sky-400/40 dark:text-sky-200";
    }
    if (badge === "vip") {
      return "bg-gradient-to-r from-amber-500/25 to-yellow-400/20 text-amber-800 ring-1 ring-amber-400/40 dark:text-amber-200";
    }
    return "bg-warning/15 text-warning ring-1 ring-warning/35";
  };

  const persistMode = (next: "expanded" | "icon" | "hidden") => {
    try {
      localStorage.setItem("mgpt.sidebar.mode", next);
      localStorage.setItem("mgpt.sidebar.collapsed", next === "icon" ? "1" : "0");
    } catch {
      /* ignore */
    }
  };

  const setCollapsedPersist = (next: boolean) => {
    setNavHidden(false);
    setCollapsed(next);
    persistMode(next ? "icon" : "expanded");
  };
  const expandNav = () => {
    setNavHidden(false);
    setCollapsed(false);
    persistMode("expanded");
  };
  const toggleCollapsed = () => {
    if (navHidden || collapsed) {
      expandNav();
      return;
    }
    setCollapsedPersist(true);
  };
  const hideNav = () => {
    setNavHidden(true);
    setCollapsed(false);
    persistMode("hidden");
    setMobileOpen(false);
  };

  const applyDragWidth = (raw: number) => {
    if (raw < 40) {
      setNavHidden(true);
      setCollapsed(false);
      return;
    }
    if (raw < 160) {
      setNavHidden(false);
      setCollapsed(true);
      return;
    }
    setNavHidden(false);
    setCollapsed(false);
    setSidebarW(Math.min(SIDEBAR_MAX, Math.max(SIDEBAR_MIN, raw)));
  };

  const onSidebarDragStart = (e: ReactPointerEvent) => {
    e.preventDefault();
    const startW = navHidden ? 0 : collapsed ? RAIL_W : sidebarW;
    dragRef.current = { startX: e.clientX, startW };
    (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
  };
  const onSidebarDragMove = (e: ReactPointerEvent) => {
    if (!dragRef.current) return;
    applyDragWidth(dragRef.current.startW + (e.clientX - dragRef.current.startX));
  };
  const onSidebarDragEnd = (e?: ReactPointerEvent) => {
    if (!dragRef.current) return;
    const raw = e
      ? dragRef.current.startW + (e.clientX - dragRef.current.startX)
      : navHidden
        ? 0
        : collapsed
          ? RAIL_W
          : sidebarW;
    dragRef.current = null;
    applyDragWidth(raw);
    persistMode(raw < 40 ? "hidden" : raw < 160 ? "icon" : "expanded");
    if (raw >= 160) {
      try {
        localStorage.setItem("mgpt.sidebar.width", String(Math.min(SIDEBAR_MAX, Math.max(SIDEBAR_MIN, raw))));
      } catch {
        /* ignore */
      }
    }
  };

  // Only auto-collapse when expanding from the mobile drawer — not on wide desktop.
  // Desktop: stay expanded until user hits the collapse control (so 令牌 keeps its label).


  const nav: {
    to: string;
    label: string;
    icon: typeof Home;
    exact?: boolean;
    premium?: boolean;
    group?: "premium";
    /** member=会员 · pro=PRO · vip=高级 — never collapse all to "PRO" */
    badge?: PremiumBadge;
  }[] = (() => {
    const surfaceOnly = isContactBetaSurfaceOnly() && !user?.isAdmin;
    if (surfaceOnly) {
      return [
        { to: "/contact", label: t("nav.contact"), icon: Phone },
        { to: "/terms", label: t("nav.terms"), icon: ScrollText, exact: true },
      ];
    }
    return [
    { to: "/", label: t("nav.workbench"), icon: Home, exact: true },
    { to: "/translate", label: t("nav.translate"), icon: Languages },
    { to: "/bridge", label: t("nav.bridge"), icon: ArrowLeftRight },
    { to: "/chat", label: t("nav.chat"), icon: MessagesSquare },
    { to: "/personas", label: t("nav.personas"), icon: UserSquare2 },
    { to: "/apps", label: t("nav.apps"), icon: Plug },
    { to: "/history", label: t("nav.history"), icon: Clock3 },
    { to: "/settings", label: t("nav.settings"), icon: SettingsIcon },
    { to: "/tokens", label: t("nav.tokens"), icon: Sparkles },
    // ---- premium block: 实验室置顶（角标「实验室」）；会员入口在下；与档位「中级/高级」分开 ----
    { to: "/ai-lab", label: t("nav.ailab"), icon: FlaskConical, premium: true, group: "premium", badge: "lab" },
    { to: "/voice-lab", label: t("nav.voicelab"), icon: AudioLines, premium: true, group: "premium", badge: "lab" },
    { to: "/media-lab", label: t("nav.medialab"), icon: Clapperboard, premium: true, group: "premium", badge: "lab" },
    { to: "/accounts", label: t("nav.accounts"), icon: UsersRound, premium: true, group: "premium", badge: "member" },
    { to: "/contact", label: t("nav.contact"), icon: Phone, premium: true, group: "premium", badge: "member" },
    { to: "/plans", label: t("nav.plans"), icon: Crown, premium: true, group: "premium", badge: "member" },
    ...(user?.isAdmin
      ? [{ to: "/admin/login", label: t("nav.admin"), icon: ShieldAlert }]
      : []),
    ];
  })();

  const surfaceOnlyNav = isContactBetaSurfaceOnly() && !user?.isAdmin;
  const homePath = surfaceOnlyNav ? "/contact" : "/";


  const isActive = (to: string, exact?: boolean) =>
    exact ? pathname === to : pathname === to || pathname.startsWith(to + "/");

  // Contract: take the higher of entitlements vs session user so VIP unlock
  // reflects immediately across sidebar / feature gates.
  const effectiveTier = (() => {
    const a = entitlements?.tier;
    const b = user?.tier;
    if (!a && !b) return "free" as const;
    if (!a) return b!;
    if (!b) return a;
    const rank = { free: 0, starter: 1, pro: 2, elite: 3 } as const;
    return rank[a] >= rank[b] ? a : b;
  })();
  const tierLabel = user
    ? effectiveTier === "elite"
      ? t("plans.elite")
      : effectiveTier === "pro"
      ? t("plans.pro")
      : effectiveTier === "starter"
      ? t("plans.starter")
      : t("plans.free")
    : t("plans.free");

  /** Short tag: 免费 / 初级 / 中级 / 高级 — 对齐 plans.* 档位名，不与实验室角标混用. */
  const tierTag =
    effectiveTier === "elite"
      ? t("premium.tier_tag.elite")
      : effectiveTier === "pro"
        ? t("premium.tier_tag.pro")
        : effectiveTier === "starter"
          ? t("premium.tier_tag.starter")
          : t("premium.tier_tag.free");
  const tierTagBadge: PremiumBadge | "free" =
    effectiveTier === "elite" ? "vip" : effectiveTier === "pro" ? "pro" : effectiveTier === "starter" ? "member" : "free";

  const tips = [
    { icon: ShieldCheck, text: t("tip.security"), color: "text-primary", highlight: true },
    { icon: Sparkles, text: t("tip.models"), color: "text-warning" },
    { icon: Zap, text: t("tip.topup"), color: "text-success" },
    { icon: TrendingUp, text: t("tip.elite"), color: "text-destructive" },
    { icon: Megaphone, text: t("tip.langs"), color: "text-primary" },
  ];

  const [tipIndex, setTipIndex] = useState(0);
  const [tipsPaused, setTipsPaused] = useState(false);
  useEffect(() => {
    if (tipsPaused) return;
    const id = setInterval(() => setTipIndex((i) => (i + 1) % tips.length), 4500);
    return () => clearInterval(id);
  }, [tipsPaused, tips.length]);

  return (
    <div className="flex min-h-screen bg-background text-foreground">
      {/* Sidebar */}
      <aside
        ref={sidebarRef}
        style={
          navHidden
            ? { width: 0 }
            : !collapsed
              ? { width: sidebarW }
              : undefined
        }
        className={cn(
          "fixed inset-y-0 left-0 z-40 flex shrink-0 flex-col border-r border-sidebar-border bg-sidebar text-sidebar-foreground transition-[transform,width] lg:sticky lg:top-0 lg:h-screen lg:translate-x-0",
          mobileOpen ? "translate-x-0" : "-translate-x-full",
          collapsed && !navHidden ? "w-[76px]" : "",
          navHidden && "pointer-events-none overflow-hidden border-0",
        )}
        aria-hidden={navHidden || undefined}
      >
        <div
          className={cn(
            "flex border-b border-sidebar-border",
            collapsed ? "flex-col items-center gap-1.5 px-2 py-2.5" : "h-14 items-center gap-2 px-3 lg:px-4",
          )}
        >
          <Link
            to={homePath}
            className={cn("flex min-w-0 items-center gap-2.5 hover:opacity-90", collapsed ? "" : "flex-1")}
            title="SHUO GPT"
          >
            <div className="grid h-9 w-9 shrink-0 place-items-center rounded-lg border border-primary/40 text-primary">
              <ShuogptLogo className="h-5 w-5" />
            </div>
            {!collapsed && (
              <div className="min-w-0">
                <div className="truncate text-sm font-black tracking-[0.14em]">SHUO GPT</div>
                <div className="truncate text-[10px] text-muted-foreground">
                  {t("brand.tagline")}
                </div>
              </div>
            )}
          </Link>
          <button
            aria-label="Close menu"
            onClick={() => setMobileOpen(false)}
            className="rounded-md p-1.5 text-muted-foreground hover:bg-muted lg:hidden"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <nav className={cn("mt-2 flex-1 space-y-0.5 overflow-y-auto scrollbar-sidebar", collapsed ? "px-2" : "px-3")}>
          {nav.filter((n) => n.group !== "premium").map((item) => {
            const Icon = item.icon;
            const active = isActive(item.to, item.exact);
            return (
              <Link
                key={item.to}
                to={item.to as "/"}
                onClick={() => {
                  setMobileOpen(false);
                  hideRailTip();
                  // Desktop: keep expanded/collapsed as user set — do not auto-collapse.
                }}
                onMouseEnter={(e) => showRailTip(e.currentTarget, item.label)}
                onMouseLeave={hideRailTip}
                onFocus={(e) => showRailTip(e.currentTarget, item.label)}
                onBlur={hideRailTip}
                aria-label={item.label}
                className={cn(
                  "group relative flex items-center rounded-lg text-[13.5px] font-medium transition-colors",
                  collapsed ? "justify-center px-2 py-2.5" : "gap-3 px-3 py-2.5",
                  active
                    ? "bg-sidebar-accent text-sidebar-accent-foreground"
                    : "text-sidebar-foreground/80 hover:bg-sidebar-accent/50 hover:text-sidebar-foreground",
                )}
              >
                <Icon
                  className={cn(
                    "h-4 w-4 shrink-0",
                    active ? "text-primary" : "text-muted-foreground",
                  )}
                />
                {!collapsed && <span className="flex-1 truncate">{item.label}</span>}
                {!collapsed && active && (
                  <span className="h-1.5 w-1.5 rounded-full bg-primary shadow-[0_0_10px_var(--color-primary)]" />
                )}
              </Link>
            );
          })}
        </nav>

        {/* 尊享区钉在侧栏下部：跟套餐/头像同区，主导航更干净 */}
        <div className={cn("shrink-0", collapsed ? "px-2" : "px-3")}>
          <div
            className={cn(
              "relative mb-2 overflow-hidden rounded-xl border border-primary/25 bg-gradient-to-br from-primary/[0.12] via-fuchsia-500/[0.06] to-transparent",
              collapsed ? "p-1.5" : "p-2 pt-3",
            )}
          >
            {!collapsed && (
              <div className="mb-1.5 flex items-center gap-1.5 px-0.5">
                <span className="inline-flex items-center gap-1 rounded-md bg-primary/15 px-1.5 py-0.5 text-[9px] font-black uppercase tracking-[0.16em] text-primary">
                  <Sparkles className="h-2.5 w-2.5 fill-primary" />
                  {t("premium.club")}
                </span>
                <span className="h-px flex-1 bg-gradient-to-r from-primary/35 to-transparent" />
              </div>
            )}
            {collapsed && (
              <div className="mb-1 flex justify-center">
                <Sparkles className="h-3 w-3 text-primary" aria-hidden />
              </div>
            )}
            <div className="space-y-0.5">
              {nav.filter((n) => n.group === "premium").map((item) => {
                const Icon = item.icon;
                const active = isActive(item.to, item.exact);
                const badge = item.badge ?? "member";
                return (
                  <Link
                    key={item.to}
                    to={item.to as "/"}
                    onClick={() => {
                      setMobileOpen(false);
                      hideRailTip();
                    }}
                    onMouseEnter={(e) => showRailTip(e.currentTarget, item.label, true, badge)}
                    onMouseLeave={hideRailTip}
                    onFocus={(e) => showRailTip(e.currentTarget, item.label, true, badge)}
                    onBlur={hideRailTip}
                    aria-label={item.label}
                    className={cn(
                      "group relative flex items-center rounded-lg text-[13px] font-semibold transition-all",
                      collapsed ? "justify-center px-2 py-2" : "gap-3 px-2.5 py-2",
                      active
                        ? "bg-primary/15 text-primary ring-1 ring-inset ring-primary/40"
                        : "text-sidebar-foreground/90 hover:bg-primary/10 hover:text-primary",
                    )}
                  >
                    <Icon className={cn("h-4 w-4 shrink-0", active ? "text-primary" : "text-primary/85")} />
                    {!collapsed && (
                      <>
                        <span className="min-w-0 flex-1 truncate tracking-[0.01em]">{item.label}</span>
                        {/* 角标固定宽右对齐：选中也保留，避免「实验室/会员」列跳动 */}
                        <span
                          className={cn(
                            "inline-flex w-[3.25rem] shrink-0 items-center justify-center rounded-full px-1 py-0.5 text-[9px] font-bold tracking-wide",
                            premiumBadgeClass(badge),
                          )}
                        >
                          <span className="font-brand">{premiumBadgeLabel(badge)}</span>
                        </span>
                      </>
                    )}
                  </Link>
                );
              })}
            </div>
          </div>
        </div>

        {user ? (
          <>
            {!collapsed && (
              planOpen || planPinned ? (
              <div
                className={cn(
                  "mx-3 mb-3 overflow-hidden rounded-xl border p-3 transition-colors",
                  effectiveTier === "elite" &&
                    "border-amber-400/45 bg-gradient-to-br from-amber-500/15 via-surface-2 to-primary/10 shadow-[inset_0_1px_0_rgba(251,191,36,0.2),0_8px_24px_-12px_rgba(245,158,11,0.35)]",
                  effectiveTier === "pro" &&
                    "border-primary/40 bg-gradient-to-br from-primary/15 via-surface-2 to-secondary/10 shadow-[0_8px_22px_-14px_rgba(37,99,235,0.45)]",
                  effectiveTier === "starter" &&
                    "border-emerald-500/35 bg-gradient-to-br from-emerald-500/12 via-surface-2 to-surface",
                  effectiveTier === "free" && "border-sidebar-border bg-surface-2",
                )}
              >
                <div className="flex items-center justify-between gap-2 text-[11px]">
                  <span
                    className={cn(
                      "text-eyebrow",
                      effectiveTier === "elite" && "text-amber-700 dark:text-amber-300",
                      effectiveTier === "pro" && "text-primary",
                      effectiveTier === "starter" && "text-emerald-700 dark:text-emerald-300",
                    )}
                  >
                    {t("workbench.plan")}
                  </span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={togglePlanPin}
                      aria-pressed={planPinned}
                      aria-label={planPinned ? t("shell.plan_unpin") : t("shell.plan_pin")}
                      title={planPinned ? t("shell.plan_unpin") : t("shell.plan_pin")}
                      className={cn(
                        "grid h-6 w-6 place-items-center rounded-md transition",
                        planPinned
                          ? "bg-primary/15 text-primary"
                          : "text-muted-foreground hover:bg-muted hover:text-foreground",
                      )}
                    >
                      <Pin className={cn("h-3 w-3", planPinned && "fill-current")} />
                    </button>
                    {!planPinned && (
                      <button
                        type="button"
                        onClick={() => setPlanOpen(false)}
                        aria-label={t("shell.plan_collapse")}
                        title={t("shell.plan_collapse")}
                        className="grid h-6 w-6 place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
                      >
                        <ChevronUp className="h-3.5 w-3.5" />
                      </button>
                    )}
                    <span
                      className={cn(
                        "inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-brand text-[10px] font-bold uppercase tracking-[0.14em]",
                        tierTagBadge === "vip" && premiumBadgeClass("vip"),
                        tierTagBadge === "pro" && premiumBadgeClass("pro"),
                        tierTagBadge === "member" && premiumBadgeClass("member"),
                        tierTagBadge === "free" && "bg-muted text-muted-foreground",
                      )}
                    >
                      {effectiveTier === "elite" && <Crown className="h-3 w-3 text-amber-500" />}
                      {effectiveTier === "pro" && <Crown className="h-3 w-3 text-sky-600" />}
                      {tierTag}
                    </span>
                  </div>
                </div>
                <div
                  className={cn(
                    "mt-1.5 text-sm font-semibold tracking-tight",
                    effectiveTier === "elite" &&
                      "font-brand text-[15px] font-bold text-amber-900 dark:text-amber-100",
                    effectiveTier === "pro" && "font-brand text-[14.5px] font-bold text-primary",
                    effectiveTier === "starter" &&
                      "font-brand text-[14.5px] font-bold text-emerald-800 dark:text-emerald-200",
                  )}
                >
                  {entitlements?.planName ?? tierLabel}
                </div>
                {entitlements && (
                  <>
                    <div
                      className={cn(
                        "mt-2 h-1.5 overflow-hidden rounded-full",
                        effectiveTier === "elite" ? "bg-amber-500/20" : "bg-muted",
                      )}
                    >
                      <div
                        className={cn(
                          "h-full rounded-full transition-all",
                          effectiveTier === "elite" &&
                            "bg-gradient-to-r from-amber-500 via-yellow-400 to-amber-300",
                          effectiveTier === "pro" &&
                            "bg-gradient-to-r from-primary to-secondary",
                          effectiveTier === "starter" &&
                            "bg-gradient-to-r from-emerald-500 to-teal-400",
                          effectiveTier === "free" &&
                            "bg-gradient-to-r from-muted-foreground/50 to-muted-foreground/30",
                        )}
                        style={{
                          width: `${Math.min(
                            100,
                            (entitlements.charsUsed / Math.max(1, entitlements.charsIncluded)) * 100,
                          )}%`,
                        }}
                      />
                    </div>
                    <div className="mt-1.5 flex justify-between font-brand text-[10.5px] tabular-nums text-muted-foreground">
                      <span>{formatChars(entitlements.charsUsed)}</span>
                      <span>{formatChars(entitlements.charsIncluded)}</span>
                    </div>
                  </>
                )}
              </div>
              ) : (
              <button
                type="button"
                onClick={() => setPlanOpen(true)}
                className={cn(
                  "mx-3 mb-2 flex w-[calc(100%-1.5rem)] items-center gap-2 rounded-lg border px-2.5 py-1.5 text-left transition hover:brightness-[1.02]",
                  effectiveTier === "elite" && "border-amber-400/40 bg-amber-500/10",
                  effectiveTier === "pro" && "border-sky-400/35 bg-sky-500/10",
                  effectiveTier === "starter" && "border-fuchsia-400/35 bg-fuchsia-500/10",
                  effectiveTier === "free" && "border-sidebar-border bg-surface-2",
                )}
                aria-label={t("shell.plan_expand")}
                title={t("shell.plan_expand")}
              >
                <span className="min-w-0 flex-1 truncate text-[11px] font-semibold">
                  {entitlements?.planName ?? tierLabel}
                </span>
                <span
                  className={cn(
                    "shrink-0 rounded-full px-1.5 py-0.5 font-brand text-[9px] font-bold uppercase tracking-widest",
                    tierTagBadge === "vip" && premiumBadgeClass("vip"),
                    tierTagBadge === "pro" && premiumBadgeClass("pro"),
                    tierTagBadge === "member" && premiumBadgeClass("member"),
                    tierTagBadge === "free" && "bg-muted text-muted-foreground",
                  )}
                >
                  {tierTag}
                </span>
                <ChevronDown className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
              </button>
              )
            )}
            {/* Collapsed: tiny tier gem on avatar — color encodes VIP / PRO / 会员 */}
            <div className={cn("flex items-center overflow-visible border-t border-sidebar-border py-3", collapsed ? "flex-col justify-center px-2" : "gap-2 px-3")}>
              <input
                ref={avatarInputRef}
                type="file"
                accept="image/*"
                className="sr-only"
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  e.target.value = "";
                  if (!file || !user) return;
                  try {
                    const dataUrl = await fileToAvatarDataUrl(file);
                    saveLocalAvatar(user.id, dataUrl);
                    setAvatarUrl(dataUrl);
                  } catch {
                    /* ignore invalid files */
                  }
                }}
              />
              <button
                type="button"
                onClick={() => avatarInputRef.current?.click()}
                aria-label={t("shell.change_avatar")}
                title={t("shell.change_avatar")}
                className={cn(
                  "avatar-glow group relative grid h-9 w-9 shrink-0 place-items-center rounded-full bg-surface-2 text-[11px] font-bold uppercase text-foreground",
                  effectiveTier === "elite" && "avatar-glow--elite",
                  effectiveTier === "pro" && "avatar-glow--pro",
                  effectiveTier === "starter" && "avatar-glow--starter",
                  effectiveTier === "free" && "avatar-glow--free",
                )}
              >
                {avatarUrl ? (
                  <img src={avatarUrl} alt="" className="h-full w-full rounded-full object-cover" />
                ) : (
                  user.name.slice(0, 2)
                )}
                <span className="absolute inset-0 grid place-items-center rounded-full bg-black/45 text-white opacity-0 transition-opacity group-hover:opacity-100">
                  <Camera className="h-3.5 w-3.5" />
                </span>
              </button>
              {collapsed ? (
                <button
                  type="button"
                  onClick={signOut}
                  aria-label={t("auth.signout")}
                  title={t("auth.signout")}
                  className="mt-2 grid h-8 w-8 place-items-center rounded-lg text-muted-foreground transition hover:bg-muted hover:text-foreground"
                >
                  <LogOut className="h-4 w-4" />
                </button>
              ) : (
                <>
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-semibold">{user.name}</div>
                    <div className="truncate text-[11px] text-muted-foreground">{user.email}</div>
                  </div>
                  <button
                    onClick={signOut}
                    aria-label={t("auth.signout")}
                    className="rounded-md p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground"
                  >
                    <LogOut className="h-4 w-4" />
                  </button>
                </>
              )}
            </div>
          </>
        ) : (
          <div className={cn("border-t border-sidebar-border py-2.5", collapsed ? "px-2" : "px-3")}>
            <Link
              to="/auth"
              search={{ mode: "login" }}
              title={t("auth.signin")}
              className={cn(
                "flex items-center justify-center gap-2 rounded-lg bg-primary text-[12.5px] font-bold text-primary-foreground hover:brightness-110",
                collapsed ? "h-9 w-full px-0" : "px-3 py-2",
              )}
            >
              {collapsed ? <LockKeyhole className="h-4 w-4" /> : t("auth.signin")}
            </Link>
          </div>
        )}
        {/* Drag handle — 三档：隐藏 / 图标 / 展开(200–420px 自由拖) */}
        <div
          role="separator"
          aria-orientation="vertical"
          aria-label={t("shell.resize_nav")}
          onPointerDown={onSidebarDragStart}
          onPointerMove={onSidebarDragMove}
          onPointerUp={onSidebarDragEnd}
          onPointerCancel={onSidebarDragEnd}
          className="absolute right-0 top-0 z-50 hidden h-full w-2 cursor-col-resize touch-none bg-primary/15 hover:bg-primary/40 lg:block after:absolute after:inset-y-0 after:left-1/2 after:w-px after:-translate-x-1/2 after:bg-sidebar-border after:content-[''] hover:after:bg-primary/70"
        />
      </aside>

      {navHidden && (
        <div
          role="separator"
          aria-orientation="vertical"
          aria-label={t("shell.resize_nav")}
          onPointerDown={onSidebarDragStart}
          onPointerMove={onSidebarDragMove}
          onPointerUp={onSidebarDragEnd}
          onPointerCancel={onSidebarDragEnd}
          className="fixed inset-y-0 left-0 z-40 hidden w-3 cursor-col-resize bg-primary/10 hover:bg-primary/40 lg:block"
        />
      )}

      {mobileOpen && (
        <button
          aria-label="Close overlay"
          onClick={() => setMobileOpen(false)}
          // Use black, not foreground — in dark theme foreground is light and looked like a white wash.
          className="fixed inset-0 z-30 bg-black/55 lg:hidden"
        />
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-50 flex h-12 items-center gap-2 border-b border-sidebar-border bg-background/90 px-3 backdrop-blur-xl sm:px-5 lg:h-14 lg:px-6">
          {/* Mobile open (sm / md / mobile drawer) */}
          <button
            type="button"
            onClick={() => setMobileOpen(true)}
            aria-label="Open menu"
            className="flex h-8 w-8 items-center justify-center rounded-md border border-border text-muted-foreground hover:bg-muted hover:text-foreground lg:hidden"
          >
            <Menu className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={toggleCollapsed}
            aria-label={collapsed || navHidden ? t("shell.expand_nav") : t("shell.collapse_nav")}
            title={collapsed || navHidden ? t("shell.expand_nav") : t("shell.collapse_nav")}
            className="relative z-50 flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-border text-muted-foreground hover:border-primary/60 hover:text-primary"
          >
            {collapsed || navHidden ? <PanelLeftOpen className="h-4 w-4" /> : <PanelLeft className="h-4 w-4" />}
          </button>

          <div className="min-w-0 flex-1">
            {title && (
              <h1 className="truncate text-[16px] sm:text-[17.5px] font-bold text-foreground tracking-tight">{title}</h1>
            )}
            {subtitle && (
              <div className="hidden truncate text-[13px] text-muted-foreground sm:block">{subtitle}</div>
            )}
          </div>

          {/* Tips: compact, right-aligned on large screens only — avoids empty center gap */}
          <div className="hidden max-w-xs shrink items-center xl:flex">
            <div
              className={cn(
                "relative flex max-w-full items-center gap-1.5 overflow-hidden rounded-full border px-2.5 py-1 text-[12px] font-medium",
                tips[tipIndex]?.highlight
                  ? "border-primary/35 bg-primary/8"
                  : "border-border bg-surface/80",
              )}
              aria-live="polite"
              aria-atomic="true"
              onMouseEnter={() => setTipsPaused(true)}
              onMouseLeave={() => setTipsPaused(false)}
            >
              {tips.map((tip, i) => {
                const Icon = tip.icon;
                return (
                  <div
                    key={tip.text}
                    className={cn(
                      "flex items-center gap-1.5 whitespace-nowrap transition-opacity duration-300",
                      i === tipIndex ? "opacity-100" : "absolute opacity-0",
                      tip.highlight ? "text-foreground" : "text-muted-foreground",
                    )}
                    aria-hidden={i !== tipIndex}
                  >
                    <Icon className={cn("h-3.5 w-3.5 shrink-0", tip.color)} />
                    <span className="max-w-[14rem] truncate">{tip.text}</span>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="flex shrink-0 flex-wrap items-center justify-end gap-1.5">
            {toolbar}
            <DevThemeTuner variant="inline" />
            <button
              onClick={() => support.open("support")}
              className="inline-flex items-center gap-1.5 rounded-md border border-border bg-surface px-2.5 py-1.5 text-[12.5px] font-medium hover:border-primary/60 hover:text-primary"
              title={t("shell.support_hint")}
              aria-label={t("shell.support")}
            >
              <LifeBuoy className="h-4 w-4 text-primary" />
              <span className="hidden sm:inline">{t("shell.support")}</span>
            </button>
            <button
              onClick={() => setApiOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-md border border-border bg-surface px-2.5 py-1.5 text-[12.5px] font-medium hover:border-border-strong"
              title={t("api.open")}
              aria-label={t("api.open")}
            >
              <PlugZap className="h-4 w-4 text-primary" />
              <span className="hidden sm:inline">{t("api.open")}</span>
            </button>
            <UILanguagePicker value={locale} onChange={(c) => setLocale(c)} />
            {user && (
              <button
                type="button"
                onClick={signOut}
                title={t("auth.signout")}
                aria-label={t("auth.signout")}
                className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-border bg-surface text-muted-foreground hover:border-destructive/60 hover:text-destructive lg:hidden"
              >
                <LogOut className="h-4 w-4" />
              </button>
            )}
          </div>

        </header>


        <main
          id="main-content"
          tabIndex={-1}
          className="min-w-0 flex-1 pb-[5.25rem] outline-none focus-visible:ring-2 focus-visible:ring-primary lg:pb-8 lg:pl-2 xl:pl-4"
        >
          {mounted && authBypassMin > 0 && !user ? (
            <div className="mx-3 mb-2 flex flex-wrap items-center justify-between gap-2 rounded-md border border-amber-500/40 bg-amber-500/10 px-3 py-1.5 text-[12px] text-amber-950 dark:text-amber-100 sm:mx-5 lg:mx-8">
              <span>
                {t("auth.bypass_notice").replace("{minutes}", String(authBypassMin))}
              </span>
              <button
                type="button"
                className="shrink-0 rounded border border-amber-600/40 px-2 py-0.5 font-semibold hover:bg-amber-500/20"
                onClick={() => {
                  clearDevAuthBypass();
                  setAuthBypassMin(0);
                }}
              >
                {t("auth.bypass_restore")}
              </button>
            </div>
          ) : null}
          {surfaceOnlyNav ? (
            <div className="mx-3 mb-3 flex items-start gap-2 rounded-lg border border-warning/40 bg-warning/10 px-3 py-2.5 text-[12.5px] text-warning sm:mx-5 lg:mx-8">
              <Lock className="mt-0.5 h-4 w-4 shrink-0" />
              <p>{CONTACT_BETA_LOCK_DETAIL}</p>
            </div>
          ) : null}
          {requireAuth && !skipAuthWall ? <ProtectedNotice homePath={homePath} /> : children}
        </main>
        
        {/* Mobile & Small-screen Bottom Dock Taskbar */}
        <MobileBottomTaskbar pathname={pathname} setMobileOpen={setMobileOpen} surfaceOnly={surfaceOnlyNav} />
      </div>

      <ApiDrawer open={apiOpen} onClose={() => setApiOpen(false)} />

      {/* Collapsed rail labels — only after mount (portal + body must exist client-side) */}
      {mounted &&
        collapsed &&
        railTip &&
        createPortal(
          <div
            role="tooltip"
            className={cn(
              "pointer-events-none fixed z-[200] -translate-y-1/2 whitespace-nowrap rounded-md border bg-surface px-2.5 py-1.5 text-[12px] font-semibold text-foreground shadow-soft",
              railTip.premium ? "border-primary/45" : "border-border",
            )}
            style={{ top: railTip.top, left: railTip.left }}
          >
            {railTip.label}
            {railTip.premium && railTip.badge && (
              <span
                className={cn(
                  "ml-1.5 rounded-full px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-widest",
                  premiumBadgeClass(railTip.badge),
                )}
              >
                <span className="font-brand">{premiumBadgeLabel(railTip.badge)}</span>
              </span>
            )}
          </div>,
          document.body,
        )}
    </div>
  );
}

function MobileBottomTaskbar({
  pathname,
  setMobileOpen,
  surfaceOnly,
}: {
  pathname: string;
  setMobileOpen: (open: boolean) => void;
  surfaceOnly: boolean;
}) {
  const { t } = useI18n();

  const items = surfaceOnly
    ? [
        { to: "/contact", label: t("nav.contact"), icon: Phone, exact: true },
        { to: "/terms", label: t("nav.terms"), icon: ScrollText, exact: true },
      ]
    : [
        { to: "/", label: t("nav.workbench"), icon: Home, exact: true },
        { to: "/translate", label: t("nav.translate"), icon: Languages },
        { to: "/chat", label: t("nav.chat"), icon: MessagesSquare },
        { to: "/apps", label: t("nav.apps"), icon: Plug },
        { to: "/settings", label: t("nav.settings"), icon: SettingsIcon },
      ];

  return (
    <nav
      aria-label="Mobile taskbar"
      className="fixed bottom-0 left-0 right-0 z-30 flex items-stretch justify-around border-t border-border bg-background/95 px-0.5 pt-1.5 pb-[max(0.5rem,env(safe-area-inset-bottom))] backdrop-blur-lg lg:hidden"
    >
      {items.map((item) => {
        const Icon = item.icon;
        const active = item.exact
          ? pathname === item.to
          : pathname === item.to || pathname.startsWith(item.to + "/");
        return (
          <Link
            key={item.to}
            to={item.to as "/"}
            onClick={() => setMobileOpen(false)}
            className={cn(
              "flex min-w-0 flex-1 flex-col items-center justify-center gap-1 px-0.5 py-0.5 text-[10px] font-medium leading-tight transition-colors",
              active ? "text-primary" : "text-muted-foreground hover:text-foreground",
            )}
          >
            <div
              className={cn(
                "relative grid h-7 w-7 shrink-0 place-items-center rounded-full transition-all",
                active && "bg-primary/15 text-primary ring-1 ring-primary/30",
              )}
            >
              <Icon className="h-4 w-4" />
              {active && (
                <span className="absolute -bottom-0.5 h-1 w-1 rounded-full bg-primary" />
              )}
            </div>
            <span className="w-full truncate text-center whitespace-nowrap">{item.label}</span>
          </Link>
        );
      })}
    </nav>
  );
}

function ProtectedNotice({ homePath = "/" }: { homePath?: string }) {
  const { t } = useI18n();
  return (
    <div className="mx-auto max-w-lg px-6 py-20">
      <div className="panel p-8 text-center shadow-panel">
        <div className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-gradient-to-br from-primary/20 to-secondary/20 text-primary">
          <LockKeyhole className="h-6 w-6" />
        </div>
        <h2 className="mt-4 text-xl font-bold tracking-tight">{t("auth.protected")}</h2>
        <p className="mt-2 text-sm text-muted-foreground">{t("auth.hint")}</p>
        <div className="mt-6 flex flex-col items-center justify-center gap-3 sm:flex-row">
          <Link
            to="/auth"
            search={{ mode: "login" }}
            className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-primary px-5 py-2.5 text-sm font-bold text-primary-foreground shadow-soft transition hover:brightness-110 sm:w-auto"
          >
            {t("auth.signin")}
          </Link>
          <Link
            to={homePath as "/"}
            className="inline-flex w-full items-center justify-center rounded-xl border border-border bg-surface px-5 py-2.5 text-sm font-semibold hover:bg-muted sm:w-auto"
          >
            {t("auth.back_home")}
          </Link>
        </div>
      </div>
    </div>
  );
}

function formatChars(n: number) {
  if (n >= 1_000_000) return (n / 1_000_000).toFixed(1) + "M";
  if (n >= 1_000) return (n / 1_000).toFixed(1) + "K";
  return String(n);
}
