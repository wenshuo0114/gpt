import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { AppShell } from "@/components/app-shell";
import { PageFrame } from "@/components/workbench-layout";
import { WalletOverviewCard } from "@/components/wallet-overview-card";
import { useI18n, normalizeLocale } from "@/lib/i18n";
import { useAppStore } from "@/lib/app-store";
import { Check, Headphones, MessageCircleQuestion, Sparkles, Infinity as InfinityIcon, ShieldCheck, CalendarClock, RefreshCcw, Mail, Loader2, AlertCircle, Gift, Lock } from "lucide-react";
import { cn } from "@/lib/utils";
import { useSupport } from "@/components/support-drawer";
import { useToast } from "@/components/toast";
import { BillingNotifications } from "@/components/billing-notifications";
import { PaymentMethodPanel } from "@/components/payment-method";
import { CryptoPayment } from "@/components/crypto-payment";
import { TxidLookup } from "@/components/txid-lookup";
import { EarlyReservationDialog, useBetaReservation } from "@/components/early-reservation-dialog";
import { api, ApiError, type PlanDto, type PaymentMethod } from "@/lib/api-client";
import type { Tier } from "@/lib/languages";
import { workbenchUrl } from "@/lib/site-config";
import { PAYMENTS_LOCK_DETAIL, PAYMENTS_UNLOCKED } from "@/lib/feature-gates";

// SEO copy follows the locked positioning: membership sells translation
// characters and the workbench only — no software windows, no third-party quotas.
const PAGE_DESCRIPTION =
  "Free, Starter, Pro and Elite plans — translation characters that never expire, personas, sub-accounts and the cross-border translation workbench. Official pricing at public launch.";

export const Route = createFileRoute("/plans")({
    component: PlansPage,
  head: () => ({
    meta: [
      { title: "Plans & Pricing · SHUOGPT" },
      { name: "description", content: PAGE_DESCRIPTION },
      { property: "og:title", content: "Plans & Pricing · SHUOGPT" },
      { property: "og:description", content: PAGE_DESCRIPTION },
      { property: "og:url", content: workbenchUrl("/plans") },
      { property: "og:type", content: "website" },
    ],
    links: [{ rel: "canonical", href: workbenchUrl("/plans") }],
  }),
});

interface Plan {
  id: Tier;
  name: string;
  price: string;
  tagline: string;
  chars: string;
  charsPermanent: boolean;
  personas: string;
  subAccounts: string;
  languages: string;
  extra: string[];
  highlight?: boolean;
}

const PACKS = [
  { short: "50K", amount: 50_000, noteKey: "plans.pack.one_off" },
  { short: "200K", amount: 200_000, noteKey: "plans.pack.best_value" },
  { short: "1M", amount: 1_000_000, noteKey: "plans.pack.team_boost" },
];

function PlansPage() {
  const { t, locale } = useI18n();
  const zhLike = normalizeLocale(locale).startsWith("zh");
  const { user, refreshUser } = useAppStore();
  const toast = useToast();
  const support = useSupport();
  const betaRes = useBetaReservation();
  const current: Tier = user?.tier ?? "free";
  const paymentsLocked = !PAYMENTS_UNLOCKED;

  // Live plans keyed by UI tier — populated from GET /payments/plans.
  // Backend may use intermediate/premium; map to pro/elite for the workbench.
  const [livePlans, setLivePlans] = useState<Record<string, PlanDto>>({});
  const [plansError, setPlansError] = useState<string | null>(null);
  const [payMethod, setPayMethod] = useState<"USDT" | PaymentMethod>("USDT");
  const [busyTier, setBusyTier] = useState<Tier | null>(null);
  const [orderMsg, setOrderMsg] = useState<{ kind: "ok" | "err"; text: string } | null>(null);
  const [selectedPlan, setSelectedPlan] = useState<Tier | null>(null);

  function normalizePlanTier(raw: string | null | undefined): Tier | null {
    const t = (raw ?? "").toLowerCase();
    if (t === "free" || t === "starter" || t === "pro" || t === "elite") return t;
    if (t === "intermediate" || t === "mid" || t === "plus") return "pro";
    if (t === "premium" || t === "advanced" || t === "team" || t === "vip" || t === "member")
      return "elite";
    return null;
  }

  useEffect(() => {
    let dead = false;
    api
      .listPlans()
      .then((list) => {
        if (dead) return;
        const map: Record<string, PlanDto> = {};
        for (const p of list) {
          const key = normalizePlanTier(String(p.tier ?? "")) ?? normalizePlanTier(String(p.id ?? ""));
          if (key) map[key] = p;
          // Also index by raw id for char packs etc.
          if (p.id != null) map[`id:${p.id}`] = p;
        }
        setLivePlans(map);
      })
      .catch((e) => {
        if (dead) return;
        setPlansError(e instanceof ApiError ? e.message : t("plans.err.load_plans"));
      });
    return () => { dead = true; };
    // Mount-once: `t` identity churn must not re-hit /payments/plans.
    // eslint-disable-next-line react-hooks/exhaustive-deps -- intentional
  }, []);

  useEffect(() => {
    if (typeof window === "undefined") return;
    if (window.location.hash !== "#chars-billing") return;
    requestAnimationFrame(() => {
      document.getElementById("chars-billing")?.scrollIntoView({ behavior: "smooth", block: "start" });
    });
  }, []);

  function scrollToPay() {
    requestAnimationFrame(() => {
      document.getElementById("crypto-pay")?.scrollIntoView({ behavior: "smooth", block: "start" });
    });
  }

  async function chooseTier(tier: Tier) {
    if (tier === "free") return;
    if (paymentsLocked) {
      setOrderMsg({ kind: "err", text: PAYMENTS_LOCK_DETAIL });
      return;
    }
    setSelectedPlan(tier);
    setOrderMsg(null);

    // Primary path: USDT — jump to address + TxID section (no card gateway).
    if (payMethod === "USDT") {
      const dto = livePlans[tier];
      setOrderMsg({
        kind: "ok",
        text: dto
          ? t("plans.order.usdt_named").replace("{name}", dto.name)
          : t("plans.order.usdt_tier").replace("{tier}", t(`plans.${tier}`)),
      });
      scrollToPay();
      return;
    }

    const dto = livePlans[tier];
    if (!dto) {
      setOrderMsg({
        kind: "err",
        text: t("plans.order.no_online"),
      });
      setPayMethod("USDT");
      scrollToPay();
      return;
    }
    setBusyTier(tier);
    try {
      const order = await api.createOrder({
        plan_id: dto.id,
        payment_method: payMethod as PaymentMethod,
      });
      setOrderMsg({
        kind: "ok",
        text: t("plans.order.created")
          .replace("{id}", String(order.id))
          .replace("{method}", payMethod)
          .replace("{status}", String(order.status)),
      });
      scrollToPay();
    } catch (e) {
      setOrderMsg({
        kind: "err",
        text:
          (e instanceof ApiError ? e.message : t("plans.order.create_failed")) +
          t("plans.order.create_failed_hint"),
      });
      setPayMethod("USDT");
      scrollToPay();
    } finally {
      setBusyTier(null);
    }
  }

  // Workbench is source of truth: derive display price + character quota
  // from GET /payments/plans (livePlans). Hardcoded values are only used
  // as a graceful fallback while the API response is in-flight.
  const fmtPrice = (dto: PlanDto | undefined, fallback: string) => {
    if (!dto) return fallback;
    const cents = Number(dto.price_cents) || 0;
    const symbol = (dto.currency || "USD").toUpperCase() === "USD" ? "$" : `${dto.currency} `;
    const value = cents % 100 === 0 ? String(cents / 100) : (cents / 100).toFixed(2);
    return `${symbol}${value}`;
  };
  const round1 = (n: number) => n.toLocaleString(undefined, { maximumFractionDigits: 1 });
  const fmtChars = (dto: PlanDto | undefined, fallback: string) => {
    if (!dto) return fallback;
    const n = Number(dto.character_amount) || 0;
    if (n <= 0) return fallback;
    // Chinese groups by 万; other locales stay on K / M.
    if (zhLike) {
      return n >= 10000
        ? t("plans.chars_fmt_wan").replace("{n}", round1(n / 10000))
        : t("plans.chars_fmt").replace("{n}", n.toLocaleString());
    }
    const compact =
      n >= 1_000_000 ? `${round1(n / 1_000_000)}M` : n >= 1000 ? `${round1(n / 1000)}K` : n.toLocaleString();
    return t("plans.chars_fmt").replace("{n}", compact);
  };

  const plans: Plan[] = [
    {
      id: "free",
      name: livePlans.free?.name ?? t("plans.free"),
      price: fmtPrice(livePlans.free, "$0"),
      tagline: t("plans.tagline.free"),
      chars: livePlans.free ? fmtChars(livePlans.free, t("plans.chars.free")) : t("plans.chars.free"),
      charsPermanent: false,
      personas: t("plans.personas.free"),
      subAccounts: "—",
      languages: t("plans.langs.20"),
      extra: [],
    },
    {
      id: "starter",
      name: livePlans.starter?.name ?? t("plans.starter"),
      price: fmtPrice(livePlans.starter, "$20"),
      tagline: t("plans.tagline.starter"),
      chars: fmtChars(livePlans.starter, t("plans.chars.starter")),
      charsPermanent: true,
      personas: t("plans.personas.starter"),
      subAccounts: "—",
      languages: t("plans.langs.100"),
      extra: [t("plans.feat.starter.3")],
      highlight: true,
    },
    {
      id: "pro",
      name: livePlans.pro?.name ?? t("plans.pro"),
      price: fmtPrice(livePlans.pro, "$60"),
      tagline: t("plans.tagline.pro"),
      chars: fmtChars(livePlans.pro, t("plans.chars.pro")),
      charsPermanent: true,
      personas: t("plans.personas.pro"),
      subAccounts: t("plans.subaccounts.pro"),
      languages: t("plans.langs.100"),
      extra: [t("plans.feat.pro.3")],
    },
    {
      id: "elite",
      name: livePlans.elite?.name ?? t("plans.elite"),
      price: fmtPrice(livePlans.elite, "$99"),
      tagline: t("plans.tagline.elite"),
      chars: fmtChars(livePlans.elite, t("plans.chars.elite")),
      charsPermanent: true,
      personas: t("plans.personas.elite"),
      subAccounts: t("plans.subaccounts.elite"),
      languages: t("plans.langs.100"),
      extra: [t("plans.feat.elite.3")],
    },
  ];

  const isPaid = current !== "free";
  const nextBilling = new Date();
  nextBilling.setDate(nextBilling.getDate() + 30);
  const nextBillingLabel = nextBilling.toLocaleDateString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
  const planName = (tier: Tier) => plans.find((p) => p.id === tier)?.name ?? tier;


  return (
    <AppShell title={t("plans.title")}>
      <PageFrame width="wide">
        <WalletOverviewCard className="mb-4" />
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-surface-2/60 px-4 py-3 text-[12.5px] text-muted-foreground">
          <div className="flex items-center gap-3">
            <ShieldCheck className="h-4 w-4 text-primary" />
            <span className="font-semibold text-foreground">{t("plans.official_ai")}</span>
            <span className="hidden text-border sm:inline">·</span>
            <span>{t("plans.chars_permanent")}</span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={betaRes.openReservation}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-lg border px-3 py-1 text-[12px] font-bold transition-all shadow-xs",
                betaRes.isReserved
                  ? "border-success/40 bg-success/10 text-success hover:bg-success/20"
                  : "border-primary/40 bg-primary/10 text-primary hover:bg-primary/20",
              )}
            >
              <Gift className="h-3.5 w-3.5" />
              {betaRes.isReserved
                ? t("plans.reserve_reserved_badge")
                : t("plans.reserve_btn")}
            </button>
            <button
              type="button"
              onClick={async () => {
                try {
                  const u = await refreshUser();
                  const tierKey =
                    u?.tier === "elite"
                      ? "plans.elite"
                      : u?.tier === "pro"
                        ? "plans.pro"
                        : u?.tier === "starter"
                          ? "plans.starter"
                          : "plans.free";
                  toast.success(
                    t("accounts.sync_ok"),
                    t("accounts.sync_ok_detail").replace("{name}", t(tierKey)),
                  );
                } catch {
                  toast.success(t("plans.sync_local_ok"));
                }
              }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-surface px-3 py-1 text-[12px] font-medium text-muted-foreground hover:text-foreground transition-colors"
            >
              <RefreshCcw className="h-3.5 w-3.5" />
              {t("accounts.sync")}
            </button>
          </div>
        </div>

        {/* Payment method selector + order status */}
        {paymentsLocked && (
          <div className="mb-4 rounded-xl border border-warning/40 bg-warning/10 px-4 py-3 text-[13px]">
            <div className="flex items-start gap-2 text-warning">
              <Lock className="mt-0.5 h-4 w-4 shrink-0" />
              <p>{PAYMENTS_LOCK_DETAIL}</p>
            </div>
          </div>
        )}
        <div className="mb-4 flex flex-wrap items-center gap-3 rounded-xl border border-border bg-surface p-3 text-[12.5px]">
          <span className="text-eyebrow">{t("plans.pay_method")}</span>
          <div className="flex gap-1 rounded-lg border border-border bg-surface-2 p-1">
            {(["USDT", "STRIPE", "ALIPAY", "WECHAT"] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => !paymentsLocked && setPayMethod(m)}
                disabled={paymentsLocked}
                className={cn(
                  "rounded-md px-3 py-1 text-[12px] font-semibold transition",
                  payMethod === m
                    ? "bg-primary text-primary-foreground"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                {m === "USDT"
                  ? t("plans.pay.usdt")
                  : m === "STRIPE"
                    ? t("plans.pay.stripe")
                    : m === "ALIPAY"
                      ? t("plans.pay.alipay")
                      : t("plans.pay.wechat")}
              </button>
            ))}
          </div>
          <span className="text-muted-foreground">
            {selectedPlan
              ? t("plans.pay.selected").replace("{name}", planName(selectedPlan))
              : t("plans.pay.hint")}
          </span>
          {plansError && (
            <span className="ml-auto inline-flex items-center gap-1 text-destructive">
              <AlertCircle className="h-3.5 w-3.5" /> {plansError}
            </span>
          )}
        </div>
        {orderMsg && (
          <div
            role="status"
            data-testid="order-status"
            className={cn(
              "mb-4 rounded-lg border px-3 py-2 text-[12.5px]",
              orderMsg.kind === "ok"
                ? "border-primary/40 bg-primary/10 text-foreground"
                : "border-destructive/40 bg-destructive/10 text-destructive",
            )}
          >
            {orderMsg.text}
          </div>
        )}

        <div className="mb-6 grid gap-5 md:grid-cols-2 xl:grid-cols-4">
          {plans.map((p) => (
            <div
              key={p.id}
              className={cn(
                "panel relative flex flex-col gap-4 p-6",
                p.highlight && "border-primary/50 shadow-[0_0_0_1px_var(--color-primary)]",
                current === p.id && "ring-2 ring-primary/70",
              )}
            >
              {p.highlight && (
                <div className="absolute -top-3 left-6 inline-flex items-center gap-1 rounded-full bg-primary px-2.5 py-0.5 text-[10px] font-black uppercase tracking-wider text-primary-foreground">
                  <Sparkles className="h-3 w-3" /> {t("plans.most_popular")}
                </div>
              )}
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-eyebrow">{p.name}</span>
                  <span className="rounded-full border border-primary/30 bg-primary/10 px-1.5 py-0.5 text-[9.5px] font-bold text-primary">
                    {t("plans.provisional_badge")}
                  </span>
                </div>
                <div className="mt-2 text-[22px] font-black tracking-tight">{t("plans.provisional_badge")}</div>
                <div className="mt-1 text-[11.5px] font-medium text-primary">{t("plans.beta_notice")}</div>
                <div className="mt-0.5 text-[12.5px] text-muted-foreground">{p.tagline}</div>
              </div>

              <ul className="space-y-2 text-[13px]">
                <li className="flex items-start gap-2">
                  <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary" />
                  <span className="font-semibold">{p.chars}</span>
                  {p.charsPermanent && (
                    <InfinityIcon className="ml-auto h-3.5 w-3.5 text-primary" />
                  )}
                </li>
                <li className="flex items-start gap-2">
                  <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary" />
                  <span>{p.personas}</span>
                </li>
                {p.subAccounts !== "—" && (
                  <li className="flex items-start gap-2">
                    <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary" />
                    <span>{p.subAccounts}</span>
                  </li>
                )}
                <li className="flex items-start gap-2">
                  <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary" />
                  <span>{p.languages}</span>
                </li>
                {p.extra.map((f) => (
                  <li key={f} className="flex items-start gap-2 text-muted-foreground">
                    <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary/70" />
                    <span>{f}</span>
                  </li>
                ))}
              </ul>

              <div
                className={cn(
                  "rounded-md border px-2.5 py-2 text-[11.5px] leading-snug",
                  p.id === "free"
                    ? "border-dashed border-border bg-surface/60 text-muted-foreground"
                    : "border-primary/25 bg-primary/5 text-foreground/80",
                )}
              >
                {p.id === "free" ? (
                  <span>{t("plans.free_note")}</span>
                ) : current === p.id ? (
                  <span>
                    <span className="font-semibold text-foreground">{t("plans.renew_auto_strong")}</span>
                    {t("plans.next_charge_label")}{" "}
                    <span className="font-semibold text-primary">{nextBillingLabel}</span>
                  </span>
                ) : (
                  <span>{t("plans.beta_notice")}</span>
                )}
              </div>

              <button
                onClick={() => chooseTier(p.id)}
                disabled={current === p.id || p.id === "free" || busyTier === p.id || (paymentsLocked && p.id !== "free")}
                data-testid={`choose-${p.id}`}
                className={cn(
                  "mt-auto inline-flex w-full items-center justify-center gap-1.5 rounded-lg py-2.5 text-sm font-bold transition-all disabled:cursor-default disabled:opacity-70",
                  p.highlight
                    ? "bg-primary text-primary-foreground hover:brightness-110"
                    : "border border-border bg-surface hover:border-border-strong",
                )}
              >
                {busyTier === p.id && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                {current === p.id ? t("plans.current") : p.id === "free" ? t("plans.free") : t("plans.choose")}
              </button>

              {p.id !== "free" && (
                <button
                  type="button"
                  onClick={betaRes.openReservation}
                  className="inline-flex items-center justify-center gap-1 text-[11.5px] font-medium text-primary hover:underline pt-0.5"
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

        <div className="mb-6 rounded-xl border border-dashed border-border bg-surface/60 p-4 text-center text-[13px] text-muted-foreground">
          {t("plans.contact_custom")}{" "}
          <button onClick={() => support.open("support")} className="font-semibold text-primary hover:underline">
            {t("plans.contact_support")}
          </button>
        </div>

        <PaymentMethodPanel className="mb-6" nextBillingLabel={nextBillingLabel} />

        <div id="crypto-pay" className="mb-6 scroll-mt-20 space-y-4">
          {selectedPlan && selectedPlan !== "free" && (
            <div className="rounded-xl border border-primary/30 bg-primary/5 px-4 py-3 text-[13px]">
              <span className="font-bold text-primary">
                {t("plans.pending_plan").replace("{name}", planName(selectedPlan))}
              </span>
              <span className="ml-2 text-muted-foreground">{t("plans.txid_hint")}</span>
            </div>
          )}
          <CryptoPayment locked={paymentsLocked} />
          <TxidLookup defaultChain="usdt_trc20" />
        </div>

        {/* Next billing banner */}
        <div
          className={cn(
            "mb-6 flex flex-wrap items-center gap-4 rounded-xl border p-4",
            isPaid
              ? "border-primary/30 bg-primary/5"
              : "border-dashed border-border bg-surface/60",
          )}
        >
          <div className="grid h-10 w-10 place-items-center rounded-lg bg-primary/15 text-primary">
            <CalendarClock className="h-5 w-5" />
          </div>
          <div className="min-w-0 flex-1">
            {isPaid ? (
              <>
                <div className="text-[13.5px] font-bold text-foreground">
                  {t("plans.next_auto_charge")}
                  <span className="text-primary">{nextBillingLabel}</span>
                </div>
                <div className="mt-0.5 text-[12px] text-muted-foreground">
                  {t("plans.beta_notice")}
                </div>
              </>
            ) : (
              <>
                <div className="text-[13.5px] font-bold text-foreground">{t("plans.no_sub_title")}</div>
                <div className="mt-0.5 text-[12px] text-muted-foreground">
                  {t("plans.no_sub_note_pre")}
                  <span className="font-semibold text-foreground">{nextBillingLabel}</span>
                  {t("plans.no_sub_note_post")}
                </div>
              </>
            )}
          </div>
          <div className="flex items-center gap-1.5 rounded-full border border-border bg-surface px-3 py-1 text-[11.5px] text-muted-foreground">
            <RefreshCcw className="h-3 w-3" /> {t("plans.auto_renew_cancel")}
          </div>
        </div>

        {/* 账号邮箱 */}
        <div className="panel mb-6 flex flex-wrap items-center gap-3 p-5">
          <div className="flex items-center gap-3">
            <div className="grid h-10 w-10 place-items-center rounded-full bg-primary/10 text-primary">
              <Mail className="h-4.5 w-4.5" />
            </div>
            <div>
              <div className="text-[11.5px] font-semibold uppercase tracking-wider text-muted-foreground">
                {t("plans.account_email")}
              </div>
              <div className="text-[14.5px] font-bold text-foreground">
                {user?.email ?? t("plans.not_signed_in")}
              </div>
            </div>
          </div>
        </div>

        <BillingNotifications className="mb-6" nextBillingLabel={nextBillingLabel} />

        {/* Character billing rules */}
        <section
          id="chars-billing"
          className="mb-8 scroll-mt-24 rounded-xl border border-border bg-surface-2/50 p-5"
        >
          <div className="text-[15px] font-bold text-foreground">{t("plans.chars_billing_title")}</div>
          <ul className="mt-3 space-y-2 text-[13px] leading-relaxed text-muted-foreground">
            <li>· {t("plans.chars_billing_1")}</li>
            <li>· {t("plans.chars_billing_2")}</li>
            <li>· {t("plans.chars_billing_3")}</li>
            <li>· {t("plans.chars_billing_4")}</li>
          </ul>
        </section>

        {/* Character packs */}
        <section className="mt-10">
          <div className="text-eyebrow">{t("plans.topup")}</div>
          <p className="mt-1.5 text-[12px] text-muted-foreground">{t("plans.pack.unit_hint")}</p>
          <div className="mt-3 grid gap-4 sm:grid-cols-3">
            {PACKS.map((p) => {
              const full = p.amount.toLocaleString();
              const primary = zhLike
                ? p.amount >= 10000
                  ? t("plans.pack.chars_wan").replace("{n}", String(p.amount / 10000))
                  : t("plans.pack.chars_full").replace("{n}", full)
                : t("plans.pack.chars_full").replace("{n}", full);
              return (
                <div key={p.short} className="panel flex items-center justify-between gap-3 p-5">
                  <div className="min-w-0">
                    <div className="text-[13px] text-muted-foreground">{t(p.noteKey)}</div>
                    <div className="text-2xl font-black tracking-tight text-foreground">{primary}</div>
                    <div className="mt-0.5 text-[12px] text-muted-foreground">
                      {t("plans.pack.chars_alias")
                        .replace("{short}", p.short)
                        .replace("{n}", full)}
                    </div>
                  </div>
                  <div className="shrink-0 text-right">
                    <div className="text-xl font-bold">{t("plans.provisional_badge")}</div>
                    <button
                      onClick={() => support.open("topup")}
                      className="mt-1 rounded-md border border-border bg-surface px-3 py-1 text-[12px] font-semibold hover:border-primary/60 hover:text-primary"
                    >
                      {t("plans.pack.topup_btn")}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* Support */}
        <section className="mt-10 grid gap-4 sm:grid-cols-2">
          <button
            onClick={() => support.open("support")}
            className="panel flex items-start gap-4 p-5 text-left transition-colors hover:border-primary/50"
          >
            <div className="grid h-10 w-10 place-items-center rounded-lg bg-primary/15 text-primary">
              <Headphones className="h-5 w-5" />
            </div>
            <div>
              <div className="text-[15px] font-bold">{t("plans.support")}</div>
              <div className="mt-1 text-[13px] text-muted-foreground">{t("plans.support.desc")}</div>
              <span className="mt-2 inline-block text-[13px] font-semibold text-primary">
                {t("plans.support.open")}
              </span>
            </div>
          </button>
          <button
            onClick={() => support.open("support")}
            className="panel flex items-start gap-4 p-5 text-left transition-colors hover:border-secondary/50"
          >
            <div className="grid h-10 w-10 place-items-center rounded-lg bg-secondary/15 text-secondary">
              <MessageCircleQuestion className="h-5 w-5" />
            </div>
            <div>
              <div className="text-[15px] font-bold">{t("plans.tech.title")}</div>
              <div className="mt-1 text-[13px] text-muted-foreground">{t("plans.tech.desc")}</div>
              <span className="mt-2 inline-block text-[13px] font-semibold text-secondary">
                {t("plans.tech.open")}
              </span>
            </div>
          </button>
        </section>

        <EarlyReservationDialog
          open={betaRes.dialogOpen}
          onOpenChange={betaRes.setDialogOpen}
          onSuccess={betaRes.handleSuccess}
        />
      </PageFrame>
    </AppShell>
  );
}
