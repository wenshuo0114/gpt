import { Wallet, RefreshCw, AlertTriangle, TrendingUp, Loader2 } from "lucide-react";
import { useWalletSync } from "@/hooks/use-wallet-sync";
import { CHAIN_META } from "@/lib/crypto-wallets";
import { cn } from "@/lib/utils";
import { useI18n } from "@/lib/i18n";
import { useAppStore } from "@/lib/app-store";

interface Props {
  className?: string;
  /** Compact single-row card for embedding at the top of a workbench. */
  compact?: boolean;
}

function formatAmount(n: number, currency: string): string {
  if (currency === "ETH") return n.toFixed(4);
  if (currency === "TRX") return n.toFixed(0);
  return n.toFixed(2);
}

function relativeTime(ms: number | null, t: (k: string, f?: string) => string, locale: string): string {
  if (!ms) return "—";
  const diff = Date.now() - ms;
  if (diff < 60_000) return t("wallet.just_now", "刚刚");
  if (diff < 3_600_000) return t("wallet.mins_ago", "{n} 分钟前").replace("{n}", String(Math.floor(diff / 60_000)));
  if (diff < 86_400_000) return t("wallet.hours_ago", "{n} 小时前").replace("{n}", String(Math.floor(diff / 3_600_000)));
  return new Date(ms).toLocaleDateString(locale.toLowerCase().startsWith("zh") ? "zh-CN" : "en");
}

export function WalletOverviewCard({ className, compact = false }: Props) {
  const { t, locale } = useI18n();
  const { wallets, summary, loading, error, lastSyncedAt, retry } = useWalletSync();
  const { entitlements } = useAppStore();

  const funded = wallets.filter((w) => (w.balance ?? 0) > 0);
  const totalUsd = summary?.totalUsd ?? 0;
  const quotaPreview = summary?.characterQuotaPreview ?? 0;
  const charsRemaining = entitlements?.charsRemaining ?? 0;

  return (
    <section className={cn("panel p-4", className)} aria-label="Wallet overview">
      <header className="flex items-center gap-2">
        <div className="grid h-8 w-8 place-items-center rounded-lg border border-border bg-surface-2/60">
          <Wallet className="h-4 w-4 text-primary" />
        </div>
        <div className="min-w-0 flex-1">
          <div className="text-eyebrow">{t("wallet.title", "钱包与额度")}</div>
          <div className="mt-0.5 text-[12px] text-muted-foreground">
            {error ? (
              <span className="inline-flex items-center gap-1 text-warning">
                <AlertTriangle className="h-3 w-3" /> {error}
              </span>
            ) : loading && !summary ? (
              <span className="inline-flex items-center gap-1">
                <Loader2 className="h-3 w-3 animate-spin" /> {t("wallet.syncing", "正在同步余额…")}
              </span>
            ) : (
              <>
                {t("wallet.last_sync", "上次同步 ")}
                {relativeTime(lastSyncedAt, t, locale)}
              </>
            )}
          </div>
        </div>
        <button
          onClick={retry}
          disabled={loading}
          className="inline-flex items-center gap-1 rounded-md border border-border bg-background px-2 py-1 text-[11.5px] font-semibold text-muted-foreground hover:border-primary/60 hover:text-primary disabled:opacity-40"
          title={t("wallet.retry_title", "重试")}
        >
          <RefreshCw className={cn("h-3 w-3", loading && "animate-spin")} />
          {error ? t("wallet.retry", "重试") : t("wallet.refresh", "刷新")}
        </button>
      </header>

      <div className={cn("mt-3 grid gap-3", compact ? "grid-cols-3" : "grid-cols-1 sm:grid-cols-3")}>
        <Stat
          label={t("wallet.bal", "钱包余额")}
          value={loading && !summary ? "…" : `$${totalUsd.toFixed(2)}`}
          hint={t("wallet.bal_hint", "可兑成字符的钱")}
        />
        <Stat
          label={t("wallet.conv", "可兑字符")}
          value={loading && !summary ? "…" : quotaPreview.toLocaleString()}
          hint={t("wallet.conv_hint", "兑换入账后才可扣")}
          accent
        />
        <Stat
          label={t("wallet.avail", "可用字符")}
          value={charsRemaining.toLocaleString()}
          hint={t("wallet.avail_hint", "会员+已兑 · API 扣这里")}
        />
      </div>

      {!compact && (
        <div className="mt-3 space-y-1.5">
          <p className="text-[11.5px] leading-relaxed text-muted-foreground">
            {t("wallet.rule", "先扣可用字符（会员入账）。不够时用钱包余额兑换 → 入账到可用字符后再扣。字符包直接加可用字符。")}
          </p>
          <div className="flex flex-wrap gap-1.5">
          {funded.length === 0 && !loading && !error && (
            <span className="text-[11.5px] text-muted-foreground">
              {t("wallet.no_bal", "暂无余额，前往会员中心完成充值。")}
            </span>
          )}
          {funded.map((w) => {
            const meta = CHAIN_META.find((c) => c.id === w.chain)!;
            return (
              <span
                key={w.chain}
                className="inline-flex items-center gap-1.5 rounded-md border border-border bg-surface-2/50 px-2 py-1 text-[11.5px]"
                title={meta.label}
              >
                <span
                  className="h-2 w-2 rounded-full"
                  style={{ backgroundColor: meta.accent }}
                />
                <span className="font-semibold">{meta.short}</span>
                <span className="font-mono tabular-nums text-muted-foreground">
                  {formatAmount(w.balance ?? 0, w.currency ?? meta.asset)} {w.currency ?? meta.asset}
                </span>
              </span>
            );
          })}
          </div>
        </div>
      )}

      {error && (
        <div className="mt-3 flex items-center justify-between rounded-lg border border-warning/30 bg-warning/10 px-3 py-2 text-[12px] text-warning">
          <span className="inline-flex items-center gap-1.5">
            <AlertTriangle className="h-3.5 w-3.5" />
            {t("wallet.offline", "无法连接钱包服务，显示的是最近缓存快照。")}
          </span>
          <button
            onClick={retry}
            className="inline-flex items-center gap-1 rounded-md border border-warning/40 bg-background px-2 py-1 text-[11px] font-bold hover:brightness-110"
          >
            <RefreshCw className="h-3 w-3" /> {t("wallet.retry_now", "立即重试")}
          </button>
        </div>
      )}
    </section>
  );
}

function Stat({
  label,
  value,
  hint,
  accent,
}: {
  label: string;
  value: string;
  hint?: string;
  accent?: boolean;
}) {
  return (
    <div className="rounded-lg border border-border bg-surface-2/40 px-3 py-2">
      <div className="text-[10.5px] font-semibold uppercase tracking-wider text-muted-foreground">
        {label}
      </div>
      <div
        className={cn(
          "mt-0.5 font-bold tabular-nums",
          accent ? "text-primary text-[18px]" : "text-[17px]",
        )}
      >
        {value}
      </div>
      {hint && <div className="text-[10.5px] text-muted-foreground">{hint}</div>}
      {accent && <TrendingUp className="hidden" />}
    </div>
  );
}
