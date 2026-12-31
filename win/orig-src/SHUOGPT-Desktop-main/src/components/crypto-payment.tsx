import { useEffect, useState } from "react";
import { Copy, Check, ShieldAlert, QrCode, Settings2, ExternalLink, Lock } from "lucide-react";
import { Link } from "@tanstack/react-router";
import {
  CHAIN_META,
  fallbackQrUrl,
  getWallets,
  subscribe,
  syncWalletsFromServer,
  type ChainId,
  type WalletEntry,
} from "@/lib/crypto-wallets";
import { useToast } from "./toast";
import { useI18n } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { useSupport } from "./support-drawer";
import { PAYMENTS_LOCK_DETAIL } from "@/lib/feature-gates";

interface Props {
  className?: string;
  compact?: boolean;
  showAdminLink?: boolean;
  locked?: boolean;
}

export function CryptoPayment({ className, compact, showAdminLink = true, locked = false }: Props) {
  const [wallets, setWallets] = useState<WalletEntry[]>(() => getWallets());
  const [active, setActive] = useState<ChainId>("usdt_trc20");
  const [copied, setCopied] = useState<string | null>(null);
  const { success, error } = useToast();
  const { t } = useI18n();
  const support = useSupport();

  useEffect(() => {
    syncWalletsFromServer().catch(() => {});
    const un = subscribe(() => setWallets(getWallets()));
    return un;
  }, []);

  const current = wallets.find((w) => w.chain === active)!;
  const meta = CHAIN_META.find((c) => c.id === active)!;
  const hasAddr = Boolean(current.address.trim());
  const qrSrc = hasAddr
    ? current.qrImage?.trim() || fallbackQrUrl(current.address.trim())
    : "";

  const copy = async (value: string) => {
    if (!value) return;
    try {
      await navigator.clipboard.writeText(value);
      setCopied(value);
      success(t("crypto.copied", "已复制"), value);
      setTimeout(() => setCopied((c) => (c === value ? null : c)), 1500);
    } catch {
      error(t("crypto.copy_fail", "复制失败"), t("crypto.copy_fail_sub", "请手动选中地址复制"));
    }
  };

  return (
    <section className={cn("panel p-5", className)}>
      <header className="flex items-start justify-between gap-3">
        <div>
          <div className="text-eyebrow">{t("crypto.eyebrow", "加密货币充值")}</div>
          <h3 className="mt-1 text-[16px] font-bold">{t("crypto.title", "USDT / ETH / USDC / TRX 收款")}</h3>
          <p className="mt-1 text-[12.5px] text-muted-foreground">
            {t("crypto.desc", "向下方地址转账后，请把交易哈希 (TxID) 提交给客服，1 个工作日内到账。地址由官方后台维护，切勿相信任何私聊改址请求。")}
          </p>
        </div>
        {showAdminLink && (
          <Link
            to="/admin/wallets"
            className="hidden shrink-0 items-center gap-1 rounded-md border border-border bg-background px-2.5 py-1.5 text-[11.5px] font-semibold text-muted-foreground hover:border-primary/60 hover:text-primary sm:inline-flex"
            title="Admin"
          >
            <Settings2 className="h-3.5 w-3.5" /> {t("crypto.admin", "后台管理")}
          </Link>
        )}
      </header>

      {/* Chain tabs */}
      <div className="mt-4 flex flex-wrap gap-1.5">
        {CHAIN_META.map((c) => {
          const on = c.id === active;
          const filled = Boolean(wallets.find((w) => w.chain === c.id)?.address);
          return (
            <button
              key={c.id}
              onClick={() => setActive(c.id)}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-[12px] font-semibold transition-colors",
                on
                  ? "border-primary/60 bg-primary/15 text-primary"
                  : "border-border bg-surface/60 text-muted-foreground hover:border-primary/40 hover:text-foreground",
              )}
            >
              <span
                className="h-2 w-2 rounded-full"
                style={{ backgroundColor: filled ? c.accent : "var(--color-muted-foreground)" }}
              />
              {c.short}
            </button>
          );
        })}
      </div>

      <div className={cn("mt-5 grid gap-5", compact ? "" : "md:grid-cols-[220px_1fr]")}>
        {/* QR */}
        <div className="flex flex-col items-center gap-2">
          <div className="grid h-[220px] w-[220px] place-items-center overflow-hidden rounded-xl border border-border bg-white p-3">
            {hasAddr ? (
              <img
                src={qrSrc}
                alt={`${meta.short} QR code`}
                className="h-full w-full object-contain"
                loading="lazy"
              />
            ) : (
              <div className="flex flex-col items-center gap-1.5 text-muted-foreground">
                <QrCode className="h-8 w-8" />
                <div className="text-[11.5px]">{t("crypto.qr_empty", "后台尚未配置")}</div>
              </div>
            )}
          </div>
          <div className="text-[11px] text-muted-foreground">
            {meta.network}
          </div>
        </div>

        {/* Address */}
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className="text-[13px] font-bold">{meta.label}</span>
            <span className="rounded-full bg-muted px-2 py-0.5 text-[10.5px] font-semibold text-muted-foreground">
              {meta.asset}
            </span>
          </div>
          <div className="mt-1 text-[12px] text-muted-foreground">
            {t(`crypto.note.${meta.id}`, meta.note)}
          </div>

          <div className="mt-3">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              {t("crypto.addr_label", "收款地址")}
            </div>
            <div className="mt-1.5 flex items-center gap-2 rounded-lg border border-border bg-surface-2/60 px-3 py-2.5">
              <span className="min-w-0 flex-1 truncate font-mono text-[12.5px] font-semibold">
                {hasAddr ? current.address : t("crypto.addr_empty", "—— 后台尚未粘贴地址 ——")}
              </span>
              <button
                onClick={() => copy(current.address)}
                disabled={!hasAddr}
                className="inline-flex items-center gap-1 rounded-md border border-border bg-background px-2 py-1 text-[11.5px] font-semibold hover:border-primary/60 hover:text-primary disabled:opacity-40"
              >
                {copied === current.address ? (
                  <Check className="h-3 w-3 text-primary" />
                ) : (
                  <Copy className="h-3 w-3" />
                )}
                {copied === current.address ? "Copied" : "Copy"}
              </button>
            </div>
          </div>

          {current.memo && (
            <div className="mt-3">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                Memo / Tag
              </div>
              <div className="mt-1.5 flex items-center gap-2 rounded-lg border border-border bg-surface-2/60 px-3 py-2.5">
                <span className="min-w-0 flex-1 truncate font-mono text-[12.5px] font-semibold">
                  {current.memo}
                </span>
                <button
                  onClick={() => copy(current.memo!)}
                  className="inline-flex items-center gap-1 rounded-md border border-border bg-background px-2 py-1 text-[11.5px] font-semibold hover:border-primary/60 hover:text-primary"
                >
                  {copied === current.memo ? (
                    <Check className="h-3 w-3 text-primary" />
                  ) : (
                    <Copy className="h-3 w-3" />
                  )}
                  Copy
                </button>
              </div>
            </div>
          )}

          <div className="mt-4 flex items-start gap-2 rounded-lg border border-warning/30 bg-warning/10 p-3 text-[12px] text-warning dark:text-warning">
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
            <div>
              {t("crypto.warn", "请务必使用 {network} 网络转账。跨链转账（例如把 TRC20 USDT 打到 ERC20 地址）资产将永久丢失，官方无法找回。").replace("{network}", meta.network)}
            </div>
          </div>

          <button
            type="button"
            onClick={() => !locked && support.open("support")}
            disabled={locked}
            className="mt-4 inline-flex items-center gap-1.5 rounded-md bg-primary px-3 py-1.5 text-[12.5px] font-bold text-primary-foreground hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-40"
          >
            {t("crypto.submit_txid")} <ExternalLink className="h-3 w-3" />
          </button>
          {locked && (
            <div className="mt-3 flex items-start gap-2 rounded-lg border border-warning/30 bg-warning/10 p-3 text-[12px] text-warning">
              <Lock className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{PAYMENTS_LOCK_DETAIL}</span>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
