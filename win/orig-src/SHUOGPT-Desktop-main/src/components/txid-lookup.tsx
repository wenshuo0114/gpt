import { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Clock3,
  Download,
  ExternalLink,
  FileText,
  Info,
  Loader2,
  Printer,
  RefreshCcw,
  Search,
  ShieldAlert,
  ShieldCheck,
  XCircle,
} from "lucide-react";
import {
  CHAIN_META,
  type ChainId,
} from "@/lib/crypto-wallets";
import {
  findOrder,
  listOrders,
  refreshOrder,
  submitOrder,
  subscribeOrders,
  type OrderStatus,
  type TopupOrder,
} from "@/lib/topup-orders";
import { validateTxidForChain, chainExpectations } from "@/lib/txid-validator";
import { downloadReceiptHtml, openReceipt } from "@/lib/topup-receipt";
import { useToast } from "./toast";
import { useI18n } from "@/lib/i18n";
import { cn } from "@/lib/utils";

interface Props {
  className?: string;
  defaultChain?: ChainId;
}

/**
 * TxID lookup & submission — user pastes their transaction hash, we
 * register it in the mock pipeline (or find an existing record) and
 * render the confirmation progress + credited character amount.
 */
export function TxidLookup({ className, defaultChain = "usdt_trc20" }: Props) {
  const [txid, setTxid] = useState("");
  const [chain, setChain] = useState<ChainId>(defaultChain);
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [selected, setSelected] = useState<string | null>(null);
  const [orders, setOrders] = useState<TopupOrder[]>(() => listOrders());
  const [busy, setBusy] = useState(false);
  const { success, error, info } = useToast();
  const { t } = useI18n();

  useEffect(() => subscribeOrders(() => setOrders(listOrders())), []);

  const activeOrder = useMemo(
    () => (selected ? orders.find((o) => o.txid === selected) : undefined),
    [selected, orders],
  );

  const validation = useMemo(
    () => validateTxidForChain(chain, txid),
    [chain, txid],
  );
  const expectation = useMemo(() => chainExpectations(chain), [chain]);
  const canSubmit =
    txid.trim().length >= 8 && !busy && validation.level !== "error";

  const onSubmit = async () => {
    if (!canSubmit) return;
    setBusy(true);
    try {
      const order = submitOrder({ txid: txid.trim(), chain, amount, note });
      setSelected(order.txid);
      if (order.status === "failed") {
        error(t("txid.toast_submit_fail_title"), order.failureReason ?? t("txid.invalid"));
      } else if (order.submittedAt < Date.now() - 2000) {
        info(t("txid.toast_exists_title"), t("txid.toast_exists_msg"));
      } else {
        success(t("txid.toast_submitted_title"), t("txid.toast_submitted_msg"));
      }
      setTxid("");
      setAmount("");
      setNote("");
    } finally {
      setBusy(false);
    }
  };

  const onLookup = () => {
    const key = txid.trim();
    if (!key) return;
    const found = findOrder(key);
    if (!found) {
      error(t("txid.toast_not_found_title"), t("txid.toast_not_found_msg"));
      return;
    }
    setSelected(found.txid);
    refreshOrder(found.txid);
  };

  return (
    <section className={cn("panel p-5", className)}>
      <header>
        <div className="text-eyebrow">{t("txid.eyebrow", "到账查询")}</div>
        <h3 className="mt-1 text-[16px] font-bold">{t("txid.title", "查看充值进度与到账结果")}</h3>
        <p className="mt-1 text-[12.5px] text-muted-foreground">
          {t("txid.desc", "转账完成后，粘贴区块浏览器上的交易哈希 (TxID)。系统会自动跟踪链上确认数并在达到所需确认后为你入账。")}
        </p>
      </header>

      {/* Submit form */}
      <div className="mt-4 grid gap-3 rounded-xl border border-border bg-surface-2/60 p-4">
        <label className="grid gap-1.5">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
            TxID / Transaction hash
          </span>
          <div className="flex gap-2">
            <input
              value={txid}
              onChange={(e) => setTxid(e.target.value)}
              placeholder={t("txid.ph_hash", "0x... 或 T...")}
              className="flex-1 rounded-md border border-border bg-background px-3 py-2 font-mono text-[12.5px] outline-none focus:border-primary/60"
              spellCheck={false}
              autoComplete="off"
            />
            <button
              onClick={onLookup}
              disabled={!txid.trim()}
              className="inline-flex items-center gap-1.5 rounded-md border border-border bg-background px-3 py-2 text-[12px] font-semibold hover:border-primary/60 hover:text-primary disabled:opacity-40"
              title={t("txid.lookup_title", "仅查询已提交记录")}
            >
              <Search className="h-3.5 w-3.5" /> {t("txid.lookup", "查询")}
            </button>
          </div>
        </label>

        {/* Live TxID ↔ chain validation banner */}
        {txid.trim() && (
          <ValidationBanner
            validation={validation}
            onApplySuggested={
              validation.suggestedChain
                ? () => setChain(validation.suggestedChain!)
                : undefined
            }
          />
        )}

        <div className="grid gap-3 sm:grid-cols-[1fr_1fr]">
          <label className="grid gap-1.5">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              {t("txid.network", "网络")}
            </span>
            <select
              value={chain}
              onChange={(e) => setChain(e.target.value as ChainId)}
              className="w-full rounded-md border border-border bg-background px-3 py-2 text-[13px] outline-none focus:border-primary/60"
            >
              {CHAIN_META.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.short}
                </option>
              ))}
            </select>
            <div className="mt-1 rounded-md border border-border/70 bg-background/60 px-2.5 py-2 text-[11px] leading-relaxed text-muted-foreground">
              <div className="flex items-start gap-1.5">
                <Info className="mt-0.5 h-3 w-3 shrink-0 text-primary" />
                <div className="space-y-0.5">
                  <div><span className="font-semibold text-foreground">{t("txid.hash_lbl", "TxID：")}</span>{t(expectation.txidPattern)}</div>
                  <div><span className="font-semibold text-foreground">{t("txid.addr_lbl", "地址：")}</span>{t(expectation.addressPattern)}</div>
                  {expectation.gasReminder && (
                    <div className="text-[10.5px] text-muted-foreground/90">{t(expectation.gasReminder)}</div>
                  )}
                </div>
              </div>
            </div>
          </label>
          <label className="grid gap-1.5">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              {t("txid.amount", "转账金额 (可选)")}
            </span>
            <input
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              placeholder={t("txid.amount_ph", "例如 50 USDT")}
              className="w-full rounded-md border border-border bg-background px-3 py-2 text-[13px] outline-none focus:border-primary/60"
            />
          </label>
        </div>

        <label className="grid gap-1.5">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
            {t("txid.note", "备注 (可选)")}
          </span>
          <input
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder={t("txid.note_ph", "订单号 / 邮箱 / 邀请码")}
            className="w-full rounded-md border border-border bg-background px-3 py-2 text-[13px] outline-none focus:border-primary/60"
          />
        </label>

        {/* Pre-submit network confirmation card */}
        {txid.trim() && validation.level !== "error" && (
          <NetworkConfirmCard chain={chain} txid={txid.trim()} amount={amount} validation={validation} />
        )}

        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <div className="flex items-start gap-1.5 text-[11.5px] text-muted-foreground">
            <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            {t("txid.only_official", "仅接受官方地址收到的转账，请务必使用对应网络。")}
          </div>
          <button
            onClick={onSubmit}
            disabled={!canSubmit}
            className="inline-flex items-center gap-1.5 rounded-md bg-primary px-4 py-2 text-[12.5px] font-bold text-primary-foreground hover:brightness-110 disabled:opacity-40"
          >
            {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
            {t("txid.submit", "确认无误 · 提交并跟踪")}
          </button>
        </div>
      </div>

      {/* Active order detail */}
      {activeOrder && <OrderProgress order={activeOrder} onRefresh={() => refreshOrder(activeOrder.txid)} />}

      {/* Recent list */}
      {orders.length > 0 && (
        <div className="mt-5">
          <div className="mb-2 flex items-center justify-between">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              {t("txid.recent_submissions")}
            </div>
            <span className="text-[11px] text-muted-foreground">{t("txid.count_unit").replace("{n}", String(orders.length))}</span>
          </div>
          <ul className="grid gap-1.5">
            {orders.slice(0, 6).map((o) => (
              <li key={o.txid}>
                <button
                  onClick={() => setSelected(o.txid)}
                  className={cn(
                    "flex w-full items-center gap-2 rounded-md border px-3 py-2 text-left text-[12px] transition-colors",
                    selected === o.txid
                      ? "border-primary/60 bg-primary/10"
                      : "border-border bg-surface/60 hover:border-primary/40",
                  )}
                >
                  <StatusDot status={o.status} />
                  <span className="min-w-0 flex-1 truncate font-mono text-[11.5px]">{o.txid}</span>
                  <span className="shrink-0 rounded-full bg-muted px-2 py-0.5 text-[10.5px] font-semibold text-muted-foreground">
                    {CHAIN_META.find((c) => c.id === o.chain)?.short}
                  </span>
                  <StatusLabel status={o.status} />
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}

function OrderProgress({ order, onRefresh }: { order: TopupOrder; onRefresh: () => void }) {
  const { success, error } = useToast();
  const { t } = useI18n();
  const meta = CHAIN_META.find((c) => c.id === order.chain)!;
  const pct = Math.min(
    100,
    Math.round((order.confirmations / order.requiredConfirmations) * 100),
  );
  const isDone = order.status === "credited";
  const isFail = order.status === "failed";

  const openReceiptWindow = () => {
    const ok = openReceipt(order);
    if (ok) success(t("txid.toast_receipt_generated_title"), t("txid.toast_receipt_generated_msg"));
    else error(t("txid.toast_popup_fail_title"), t("txid.toast_popup_fail_msg"));
  };
  const downloadReceiptFile = () => {
    downloadReceiptHtml(order);
    success(t("txid.toast_receipt_downloaded_title"), t("txid.toast_receipt_downloaded_msg"));
  };


  return (
    <div
      className={cn(
        "mt-4 rounded-xl border p-4",
        isDone
          ? "border-success/40 bg-success/10"
          : isFail
            ? "border-destructive/40 bg-destructive/10"
            : "border-primary/40 bg-primary/5",
      )}
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <StatusDot status={order.status} />
            <span className="text-[13.5px] font-bold">
              <StatusLabel status={order.status} verbose />
            </span>
            <span className="rounded-full bg-muted px-2 py-0.5 text-[10.5px] font-semibold text-muted-foreground">
              {meta.short}
            </span>
          </div>
          <div className="mt-1 truncate font-mono text-[11.5px] text-muted-foreground">
            {order.txid}
          </div>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            onClick={onRefresh}
            disabled={isDone || isFail}
            className="inline-flex items-center gap-1 rounded-md border border-border bg-background px-2 py-1 text-[11.5px] font-semibold hover:border-primary/60 hover:text-primary disabled:opacity-40"
          >
            <RefreshCcw className="h-3 w-3" /> {t("txid.refresh")}
          </button>
          <a
            href={order.explorerUrl}
            target="_blank"
            rel="noreferrer noopener"
            className="inline-flex items-center gap-1 rounded-md border border-border bg-background px-2 py-1 text-[11.5px] font-semibold hover:border-primary/60 hover:text-primary"
          >
            {t("txid.explorer")} <ExternalLink className="h-3 w-3" />
          </a>
        </div>
      </div>

      {!isFail && (
        <div className="mt-3">
          <div className="flex items-center justify-between text-[11.5px] text-muted-foreground">
            <span>
              {t("txid.confirmations_label")} {order.confirmations} / {order.requiredConfirmations}
            </span>
            <span>{pct}%</span>
          </div>
          <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-muted">
            <div
              className={cn(
                "h-full transition-[width] duration-500",
                isDone ? "bg-success" : "bg-primary",
              )}
              style={{ width: `${pct}%` }}
            />
          </div>
        </div>
      )}

      <dl className="mt-3 grid gap-2 text-[12px] sm:grid-cols-2">
        <div>
          <dt className="text-[10.5px] font-semibold uppercase tracking-wider text-muted-foreground">
            {t("txid.amount_label")}
          </dt>
          <dd className="font-semibold">{order.amount}</dd>
        </div>
        <div>
          <dt className="text-[10.5px] font-semibold uppercase tracking-wider text-muted-foreground">
            {t("txid.submitted_at_label")}
          </dt>
          <dd className="font-semibold">{new Date(order.submittedAt).toLocaleString()}</dd>
        </div>
        {order.charactersCredited != null && (
          <div>
            <dt className="text-[10.5px] font-semibold uppercase tracking-wider text-muted-foreground">
              {t("txid.credited_chars_label")}
            </dt>
            <dd className="font-bold text-success dark:text-success">
              +{order.charactersCredited.toLocaleString()} chars
            </dd>
          </div>
        )}
        {order.note && (
          <div>
            <dt className="text-[10.5px] font-semibold uppercase tracking-wider text-muted-foreground">
              {t("txid.note_label")}
            </dt>
            <dd className="font-semibold">{order.note}</dd>
          </div>
        )}
        {order.failureReason && (
          <div className="sm:col-span-2">
            <dt className="text-[10.5px] font-semibold uppercase tracking-wider text-muted-foreground">
              {t("txid.failure_reason_label")}
            </dt>
            <dd className="font-semibold text-destructive">{order.failureReason}</dd>
          </div>
        )}
      </dl>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-dashed border-border bg-background/60 p-3">
        <div className="flex items-start gap-1.5 text-[11.5px] text-muted-foreground">
          <FileText className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary" />
          <div>
            <div className="font-semibold text-foreground">{t("txid.receipt_title")}</div>
            <div>{t("txid.receipt_desc")}</div>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            onClick={openReceiptWindow}
            className="inline-flex items-center gap-1.5 rounded-md bg-primary px-3 py-1.5 text-[11.5px] font-bold text-primary-foreground hover:brightness-110"
          >
            <Printer className="h-3.5 w-3.5" /> {t("txid.gen_pdf")}
          </button>
          <button
            onClick={downloadReceiptFile}
            className="inline-flex items-center gap-1.5 rounded-md border border-border bg-background px-3 py-1.5 text-[11.5px] font-semibold hover:border-primary/60 hover:text-primary"
          >
            <Download className="h-3.5 w-3.5" /> {t("txid.download_copy")}
          </button>
        </div>
      </div>
    </div>
  );
}

function StatusDot({ status }: { status: OrderStatus }) {
  const map = {
    pending: <Clock3 className="h-3.5 w-3.5 text-warning" />,
    confirming: <Loader2 className="h-3.5 w-3.5 animate-spin text-primary" />,
    credited: <CheckCircle2 className="h-3.5 w-3.5 text-success" />,
    failed: <XCircle className="h-3.5 w-3.5 text-destructive" />,
  } as const;
  return map[status];
}

function StatusLabel({ status, verbose = false }: { status: OrderStatus; verbose?: boolean }) {
  const { t } = useI18n();
  const short = {
    pending: t("txid.status_short_pending"),
    confirming: t("txid.status_short_confirming"),
    credited: t("txid.status_short_credited"),
    failed: t("txid.status_short_failed"),
  } as const;
  const long = {
    pending: t("txid.status_long_pending"),
    confirming: t("txid.status_long_confirming"),
    credited: t("txid.status_long_credited"),
    failed: t("txid.status_long_failed"),
  } as const;
  return (
    <span
      className={cn(
        "shrink-0 text-[11px] font-bold",
        status === "credited" && "text-success dark:text-success",
        status === "failed" && "text-destructive",
        status === "confirming" && "text-primary",
        status === "pending" && "text-warning dark:text-warning",
      )}
    >
      {verbose ? long[status] : short[status]}
    </span>
  );
}

function ValidationBanner({
  validation,
  onApplySuggested,
}: {
  validation: ReturnType<typeof validateTxidForChain>;
  onApplySuggested?: () => void;
}) {
  const { t } = useI18n();
  if (!validation.title && !validation.message) return null;
  const isError = validation.level === "error";
  const isWarn = validation.level === "warn";
  const Icon = isError ? ShieldAlert : isWarn ? AlertTriangle : ShieldCheck;
  const suggested = validation.suggestedChain
    ? CHAIN_META.find((c) => c.id === validation.suggestedChain)
    : undefined;
  return (
    <div
      role={isError ? "alert" : "status"}
      className={cn(
        "flex items-start gap-2 rounded-lg border px-3 py-2.5 text-[12px]",
        isError && "border-destructive/50 bg-destructive/10 text-destructive",
        isWarn && "border-warning/50 bg-warning/10 text-warning dark:text-warning",
        !isError && !isWarn && "border-success/40 bg-success/10 text-success ",
      )}
    >
      <Icon className="mt-0.5 h-4 w-4 shrink-0" />
      <div className="min-w-0 flex-1">
        <div className="text-[12.5px] font-bold">{t(validation.title)}</div>
        <div className="mt-0.5 leading-relaxed opacity-90">{t(validation.message)}</div>
        {suggested && onApplySuggested && (
          <button
            onClick={onApplySuggested}
            className="mt-2 inline-flex items-center gap-1 rounded-md border border-current/40 bg-background/60 px-2 py-1 text-[11px] font-bold hover:bg-background"
          >
            {t("txid.switch_to").replace("{chain}", suggested.short)}
          </button>
        )}
      </div>
    </div>
  );
}

// Estimated network fees (indicative; real fees fluctuate with mempool state).
const FEE_ESTIMATES: Record<ChainId, { fee: string; time: string; usd: string }> = {
  usdt_trc20: { fee: "~1 TRX", time: "≈ 1 min", usd: "≈ $0.15" },
  trx:        { fee: "~1 TRX", time: "≈ 1 min", usd: "≈ $0.15" },
  usdt_erc20: { fee: "~0.0015 ETH", time: "3-5 min", usd: "≈ $4-8" },
  usdc_erc20: { fee: "~0.0015 ETH", time: "3-5 min", usd: "≈ $4-8" },
  eth:        { fee: "~0.0008 ETH", time: "1-3 min", usd: "≈ $2-4" },
};

function NetworkConfirmCard({
  chain,
  txid,
  amount,
  validation,
}: {
  chain: ChainId;
  txid: string;
  amount: string;
  validation: ReturnType<typeof validateTxidForChain>;
}) {
  const { t } = useI18n();
  const meta = CHAIN_META.find((c) => c.id === chain)!;
  const fee = FEE_ESTIMATES[chain];
  const isEvm = chain === "usdt_erc20" || chain === "usdc_erc20" || chain === "eth";
  const detected = validation.level === "ok"
    ? (isEvm ? t("txid.detect_evm") : t("txid.detect_tron"))
    : validation.level === "warn"
      ? t("txid.detect_pending")
      : t("txid.detect_unknown");
  const detectedTone =
    validation.level === "ok"
      ? "text-success dark:text-success"
      : "text-warning dark:text-warning";
  const short = `${txid.slice(0, 10)}…${txid.slice(-8)}`;

  return (
    <div className="rounded-xl border border-primary/40 bg-primary/5 p-3.5">
      <div className="flex items-center gap-2">
        <ShieldCheck className="h-4 w-4 text-primary" />
        <div className="text-[12.5px] font-bold">{t("txid.review_title")}</div>
        <span className="ml-auto rounded-full bg-primary/15 px-2 py-0.5 text-[10.5px] font-bold text-primary">
          Step 1 / 1
        </span>
      </div>
      <p className="mt-1 text-[11.5px] text-muted-foreground">
        {t("txid.review_desc")}
      </p>

      <dl className="mt-3 grid gap-2 text-[12px] sm:grid-cols-2">
        <div className="rounded-md border border-border bg-background/70 p-2.5">
          <dt className="text-[10.5px] font-semibold uppercase tracking-wider text-muted-foreground">
            {t("txid.selected_network")}
          </dt>
          <dd className="mt-0.5 flex items-center gap-2 font-bold">
            <span
              className="inline-block h-2.5 w-2.5 rounded-full"
              style={{ background: meta.accent }}
            />
            {meta.label}
          </dd>
          <div className="mt-0.5 text-[11px] text-muted-foreground">{meta.network}</div>
        </div>

        <div className="rounded-md border border-border bg-background/70 p-2.5">
          <dt className="text-[10.5px] font-semibold uppercase tracking-wider text-muted-foreground">
            {t("txid.txid_detect_result")}
          </dt>
          <dd className={cn("mt-0.5 font-bold", detectedTone)}>{detected}</dd>
          <div className="mt-0.5 truncate font-mono text-[11px] text-muted-foreground">{short}</div>
        </div>

        <div className="rounded-md border border-border bg-background/70 p-2.5">
          <dt className="text-[10.5px] font-semibold uppercase tracking-wider text-muted-foreground">
            {t("txid.est_fee")}
          </dt>
          <dd className="mt-0.5 font-bold">{fee.fee} <span className="text-muted-foreground font-normal">/ {fee.usd}</span></dd>
          <div className="mt-0.5 text-[11px] text-muted-foreground">{t("txid.eta_label").replace("{time}", fee.time)}</div>
        </div>

        <div className="rounded-md border border-border bg-background/70 p-2.5">
          <dt className="text-[10.5px] font-semibold uppercase tracking-wider text-muted-foreground">
            {t("txid.final_network")}
          </dt>
          <dd className="mt-0.5 flex items-center gap-1.5 font-bold text-primary">
            <CheckCircle2 className="h-3.5 w-3.5" />
            {meta.short}
          </dd>
          <div className="mt-0.5 text-[11px] text-muted-foreground">
            {amount ? t("txid.settle_with_amount").replace("{amount}", amount).replace("{asset}", meta.asset) : t("txid.settle_with").replace("{asset}", meta.asset)}
          </div>
        </div>
      </dl>

      <div className="mt-2.5 flex items-start gap-1.5 rounded-md border border-dashed border-primary/40 bg-background/50 px-2.5 py-1.5 text-[11px] text-muted-foreground">
        <Info className="mt-0.5 h-3 w-3 shrink-0 text-primary" />
        {t("txid.confirm_footer")}
      </div>
    </div>
  );
}
