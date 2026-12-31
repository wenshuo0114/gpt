import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import {
  ArrowRight,
  ArrowUpRight,
  AudioLines,
  Check,
  CheckCircle2,
  Clapperboard,
  FileLock2,
  Fingerprint,
  KeyRound,
  Languages,
  Loader2,
  Lock,
  MessagesSquare,
  Plug,
  ScanText,
  ScrollText,
  ShieldCheck,
  Sparkles,
  Waypoints,
  Gift,
} from "lucide-react";
import { AppShell } from "@/components/app-shell";
import { ServiceEntry } from "@/components/service-entry";
import { useI18n } from "@/lib/i18n";
import { useAppStore } from "@/lib/app-store";
import { getRecentTranslations } from "@/lib/mock-api";
import { getLang } from "@/lib/languages";
import { useToast } from "@/components/toast";
import { useSupport } from "@/components/support-drawer";
import { cn } from "@/lib/utils";
import { PageFrame } from "@/components/workbench-layout";
import { EarlyReservationDialog, useBetaReservation } from "@/components/early-reservation-dialog";

export const Route = createFileRoute("/")({
  component: HomePage,
});

function HomePage() {
  const { user } = useAppStore();
  return user ? <Workbench /> : <Landing />;
}

/* ============================================================
 * WORKBENCH (signed-in)
 * ============================================================ */
function Workbench() {
  const { t } = useI18n();
  const { user, entitlements } = useAppStore();

  return (
    <AppShell
      title={user ? `${t("workbench.hello")}, ${user.name}` : t("nav.workbench")}
      subtitle={
        entitlements
          ? `${entitlements.planName} · ${formatChars(entitlements.charsRemaining)} ${t("workbench.chars_remaining")}`
          : undefined
      }
    >
      <PageFrame width="wide" className="space-y-8 sm:space-y-10">
        {/* Capabilities */}
        <CapabilitiesGrid />

        {/* Upsell for free */}
        {user?.tier === "free" && (
          <div className="panel flex flex-col gap-4 p-6 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-4">
              <div className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-primary/30 to-secondary/30 text-primary">
                <Sparkles className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <div className="text-[15px] font-bold">
                  {t("workbench.upsell_title")}
                </div>
                <div className="text-[13px] text-muted-foreground">
                  {t("workbench.upsell_body")}
                </div>
              </div>
            </div>
            <Link
              to="/plans"
              className="inline-flex shrink-0 items-center justify-center rounded-lg bg-primary px-4 py-2 text-sm font-bold text-primary-foreground hover:brightness-110"
            >
              {t("workbench.upgrade")}
            </Link>
          </div>
        )}
      </PageFrame>
    </AppShell>
  );
}

/* ============================================================
 * LANDING (signed-out)
 * ============================================================ */
function Landing() {
  const { t } = useI18n();

  return (
    <AppShell requireAuth={false} title="SHUO GPT" subtitle="ai.shuogpt.com">
      <PageFrame className="space-y-8 sm:space-y-10 lg:space-y-12">
        {/* Hero — desktop: content left + compact auth right, less empty top */}
        <section className="relative grid gap-6 lg:grid-cols-[1.2fr_minmax(280px,360px)] lg:items-start lg:gap-8">
          {/* Ambient cyber glow — decorative only, does not intercept clicks */}
          <div
            aria-hidden
            className="pointer-events-none absolute -top-10 -left-8 h-48 w-48 rounded-full opacity-30 blur-3xl lg:h-56 lg:w-56"
            style={{
              background:
                "radial-gradient(60% 60% at 50% 50%, color-mix(in oklab, var(--cyber-amber) 55%, transparent) 0%, transparent 70%)",
            }}
          />
          <div className="relative">
            <h1 className="mt-2 font-system text-[40px] font-black tracking-tight leading-[1.12] sm:text-[54px] lg:mt-1 lg:text-[64px] xl:text-[72px]">
              <span className="text-foreground">SHUO </span>
              <span className="bg-gradient-to-r from-cyan-400 via-primary to-blue-600 bg-clip-text text-transparent drop-shadow-[0_0_28px_rgba(56,189,248,0.45)]">
                GPT
              </span>
            </h1>

            <div className="mt-4 max-w-2xl">
              <p className="inline-block rounded-xl border border-primary/25 bg-primary/10 dark:bg-cyan-950/50 px-4 py-2.5 text-[15px] font-bold leading-relaxed text-slate-800 dark:text-cyan-200 shadow-sm sm:text-[17px] lg:max-w-xl">
                {t("landing.hero_slogan")}
              </p>
            </div>

            {/* Desktop: smaller secondary CTAs (primary login is the card on the right) */}
            <div className="mt-4 flex flex-wrap items-center gap-2 sm:mt-5 sm:gap-2.5">
              <Link
                to="/auth"
                search={{ mode: "login" }}
                className="ring-focus-cyber inline-flex items-center gap-1.5 rounded-md bg-primary px-3.5 py-2 text-[13px] font-bold text-primary-foreground shadow-soft hover:brightness-110 lg:hidden"
              >
                {t("landing.cta_login")}
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
              <Link
                to="/translate"
                className="ring-focus-cyber inline-flex items-center gap-1.5 rounded-md border border-border bg-surface px-3.5 py-2 text-[13px] font-semibold hover:border-border-strong"
              >
                {t("landing.cta_primary")}
              </Link>
              <Link
                to="/download"
                className="ring-focus-cyber inline-flex items-center gap-1.5 rounded-md border border-primary/25 bg-primary/5 px-3.5 py-2 text-[13px] font-semibold text-primary hover:bg-primary/10"
              >
                {t("landing.cta_download")}
              </Link>
            </div>

            {/* Auto-rotating feature spotlight — fills left column under CTAs */}
            <HeroFeatureSpotlight />
          </div>

          {/* Inline auth card — shifted right with 0.3cm margin */}
          <div className="lg:sticky lg:top-16 lg:w-[345px] lg:justify-self-end lg:ml-auto lg:mr-[0.3cm]">
            <InlineAuthCard />
          </div>
        </section>


        {/* Capabilities */}
        <CapabilitiesGrid />

        {/* Privacy summary (public-facing plain-language) */}
        <PrivacySummary />

        {/* Security */}
        <SecurityBlock />

        {/* Platforms */}
        <PlatformsMatrix />

        {/* Plans */}
        <PlansCompare />

        {/* Service entry */}
        <ServiceEntry />


        {/* Footer compliance */}
        <footer className="border-t border-border pt-6 pb-2 text-[11.5px] text-muted-foreground">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              © {new Date().getFullYear()} SHUO GPT · ai.shuogpt.com · Operated by SHUOGPT.COM
            </div>
            <div className="flex flex-wrap gap-4">
              <Link to="/auth" search={{ mode: "login" }} className="hover:text-foreground">
                {t("landing.footer_login")}
              </Link>
              <Link to="/download" className="hover:text-foreground">
                {t("landing.footer_download")}
              </Link>
              <Link to="/settings" className="hover:text-foreground">
                {t("nav.settings")}
              </Link>
              <Link to="/plans" className="hover:text-foreground">
                {t("nav.plans")}
              </Link>
            </div>
          </div>
        </footer>
      </PageFrame>
    </AppShell>
  );
}

/* ---------- inline auth card (homepage — real login UI most users hit) ---------- */
function isTotpRequiredError(err: unknown): boolean {
  const msg = ((err as Error)?.message || "").toLowerCase();
  const raw = (err as Error)?.message || "";
  return (
    raw.includes("双重验证码") ||
    raw.includes("双重验证") ||
    raw.includes("验证器") ||
    msg.includes("totp") ||
    msg.includes("two-factor") ||
    msg.includes("2fa") ||
    msg.includes("otp") ||
    msg.includes("验证码")
  );
}

function InlineAuthCard() {
  const { t } = useI18n();
  const { loginWith, registerWith } = useAppStore();
  const toast = useToast();
  const [mode, setMode] = useState<"signin" | "signup">("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [totpCode, setTotpCode] = useState("");
  const [totpMandatory, setTotpMandatory] = useState(false);
  const [formErr, setFormErr] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormErr(null);
    if (!email || !password) {
      toast.error(t("auth.missing_creds_t"), t("auth.missing_creds_b"));
      return;
    }
    const code = totpCode.trim();
    if (mode === "signin" && totpMandatory && !/^\d{6}$/.test(code)) {
      setFormErr(t("auth.err.totp_required"));
      return;
    }
    if (mode === "signin" && code && !/^\d{6}$/.test(code)) {
      setFormErr(t("auth.err.totp_format"));
      return;
    }
    setLoading(true);
    try {
      if (mode === "signup") {
        await registerWith(email.trim(), password);
        // TotpSecurityGate will force QR bind after register
        toast.success(t("auth.account_ready"), t("auth.bind_2fa_next"));
      } else {
        await loginWith(
          email.trim(),
          password,
          /^\d{6}$/.test(code) ? code : undefined,
        );
        if (/^\d{6}$/.test(code)) {
          try {
            const { getCurrentUser } = await import("@/lib/mock-api");
            const {
              getEnvironmentFingerprint,
              markEnvironmentTrusted,
              markLocalTotpSetup,
            } = await import("@/lib/device-trust");
            const u = getCurrentUser();
            if (u) {
              markLocalTotpSetup(u.id);
              const fp = await getEnvironmentFingerprint();
              markEnvironmentTrusted(u.id, u.email, fp);
            }
          } catch {
            /* non-fatal */
          }
        }
        toast.success(t("auth.signed_in"), email);
      }
      setTotpCode("");
      setTotpMandatory(false);
    } catch (err) {
      if (mode === "signin" && isTotpRequiredError(err)) {
        setTotpMandatory(true);
        setTotpCode("");
        setFormErr(t("auth.err.totp_retry"));
        toast.error(t("auth.totp_required_toast_t"), t("auth.totp_required_toast_b"));
      } else {
        if (mode === "signin") setTotpCode("");
        const msg = (err as Error).message || t("auth.err.request_failed");
        setFormErr(msg);
        toast.error(t("auth.signin_failed"), msg);
      }
    } finally {
      setLoading(false);
    }
  };

  const [cardCollapsed, setCardCollapsed] = useState(false);

  if (cardCollapsed) {
    return (
      <div className="panel flex items-center justify-between p-3 shadow-soft transition-all duration-300">
        <div className="flex items-center gap-2 text-[12px] font-semibold text-foreground">
          <Lock className="h-4 w-4 text-primary" />
          <span>{mode === "signup" ? t("auth.signup") : t("auth.title")}</span>
        </div>
        <button
          type="button"
          onClick={() => setCardCollapsed(false)}
          className="rounded-md border border-primary/30 bg-primary/10 px-2.5 py-1 text-[11px] font-bold text-primary hover:bg-primary/20"
        >
          {t("auth.card_expand")} ↙
        </button>
      </div>
    );
  }

  return (
    <div className="panel p-4 sm:p-5 lg:p-4 transition-all duration-300" data-testid="home-auth-card">
      <div className="flex items-center justify-between gap-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
        <div className="flex items-center gap-2">
          <Lock className="h-3.5 w-3.5 text-primary" />
          {mode === "signup" ? t("auth.signup") : t("auth.title")}
        </div>
        <button
          type="button"
          onClick={() => setCardCollapsed(true)}
          className="rounded px-1.5 py-0.5 text-[10px] text-muted-foreground hover:bg-surface-2 hover:text-foreground"
          title={t("auth.card_collapse_title")}
        >
          {t("auth.card_collapse")} ↗
        </button>
      </div>
      <div className="mt-3 inline-flex rounded-md border border-border bg-surface-2 p-0.5 text-[12px] font-semibold">
        {(["signin", "signup"] as const).map((m) => (
          <button
            key={m}
            type="button"
            onClick={() => {
              setMode(m);
              setTotpCode("");
              setTotpMandatory(false);
              setFormErr(null);
            }}
            className={cn(
              "rounded-md px-2.5 py-1 transition-colors",
              mode === m ? "bg-surface text-foreground shadow-soft" : "text-muted-foreground",
            )}
          >
            {m === "signin" ? t("auth.signin") : t("auth.signup")}
          </button>
        ))}
      </div>

      <form onSubmit={submit} className="mt-3.5 space-y-2.5" data-testid="home-auth-form">
        <label className="block">
          <span className="mb-1 block text-[11px] font-semibold text-muted-foreground">
            {t("auth.email")}
          </span>
          <input
            type="email"
            autoComplete="email"
            value={email}
            onChange={(e) => {
              setEmail(e.target.value);
              setTotpCode("");
              setTotpMandatory(false);
            }}
            placeholder="you@company.com"
            className="w-full rounded-md border border-border bg-surface px-3 py-2 text-[13px] outline-none focus:border-primary focus:ring-2 focus:ring-primary/20"
            data-testid="home-auth-email"
          />
        </label>
        <label className="block">
          <span className="mb-1 block text-[11px] font-semibold text-muted-foreground">
            {t("auth.password")}
          </span>
          <input
            type="password"
            autoComplete={mode === "signup" ? "new-password" : "current-password"}
            value={password}
            onChange={(e) => {
              setPassword(e.target.value);
              setTotpCode("");
              setTotpMandatory(false);
            }}
            placeholder="••••••••"
            className="w-full rounded-md border border-border bg-surface px-3 py-2 text-[13px] outline-none focus:border-primary focus:ring-2 focus:ring-primary/20"
            data-testid="home-auth-password"
          />
        </label>

        {/* Login always shows 6-digit TOTP. QR only after register via TotpSecurityGate. */}
        {mode === "signin" && (
          <div
            className="rounded-lg border border-primary/35 bg-primary/5 p-2.5"
            data-testid="home-auth-totp-field"
          >
            <label className="block">
              <span className="mb-1 flex items-center gap-1.5 text-[11px] font-semibold text-muted-foreground">
                <ShieldCheck className="h-3.5 w-3.5 text-primary" />
                {t("auth.totp_label")}
                {totpMandatory ? (
                  <span className="rounded bg-destructive/15 px-1.5 py-0.5 text-[10px] font-bold text-destructive">
                    {t("auth.totp_required_badge")}
                  </span>
                ) : (
                  <span className="text-[10px] font-medium text-muted-foreground">
                    {t("auth.totp_if_enrolled")}
                  </span>
                )}
              </span>
              <input
                type="text"
                inputMode="numeric"
                maxLength={6}
                autoComplete="one-time-code"
                name="one-time-code"
                required={totpMandatory}
                value={totpCode}
                onChange={(e) => setTotpCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                placeholder="000000"
                className="w-full rounded-md border border-primary/50 bg-surface px-2.5 py-2 text-center font-mono text-[16px] tracking-[0.28em] outline-none focus:border-primary focus:ring-2 focus:ring-primary/20 sm:text-[17px]"
                data-testid="home-auth-totp"
              />
              <span className="mt-1.5 flex items-start gap-1.5 text-[11px] leading-relaxed text-muted-foreground">
                <KeyRound className="mt-0.5 h-3 w-3 shrink-0" />
                {t("auth.totp_help")}
              </span>
            </label>
          </div>
        )}

        {mode === "signup" && (
          <div className="rounded-lg border border-border bg-muted/30 px-3 py-2 text-[11.5px] leading-relaxed text-muted-foreground">
            <span className="inline-flex items-center gap-1 font-semibold text-foreground">
              <ShieldCheck className="h-3.5 w-3.5 text-primary" />
              {t("auth.enroll_2fa_title")}
            </span>
            <br />
            {t("auth.enroll_2fa_body")}
          </div>
        )}

        {formErr && (
          <div
            role="alert"
            className="rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-[12.5px] text-destructive"
            data-testid="home-auth-error"
          >
            {formErr}
          </div>
        )}

        <button
          type="submit"
          disabled={loading}
          className="inline-flex w-full items-center justify-center gap-2 rounded-md bg-primary py-2 text-[13px] font-bold text-primary-foreground hover:brightness-110 disabled:opacity-60"
          data-testid="home-auth-submit"
        >
          {loading && <Loader2 className="h-4 w-4 animate-spin" />}
          {mode === "signup" ? t("auth.signup") : t("auth.continue")}
        </button>

        <p className="pt-1 text-center text-[11px] text-muted-foreground">
          {t("audit.sample_hint")}
        </p>
        <AuditablePreview />
        <p className="text-center text-[11px] text-muted-foreground">{t("auth.hint")}</p>

      </form>
    </div>
  );
}

/* ---------- auditable output preview ---------- */
function AuditablePreview() {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const sample = {
    record_id: "TR-2026-07-15-00842",
    timestamp: "2026-07-15T09:41:22Z",
    actor: "ops.jane@acme.co",
    workspace: "cross-border-eu",
    source_lang: "zh-CN",
    target_lang: "en-US",
    persona: "Compliance-Ops",
    glossary: ["INCOTERMS-2020", "GDPR-Art.30"],
    engine: "SHUOGPT/official-v3",
    latency_ms: 812,
    char_count: 268,
    hash_sha256: "a91f…c47e",
    signature: "ed25519:9f2b…d10a",
    policy_checks: ["pii.masked", "region.eu-only", "retention.30d"],
    exports: ["CSV", "JSON", "PDF (signed)", "SIEM webhook"],
  };
  return (
    <div className="mt-1 rounded-lg border border-border/70 bg-surface-2/60">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left"
      >
        <span className="flex items-center gap-1.5 text-[11.5px] font-semibold text-foreground">
          <ScrollText className="h-3.5 w-3.5 text-primary" />
          {t("audit.preview_title")}
        </span>
        <span className="text-[10.5px] text-muted-foreground">
          {open ? t("audit.collapse") : t("audit.expand")}
        </span>
      </button>
      {open && (
        <div className="border-t border-border/60 px-3 py-2.5 space-y-2">
          <p className="text-[10.5px] leading-relaxed text-muted-foreground">
            {t("audit.body")}
          </p>
          <div className="grid grid-cols-2 gap-x-3 gap-y-1 text-[10.5px] font-mono">
            {Object.entries(sample).map(([k, v]) => (
              <div key={k} className="flex flex-col">
                <span className="text-muted-foreground/80">{k}</span>
                <span className="truncate text-foreground" title={Array.isArray(v) ? v.join(", ") : String(v)}>
                  {Array.isArray(v) ? v.join(", ") : String(v)}
                </span>
              </div>
            ))}
          </div>
          <div className="flex flex-wrap gap-1 pt-0.5">
            {["CSV", "JSON", "PDF (signed)", "SIEM webhook"].map((f) => (
              <span
                key={f}
                className="rounded border border-border/70 bg-background px-1.5 py-0.5 text-[10px] text-foreground"
              >
                {f}
              </span>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}


/* ---------- capabilities grid — workbench capability list ---------- */
/**
 * Capability list — 能力一览（不写「全栈安全」夸大口径）.
 *
 * DOM order MUST match visual order #01 → #07 and MUST NOT be reordered by
 * responsive utilities. Screen-reader order therefore equals visual order.
 * #06/#07 = 客户自备链路/指纹：功能位保留，正式律师条款前锁定。
 * See e2e/capability-matrix.spec.ts for the locked contract.
 */
function CapabilitiesGrid() {
  const { t } = useI18n();
  const items: {
    icon: React.ReactNode;
    key: string;
    to: string;
    badge?: "VIP" | "SVIP";
    locked?: boolean;
  }[] = [
    { icon: <Lock className="h-5 w-5" strokeWidth={1.75} />, key: "01", to: "/settings" },
    { icon: <MessagesSquare className="h-5 w-5" strokeWidth={1.75} />, key: "02", to: "/bridge" },
    { icon: <Sparkles className="h-5 w-5" strokeWidth={1.75} />, key: "03", to: "/ai-lab", badge: "VIP" },
    { icon: <Plug className="h-5 w-5" strokeWidth={1.75} />, key: "04", to: "/integrations" },
    { icon: <FileLock2 className="h-5 w-5" strokeWidth={1.75} />, key: "05", to: "/accounts" },
    { icon: <Waypoints className="h-5 w-5" strokeWidth={1.75} />, key: "06", to: "/accounts", locked: true },
    { icon: <Fingerprint className="h-5 w-5" strokeWidth={1.75} />, key: "07", to: "/terms", locked: true },
  ];

  return (
    <section>
      <SectionHeader
        eyebrow={t("cap.matrix.eyebrow")}
        subtitle={t("cap.matrix.subtitle")}
      />
      <div
        data-testid="capability-matrix-grid"
        className="mx-auto mt-6 grid w-full max-w-[1280px] grid-cols-1 gap-4 md:grid-cols-2 md:gap-5 lg:grid-cols-3 xl:grid-cols-4 xl:gap-6"
      >
        {items.map((it, i) => {
          const n = i + 1;
          const title = t(`cap.card.${it.key}.t` as never);
          const defense = t(`cap.card.${it.key}.d` as never);
          const insight = t(`cap.card.${it.key}.i` as never);
          return (
            <article
              key={it.key}
              data-testid={`capability-card-${n}`}
              className={cn(
                "panel group flex h-full flex-col gap-3 p-5 transition-all md:p-6",
                it.locked
                  ? "opacity-90"
                  : "hover:-translate-y-0.5 hover:border-border-strong",
              )}
            >
              <header className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-primary/12 text-primary">
                    {it.icon}
                  </div>
                  <span
                    aria-label={t("cap.aria_number").replace("{n}", String(n))}
                    className="truncate text-[13px] font-bold tracking-tight text-foreground"
                  >
                    {title}
                  </span>
                </div>
                {it.locked ? (
                  <span className="rounded-full bg-muted px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-muted-foreground ring-1 ring-inset ring-border">
                    {t("cap.badge.pending_terms")}
                  </span>
                ) : it.badge ? (
                  <span
                    className={cn(
                      "rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider",
                      it.badge === "SVIP"
                        ? "bg-gradient-to-r from-warning/20 to-accent/20 text-primary ring-1 ring-inset ring-primary/40"
                        : "bg-primary/10 text-primary ring-1 ring-inset ring-primary/25",
                    )}
                  >
                    {it.badge}
                  </span>
                ) : null}
              </header>
              <div className="min-w-0 flex-1">
                <p className="text-[12.5px] leading-relaxed text-muted-foreground">
                  <span className="font-semibold text-foreground">{t("cap.defense_label")}:</span> {defense}
                </p>
                {insight && (
                  <p className="mt-1.5 text-[12px] leading-relaxed text-muted-foreground">
                    <span className="font-semibold text-primary">{t("cap.audit_label")}:</span> {insight}
                  </p>
                )}
              </div>
              <Link
                to={it.to as "/"}
                className="mt-auto inline-flex items-center gap-1.5 text-[12px] font-semibold text-primary hover:underline"
              >
                {it.locked ? t("cap.view_terms") : t("cap.enter_module")} <ArrowUpRight className="h-3 w-3" />
              </Link>
            </article>
          );
        })}
      </div>
      <p className="sr-only">{t("cap.sr_summary")}</p>
    </section>
  );
}


function StatusPill({ status }: { status: "active" | "setup" | "locked" }) {
  const { t } = useI18n();
  const cfg = {
    active: { label: t("cap.status.active"), cls: "bg-success/15 text-success" },
    setup: { label: t("cap.status.setup"), cls: "bg-warning/15 text-warning" },
    locked: { label: t("cap.status.locked"), cls: "bg-muted text-muted-foreground" },
  }[status];
  return (
    <span className={cn("rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider", cfg.cls)}>
      {cfg.label}
    </span>
  );
}

/**
 * High-precision, pixel-perfect product screenshot mockup for desktop spotlight showcase.
 */
function SpotlightPreviewMockup({ id }: { id: string }) {
  const { t } = useI18n();
  return (
    <div className="group relative flex min-h-[195px] flex-col justify-between overflow-hidden rounded-xl border border-border/80 bg-background/95 p-3.5 shadow-md backdrop-blur-xl transition-all duration-300 hover:border-primary/40 hover:shadow-primary/5 sm:min-h-[210px]">
      {/* Top Window Control Chrome Bar */}
      <div className="flex items-center justify-between border-b border-border/40 pb-2 text-[10px]">
        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-red-500/80 transition-transform group-hover:scale-110 inline-block" />
            <span className="h-2.5 w-2.5 rounded-full bg-yellow-500/80 transition-transform group-hover:scale-110 inline-block" />
            <span className="h-2.5 w-2.5 rounded-full bg-green-500/80 transition-transform group-hover:scale-110 inline-block" />
          </div>
          <span className="ml-1.5 font-mono text-[10px] text-muted-foreground/70 tracking-tight">
            app.shuogpt.desktop // {id.toUpperCase()}
          </span>
        </div>
        <div className="flex items-center gap-1.5">
          <span className="h-1.5 w-1.5 rounded-full bg-success animate-ping inline-block" />
          <span className="rounded bg-primary/10 px-1.5 py-0.5 font-mono text-[9px] font-bold text-primary">
            v2.6.0
          </span>
        </div>
      </div>

      {/* 1. Multi-AI Hub Screenshot Mockup */}
      {id === "ai" && (
        <div className="my-auto space-y-2 py-1">
          <div className="flex items-center justify-between gap-1.5 rounded-lg border border-border/60 bg-surface/90 px-2.5 py-1.5 shadow-xs">
            <div className="flex items-center gap-2 min-w-0">
              <span className="grid h-5 w-5 place-items-center rounded bg-primary/15 text-primary text-[10px] font-bold">
                C
              </span>
              <div className="truncate text-[11px] font-bold text-foreground">Claude 4.6 Sonnet (Thinking)</div>
            </div>
            <span className="rounded-full bg-success/15 px-2 py-0.5 font-mono text-[9px] font-bold text-success">
              24ms // 1.2k t/s
            </span>
          </div>

          <div className="space-y-1.5 text-[10.5px]">
            <div className="ml-auto max-w-[82%] rounded-xl rounded-tr-xs bg-primary/15 p-2 text-foreground shadow-xs border border-primary/20">
              <div className="font-semibold text-primary text-[9.5px]">USER PROMPT</div>
              {t("landing.spot_ai_mock_user")}
            </div>
            <div className="mr-auto max-w-[88%] rounded-xl rounded-tl-xs border border-border/50 bg-muted/40 p-2 text-muted-foreground shadow-xs">
              <div className="flex items-center justify-between text-[9.5px] font-semibold text-foreground mb-0.5">
                <span>AI GATEWAY RESPONSE</span>
                <span className="font-mono text-success">SUCCESS</span>
              </div>
              {t("landing.spot_ai_mock_bot")}
              <span className="inline-block w-1.5 h-3 bg-primary ml-1 animate-pulse" />
            </div>
          </div>
        </div>
      )}

      {/* 2. Fingerprint Isolation Screenshot Mockup */}
      {id === "fp" && (
        <div className="my-auto space-y-2 py-1">
          <div className="flex items-center justify-between rounded-lg border border-border/60 bg-surface/90 p-2 shadow-xs">
            <div className="flex items-center gap-2">
              <Fingerprint className="h-4 w-4 text-primary" />
              <div>
                <div className="text-[11px] font-bold text-foreground">Canvas & WebGL Defense</div>
                <div className="font-mono text-[9px] text-muted-foreground">Sandbox ID #89201</div>
              </div>
            </div>
            <div className="text-right">
              <span className="rounded bg-success/20 px-2 py-0.5 font-mono text-[10px] font-extrabold text-success">
                100% ISOLATED
              </span>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-1.5 font-mono text-[9.5px]">
            <div className="rounded-md border border-border/40 bg-muted/30 p-1.5">
              <div className="text-[8.5px] text-muted-foreground">PROXIED IP</div>
              <div className="font-bold text-foreground truncate">127.0.0.1:7890</div>
            </div>
            <div className="rounded-md border border-border/40 bg-muted/30 p-1.5">
              <div className="text-[8.5px] text-muted-foreground">CANVAS HASH</div>
              <div className="font-bold text-primary truncate">0x9F42A1</div>
            </div>
            <div className="rounded-md border border-border/40 bg-muted/30 p-1.5">
              <div className="text-[8.5px] text-muted-foreground">WEBRTC</div>
              <div className="font-bold text-success truncate">BLOCKED</div>
            </div>
          </div>
        </div>
      )}

      {/* 3. Device trust + 2FA mockup (not OS cleanup) */}
      {id === "clean" && (
        <div className="my-auto space-y-2 py-1">
          <div className="flex items-center justify-between rounded-lg border border-border/60 bg-surface/90 p-2 shadow-xs">
            <div className="flex min-w-0 items-center gap-2">
              <ShieldCheck className="h-4 w-4 shrink-0 text-primary" />
              <div className="min-w-0">
                <div className="truncate text-[11px] font-bold text-foreground">
                  {t("landing.spot_clean_mock_title")}
                </div>
                <div className="truncate text-[9.5px] text-muted-foreground">
                  {t("landing.spot_clean_mock_sub")}
                </div>
              </div>
            </div>
            <span className="shrink-0 rounded bg-success/15 px-2 py-0.5 font-mono text-[10px] font-extrabold text-success">
              {t("landing.spot_clean_mock_status")}
            </span>
          </div>

          <div className="space-y-1.5 rounded-md border border-border/40 bg-muted/30 p-2 text-[10px]">
            <div className="flex items-center justify-between text-muted-foreground">
              <span className="flex items-center gap-1">
                <span className="h-1.5 w-1.5 rounded-full bg-success" />
                {t("landing.spot_clean_mock_row1")}
              </span>
              <span className="font-bold text-success">{t("landing.spot_clean_mock_row1_ok")}</span>
            </div>
            <div className="flex items-center justify-between text-muted-foreground">
              <span className="flex items-center gap-1">
                <span className="h-1.5 w-1.5 rounded-full bg-success" />
                {t("landing.spot_clean_mock_row2")}
              </span>
              <span className="font-bold text-success">{t("landing.spot_clean_mock_row2_ok")}</span>
            </div>
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
              <div className="h-full w-5/6 rounded-full bg-gradient-to-r from-primary to-success" />
            </div>
            <div className="flex justify-between font-mono text-[9px] text-muted-foreground/80">
              <span>{t("landing.spot_clean_mock_meta_l")}</span>
              <span>{t("landing.spot_clean_mock_meta_r")}</span>
            </div>
          </div>
        </div>
      )}

      {/* 4. Voice Cloning Screenshot Mockup */}
      {id === "voice" && (
        <div className="my-auto space-y-2 py-1">
          <div className="flex items-center justify-between rounded-lg border border-border/60 bg-surface/90 p-2 shadow-xs">
            <div className="flex items-center gap-2">
              <AudioLines className="h-4 w-4 text-primary" />
              <div>
                <div className="text-[11px] font-bold text-foreground">{t("landing.spot_voice_mock_title")}</div>
                <div className="font-mono text-[9px] text-muted-foreground">Sample Rate: 48kHz / 24-bit</div>
              </div>
            </div>
            <span className="rounded bg-success/15 px-2 py-0.5 font-mono text-[10px] font-bold text-success">
              99.8% MATCH
            </span>
          </div>

          {/* Dual-track acoustic waveform */}
          <div className="space-y-1 rounded-md border border-border/40 bg-muted/30 p-2">
            <div className="flex items-center justify-between text-[8.5px] font-mono text-muted-foreground">
              <span>REF WAVEFORM</span>
              <span className="text-primary">CLONED WAVEFORM</span>
            </div>
            <div className="flex h-7 items-end justify-between gap-0.5 px-1">
              {[35, 60, 45, 90, 75, 100, 50, 85, 65, 40, 95, 70, 85, 50, 75, 90, 40].map((h, i) => (
                <span
                  key={i}
                  className="w-1 rounded-full transition-all duration-300"
                  style={{
                    height: `${h}%`,
                    backgroundColor: i % 2 === 0 ? "var(--color-primary)" : "var(--color-success)",
                    opacity: 0.85,
                  }}
                />
              ))}
            </div>
          </div>
        </div>
      )}

      {/* 5. Face & Media AI Screenshot Mockup */}
      {id === "face" && (
        <div className="my-auto space-y-2 py-1">
          <div className="flex items-center justify-between rounded-lg border border-border/60 bg-surface/90 p-2 shadow-xs">
            <div className="flex items-center gap-2">
              <Clapperboard className="h-4 w-4 text-primary" />
              <div>
                <div className="text-[11px] font-bold text-foreground">{t("landing.spot_face_mock_title")}</div>
                <div className="font-mono text-[9px] text-muted-foreground">4K UHD // 60 FPS Realtime</div>
              </div>
            </div>
            <span className="rounded bg-primary/15 px-2 py-0.5 font-mono text-[9.5px] font-bold text-primary">
              GPU RUNNING
            </span>
          </div>

          <div className="relative flex h-14 items-center justify-between overflow-hidden rounded-md border border-border/40 bg-gradient-to-r from-primary/15 via-surface to-muted/40 p-2.5">
            <div className="space-y-0.5">
              <div className="text-[10px] font-bold text-foreground">{t("landing.spot_face_mock_mesh")}</div>
              <div className="font-mono text-[9px] text-success">Frame #1420 // Loss: 0.0012</div>
            </div>
            <div className="rounded bg-primary px-2.5 py-1 text-[10px] font-bold text-primary-foreground shadow-xs">
              {t("landing.spot_face_mock_export")}
            </div>
          </div>
        </div>
      )}

      {/* 6. Screenshot OCR & Translation Mockup */}
      {id === "shot" && (
        <div className="my-auto space-y-2 py-1">
          <div className="flex items-center justify-between rounded-lg border border-border/60 bg-surface/90 p-2 shadow-xs">
            <div className="flex items-center gap-2">
              <ScanText className="h-4 w-4 text-primary" />
              <div>
                <div className="text-[11px] font-bold text-foreground">{t("landing.spot_shot_mock_title")}</div>
                <div className="font-mono text-[9px] text-muted-foreground">{t("landing.spot_shot_mock_hotkey")}</div>
              </div>
            </div>
            <span className="rounded bg-muted px-1.5 py-0.5 font-mono text-[9px]">OCR Active</span>
          </div>

          <div className="relative rounded-md border border-dashed border-primary/60 bg-primary/5 p-2 text-[10px]">
            <div className="flex items-center justify-between text-muted-foreground">
              <span className="font-mono text-[9px] text-primary font-bold">{t("landing.spot_shot_mock_box")}</span>
              <span className="text-success font-bold text-[9px]">99.4% Confidence</span>
            </div>
            <div className="mt-1 font-bold text-foreground">{t("landing.spot_shot_mock_src")}</div>
            <div className="mt-0.5 font-medium text-primary">{t("landing.spot_shot_mock_dst")}</div>
          </div>
        </div>
      )}

      {/* Bottom Status bar */}
      <div className="flex items-center justify-between border-t border-border/30 pt-1.5 text-[9.5px] text-muted-foreground/80">
        <div className="flex items-center gap-2 font-mono">
          <span>LATENCY: 12ms</span>
          <span>STATUS: ONLINE</span>
        </div>
        <div className="font-mono text-[9px] text-primary/80">SHUOGPT ENGINE</div>
      </div>
    </div>
  );
}

/**
 * Hero feature spotlight: auto-rotating tabs + card body with responsive UI screenshots.
 */
function HeroFeatureSpotlight() {
  const { t } = useI18n();
  const items = useMemo(
    () =>
      [
        {
          id: "fp",
          icon: Fingerprint,
          title: t("landing.spot_fp_t"),
          body: t("landing.spot_fp_b"),
          href: "/settings",
          cta: t("landing.spot_open"),
        },
        {
          id: "clean",
          icon: ShieldCheck,
          title: t("landing.spot_clean_t"),
          body: t("landing.spot_clean_b"),
          href: "/auth",
          cta: t("landing.spot_open"),
        },
        {
          id: "ai",
          icon: Sparkles,
          title: t("landing.spot_ai_t"),
          body: t("landing.spot_ai_b"),
          href: "/ai-lab",
          cta: t("landing.spot_open"),
        },
        {
          id: "voice",
          icon: AudioLines,
          title: t("landing.spot_voice_t"),
          body: t("landing.spot_voice_b"),
          href: "/voice-lab",
          cta: t("landing.spot_open"),
        },
        {
          id: "face",
          icon: Clapperboard,
          title: t("landing.spot_face_t"),
          body: t("landing.spot_face_b"),
          href: "/media-lab",
          cta: t("landing.spot_open"),
        },
        {
          id: "shot",
          icon: ScanText,
          title: t("landing.spot_shot_t"),
          body: t("landing.spot_shot_b"),
          href: "/download",
          cta: t("landing.spot_open"),
        },
      ] as const,
    [t],
  );
  const [idx, setIdx] = useState(0);
  const [paused, setPaused] = useState(false);
  const [ready, setReady] = useState(false);

  // Avoid SSR/client interval and DOM churn during hydration
  useEffect(() => {
    setReady(true);
  }, []);

  useEffect(() => {
    if (!ready || paused) return;
    const id = window.setInterval(() => setIdx((i) => (i + 1) % items.length), 4200);
    return () => window.clearInterval(id);
  }, [ready, paused, items.length]);

  const cur = items[idx] ?? items[0]!;
  const Icon = cur.icon;

  return (
    <div
      className="panel mt-5 overflow-hidden border-border/80 bg-surface/80 p-0 shadow-soft"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
    >
      <div
        className="scrollbar-none flex gap-0.5 overflow-x-auto border-b border-border bg-muted/25 px-1.5 pt-1.5"
        role="tablist"
        aria-label={t("landing.spot_label")}
      >
        {items.map((it, i) => {
          const TabIcon = it.icon;
          const active = i === idx;
          return (
            <button
              key={it.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setIdx(i)}
              className={cn(
                "relative flex shrink-0 items-center gap-1 rounded-t-md px-2.5 py-2 text-[11px] font-semibold transition-colors",
                active
                  ? "bg-background text-foreground shadow-[0_-1px_0_var(--color-background)]"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              <TabIcon className={cn("h-3 w-3", active ? "text-primary" : "")} />
              <span className="max-w-[7.5rem] truncate sm:max-w-none">{it.title}</span>
              {/* Always mounted underline — avoids insertBefore thrash when toggling */}
              <span
                className={cn(
                  "absolute inset-x-2 bottom-0 h-0.5 rounded-full bg-primary transition-opacity",
                  active ? "opacity-100" : "opacity-0",
                )}
              />
            </button>
          );
        })}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-12 items-center gap-4 p-3.5 sm:p-5" role="tabpanel">
        {/* Left Column: Feature Title & Description */}
        <div className="md:col-span-6 flex gap-3 min-w-0">
          <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-primary/12 text-primary">
            <Icon className="h-5 w-5" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="text-[14px] font-bold leading-snug">{cur.title}</div>
            <p className="mt-1 text-[12.5px] leading-relaxed text-muted-foreground">{cur.body}</p>
            <Link
              to={cur.href as "/"}
              className="mt-3 inline-flex items-center gap-1 text-[12px] font-bold text-primary hover:underline"
            >
              {cur.cta}
              <ArrowRight className="h-3 w-3" />
            </Link>
          </div>
        </div>

        {/* Right Column: Product Screenshot / Mockup Preview */}
        <div className="md:col-span-6 min-w-0">
          <SpotlightPreviewMockup id={cur.id} />
        </div>
      </div>

      <div className="flex items-center justify-center gap-1.5 px-3 pb-3">
        {items.map((it, i) => (
          <button
            key={it.id}
            type="button"
            aria-label={it.title}
            onClick={() => setIdx(i)}
            className={cn(
              "h-1 rounded-full transition-all",
              i === idx ? "w-5 bg-primary" : "w-1.5 bg-border hover:bg-muted-foreground/40",
            )}
          />
        ))}
      </div>
    </div>
  );
}

/* ---------- platforms ---------- */
function PlatformsMatrix() {
  const { t } = useI18n();
  const support = useSupport();
  const items: { id: string; name: string; letter: string; color: string; method: string; connected?: boolean }[] = [
    { id: "wa", name: "WhatsApp", letter: "W", color: "from-primary/30 to-accent/30", method: "OAuth" },
    { id: "tg", name: "Telegram", letter: "T", color: "from-primary/30 to-accent/30", method: t("platforms.method.official_api") },
    { id: "dc", name: "Discord", letter: "D", color: "from-indigo-500/40 to-primary/30", method: "OAuth" },
    { id: "line", name: "LINE", letter: "L", color: "from-primary/30 to-accent/30", method: "QR" },
    { id: "wc", name: "WeChat", letter: "微", color: "from-primary/30 to-accent/30", method: "QR" },
    { id: "ms", name: "Messenger", letter: "M", color: "from-primary/30 to-accent/30", method: "OAuth" },
  ];
  return (
    <section>
      <SectionHeader eyebrow={t("platforms.title")} subtitle={t("platforms.subtitle")} />
      {/* Mobile: horizontal snap scroll with edge peek; ≥sm: grid */}
      <div
        className="scrollbar-none mt-6 -mx-4 flex snap-x snap-mandatory gap-3 overflow-x-auto scroll-px-4 px-4 pb-2 sm:mx-0 sm:grid sm:snap-none sm:grid-cols-2 sm:gap-3 sm:overflow-visible sm:px-0 sm:pb-0 lg:grid-cols-4"
        role="list"
        aria-label={t("platforms.title")}
      >
        {items.map((p) => (
          <div
            key={p.id}
            role="listitem"
            className="panel flex min-h-[64px] w-[78%] shrink-0 snap-start items-center gap-3 p-4 sm:w-auto sm:shrink"
          >
            <div className={cn("grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-gradient-to-br text-base font-bold text-primary-foreground shadow-soft", p.color)}>
              {p.letter}
            </div>
            <div className="min-w-0 flex-1">
              <div className="truncate text-[13.5px] font-bold">{p.name}</div>
              <div className="truncate text-[11.5px] text-muted-foreground">{p.method} · Official</div>
            </div>
            {p.connected ? (
              <span
                className="inline-flex shrink-0 items-center gap-1 rounded-full bg-success/15 px-1.5 py-0.5 text-[10px] font-bold uppercase text-success"
                aria-label="Connected"
              >
                <CheckCircle2 className="h-2.5 w-2.5" />
              </span>
            ) : (
              <span className="shrink-0 rounded-full bg-muted px-1.5 py-0.5 text-[10px] font-bold uppercase text-muted-foreground">
                {t("platforms.status.available")}
              </span>
            )}
          </div>
        ))}
        <button
          type="button"
          role="listitem"
          onClick={() => support.open("support")}
          className="panel flex min-h-[64px] w-[78%] shrink-0 snap-start items-center gap-3 border-dashed border-primary/40 bg-primary/[0.04] p-4 text-left sm:w-auto sm:shrink hover:border-primary/60"
        >
          <div className="grid h-11 w-11 shrink-0 place-items-center rounded-xl border border-primary/30 bg-primary/10 text-lg font-bold text-primary">
            +
          </div>
          <div className="min-w-0 flex-1">
            <div className="truncate text-[13.5px] font-bold text-primary">{t("landing.request_more_apps")}</div>
            <div className="truncate text-[11.5px] text-muted-foreground">{t("landing.request_more_hint")}</div>
          </div>
        </button>
      </div>

    </section>
  );
}

/* ---------- security block ---------- */
/* ---------- privacy summary (public plain-language) ---------- */
function PrivacySummary() {
  const { t } = useI18n();
  const items = [
    {
      icon: <FileLock2 className="h-4 w-4" />,
      title: t("privacy.local.t"),
      body: t("privacy.local.b"),
    },
    {
      icon: <KeyRound className="h-4 w-4" />,
      title: t("privacy.official.t"),
      body: t("privacy.official.b"),
    },
    {
      icon: <ShieldCheck className="h-4 w-4" />,
      title: t("privacy.byok.t"),
      body: t("privacy.byok.b"),
    },
    {
      icon: <ScrollText className="h-4 w-4" />,
      title: t("privacy.audit.t"),
      body: t("privacy.audit.b"),
    },
  ];
  return (
    <section aria-labelledby="privacy-summary-title" className="panel p-6">
      <div className="mb-4 flex items-center gap-2">
        <ShieldCheck className="h-4 w-4 text-primary" aria-hidden="true" />
        <h2 id="privacy-summary-title" className="text-[15px] font-bold tracking-tight">
          {t("privacy.title")}
        </h2>
        <span className="ml-2 text-[11px] text-muted-foreground">
          {t("privacy.public_summary")}
        </span>
      </div>
      <ul className="grid gap-4 sm:grid-cols-2">
        {items.map((it) => (
          <li key={it.title} className="flex items-start gap-3 rounded-lg border border-border/60 p-3">
            <div className="mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary">
              {it.icon}
            </div>
            <div>
              <div className="text-[13.5px] font-semibold">{it.title}</div>
              <p className="mt-1 text-[12.5px] leading-relaxed text-muted-foreground">{it.body}</p>
            </div>
          </li>
        ))}
      </ul>
      <p className="mt-4 text-[11.5px] text-muted-foreground">
        {t("privacy.footer_prefix")}
        <Link to="/settings" className="text-primary hover:underline">
          {t("nav.settings")}
        </Link>
        {t("privacy.footer_suffix")}
      </p>
    </section>
  );
}

function SecurityBlock() {
  const { t } = useI18n();
  const items = [
    { icon: <FileLock2 className="h-4 w-4" />, text: t("security.item.local") },
    { icon: <Fingerprint className="h-4 w-4" />, text: t("security.item.dpapi") },
    { icon: <ShieldCheck className="h-4 w-4" />, text: t("security.item.perm") },
    { icon: <ScrollText className="h-4 w-4" />, text: t("security.item.audit") },
    { icon: <KeyRound className="h-4 w-4" />, text: t("security.item.official") },
    { icon: <Lock className="h-4 w-4" />, text: t("security.item.pw") },
  ];
  return (
    <section className="panel overflow-hidden">
      <div className="grid gap-0 lg:grid-cols-[1.1fr_1.4fr]">
        <div className="relative border-b border-border p-6 lg:border-b-0 lg:border-r">
          <div className="absolute inset-0 opacity-60 [background:radial-gradient(circle_at_20%_20%,color-mix(in_oklab,var(--color-primary)_18%,transparent),transparent_60%)]" />
          <div className="relative">
            <div className="mb-4 grid h-14 w-14 place-items-center rounded-2xl border border-primary/35 bg-primary/10 text-primary">
              <ShieldCheck className="h-7 w-7" strokeWidth={1.75} />
            </div>
            <SectionHeader eyebrow={t("security.block.title")} subtitle={t("security.block.subtitle")} />
            <Link
              to="/settings"
              className="mt-6 inline-flex items-center gap-1.5 text-[13px] font-semibold text-primary hover:underline"
            >
              {t("common.learn_more")} <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>
        <ul className="grid gap-x-6 gap-y-3 p-6 sm:grid-cols-2">
          {items.map((it, i) => (
            <li key={i} className="flex items-start gap-3">
              <div className="mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary">
                {it.icon}
              </div>
              <span className="text-[13px] leading-relaxed">{it.text}</span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

/* ---------- plans compact ---------- */
function PlansCompare() {
  const { t } = useI18n();
  const support = useSupport();
  const betaRes = useBetaReservation();
  const plans = [
    {
      id: "free",
      name: t("plans.free"),
      price: "$0",
      chars: t("plans.chars.free"),
      langs: t("plans.langs.20"),
      features: [t("plans.feat.free.1"), t("plans.feat.free.2"), t("plans.feat.free.3")],
      highlight: false,
    },
    {
      id: "starter",
      name: t("plans.starter"),
      price: "$20",
      chars: t("plans.chars.starter"),
      langs: t("plans.langs.100"),
      features: [t("plans.feat.starter.1"), t("plans.feat.starter.2"), t("plans.feat.starter.3")],
      highlight: true,
    },
    {
      id: "pro",
      name: t("plans.pro"),
      price: "$60",
      chars: t("plans.chars.pro"),
      langs: t("plans.langs.100"),
      features: [t("plans.feat.pro.1"), t("plans.feat.pro.2"), t("plans.feat.pro.3")],
      highlight: false,
    },
    {
      id: "elite",
      name: t("plans.elite"),
      price: "$99",
      chars: t("plans.chars.elite"),
      langs: t("plans.langs.100"),
      features: [t("plans.feat.elite.1"), t("plans.feat.elite.2"), t("plans.feat.elite.3")],
      highlight: false,
    },
  ];
  return (
    <section>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <SectionHeader eyebrow={t("plans.compare_title")} subtitle={t("plans.compare_subtitle")} />
        <button
          type="button"
          onClick={betaRes.openReservation}
          className={cn(
            "inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-[12.5px] font-bold transition-all shadow-xs",
            betaRes.isReserved
              ? "border-success/40 bg-success/10 text-success hover:bg-success/20"
              : "border-primary/40 bg-primary/10 text-primary hover:bg-primary/20",
          )}
        >
          <Gift className="h-4 w-4" />
          {betaRes.isReserved
            ? t("plans.reserve_reserved_badge")
            : t("plans.reserve_btn")}
        </button>
      </div>
      <div className="mt-6 grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        {plans.map((p) => (
          <div
            key={p.id}
            className={cn(
              "panel relative flex flex-col gap-3 p-5",
              p.highlight && "border-primary/50 shadow-[0_0_0_1px_var(--color-primary)]",
            )}
          >
            {p.highlight && (
              <div className="absolute -top-3 left-5 inline-flex items-center gap-1 rounded-full bg-primary px-2.5 py-0.5 text-[10px] font-black uppercase tracking-wider text-primary-foreground">
                <Sparkles className="h-3 w-3" /> Recommended
              </div>
            )}
            <div className="flex items-center gap-2">
              <span className="text-eyebrow">{p.name}</span>
              <span className="rounded-full border border-primary/30 bg-primary/10 px-1.5 py-0.5 text-[9.5px] font-bold text-primary">
                {t("plans.provisional_badge")}
              </span>
            </div>
            <div className="flex items-baseline gap-1.5">
              <div className="text-[28px] font-black tracking-tight">{p.price}</div>
              <div className="text-[12px] text-muted-foreground">{t("plans.per_month")}</div>
            </div>
            <div className="text-[11.5px] font-medium text-primary">
              {t("plans.beta_notice")}
            </div>
            <div className="text-[13px]">
              <div className="font-semibold">{p.chars}</div>
              <div className="text-muted-foreground">{p.langs}</div>
            </div>
            <ul className="space-y-1.5 pt-1 text-[12.5px]">
              {p.features.map((f) => (
                <li key={f} className="flex items-start gap-2">
                  <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary" />
                  <span>{f}</span>
                </li>
              ))}
            </ul>
            <div
              className={cn(
                "rounded-md border px-2.5 py-1.5 text-[11px] leading-snug",
                p.id === "free"
                  ? "border-dashed border-border bg-surface/60 text-muted-foreground"
                  : "border-primary/25 bg-primary/5 text-foreground/80",
              )}
            >
              {p.id === "free" ? (
                <>{t("plans.free_note")}</>
              ) : (
                <>
                  <span className="font-semibold text-foreground">{t("plans.renew_note_strong")}</span> ·{" "}
                  {t("plans.renew_note_rest")}
                </>
              )}
            </div>
            <Link
              to="/plans"
              className={cn(
                "mt-auto inline-flex items-center justify-center rounded-lg py-2 text-[13px] font-bold",
                p.highlight
                  ? "bg-primary text-primary-foreground hover:brightness-110"
                  : "border border-border bg-surface hover:border-border-strong",
              )}
            >
              {p.id === "free"
                ? t("plans.choose")
                : `${t("plans.choose")} · ${t("plans.first_period")} ${p.price}`}
            </Link>
            {p.id !== "free" && (
              <button
                type="button"
                onClick={betaRes.openReservation}
                className="inline-flex items-center justify-center gap-1 text-[11px] font-medium text-primary hover:underline"
              >
                <Gift className="h-3 w-3" />
                <span>
                  {betaRes.isReserved
                    ? t("plans.reserve_reserved_badge")
                    : t("plans.reserve_btn_sub")}
                </span>
              </button>
            )}
          </div>
        ))}
      </div>
      <div className="mt-4 rounded-lg border border-dashed border-border bg-surface/60 px-4 py-3 text-center text-[12.5px] text-muted-foreground">
        {t("plans.contact_custom")}{" "}
        <button onClick={() => support.open("support")} className="font-semibold text-primary hover:underline">
          {t("plans.contact_support")}
        </button>
      </div>

      <EarlyReservationDialog
        open={betaRes.dialogOpen}
        onOpenChange={betaRes.setDialogOpen}
        onSuccess={betaRes.handleSuccess}
      />
    </section>
  );
}

/* ---------- shared bits ---------- */
function SectionHeader({ eyebrow, subtitle }: { eyebrow: string; subtitle?: string }) {
  return (
    <div>
      <h2 className="text-[22px] font-black tracking-tight sm:text-[26px]">{eyebrow}</h2>
      {subtitle && <p className="mt-2 max-w-2xl text-[13.5px] text-muted-foreground">{subtitle}</p>}
    </div>
  );
}

function SectionTitle({ children, action }: { children: React.ReactNode; action?: React.ReactNode }) {
  return (
    <div className="flex items-end justify-between">
      <h2 className="text-[13px] font-bold tracking-[0.14em] text-muted-foreground uppercase">{children}</h2>
      {action}
    </div>
  );
}

function StatCard({
  label,
  value,
  hint,
  progress,
  trend,
}: {
  label: string;
  value: string;
  hint?: string;
  progress?: number;
  trend?: string;
}) {
  return (
    <div className="panel p-5">
      <div className="text-[13px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">{label}</div>
      <div className="mt-2 flex items-baseline gap-2">
        <div className="text-[26px] font-black tracking-tight">{value}</div>
        {trend && <span className="text-[11px] font-semibold text-success">{trend}</span>}
      </div>
      {hint && <div className="mt-0.5 text-[12px] text-muted-foreground">{hint}</div>}
      {typeof progress === "number" && (
        <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-muted">
          <div
            className="h-full rounded-full bg-gradient-to-r from-primary to-secondary"
            style={{ width: `${Math.min(100, progress)}%` }}
          />
        </div>
      )}
    </div>
  );
}

function QuickAction({ to, icon, title }: { to: string; icon: React.ReactNode; title: string }) {
  return (
    <Link
      to={to as "/"}
      className="panel group flex items-center gap-3 p-4 transition-colors hover:border-border-strong"
    >
      <div className="grid h-9 w-9 place-items-center rounded-lg bg-primary/10 text-primary">{icon}</div>
      <div className="min-w-0 flex-1 truncate text-[13.5px] font-semibold">{title}</div>
      <ArrowUpRight className="h-4 w-4 text-muted-foreground group-hover:text-primary" />
    </Link>
  );
}

function RecentList() {
  const items = typeof window !== "undefined" ? getRecentTranslations() : [];
  if (items.length === 0) {
    return (
      <div className="panel mt-4 flex items-center justify-between p-6">
        <div>
          <div className="text-[14px] font-semibold">No translations yet</div>
          <div className="text-[13px] text-muted-foreground">
            Head to the translate workbench to try it.
          </div>
        </div>
        <Link
          to="/translate"
          className="inline-flex items-center justify-center rounded-lg border border-border bg-surface px-4 py-2 text-sm font-medium hover:border-border-strong"
        >
          Open
        </Link>
      </div>
    );
  }
  return (
    <div className="panel mt-4 divide-y divide-border">
      {items.map((r) => (
        <div key={r.id} className="flex items-center gap-4 px-5 py-3.5">
          <div className="grid h-8 w-16 shrink-0 place-items-center rounded-md bg-muted text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
            {(getLang(r.source)?.code ?? r.source).slice(0, 3)} → {(getLang(r.target)?.code ?? r.target).slice(0, 3)}
          </div>
          <div className="min-w-0 flex-1 truncate text-[13.5px]">{r.preview}</div>
          <div className="hidden text-[12px] text-muted-foreground sm:block">{r.chars} chars</div>
          <div className="hidden text-[11px] text-muted-foreground sm:block">
            {new Date(r.at).toLocaleTimeString()}
          </div>
        </div>
      ))}
    </div>
  );
}

function formatChars(n: number) {
  if (n >= 1_000_000) return (n / 1_000_000).toFixed(1) + "M";
  if (n >= 1_000) return (n / 1_000).toFixed(1) + "K";
  return String(n);
}
