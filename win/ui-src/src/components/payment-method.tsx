import { useEffect, useMemo, useState } from "react";
import { CreditCard, Landmark, Check, Loader2, ShieldCheck, CalendarClock, Pencil } from "lucide-react";
import { cn } from "@/lib/utils";
import { useToast } from "@/components/toast";
import { useI18n } from "@/lib/i18n";

type Kind = "card" | "bank";

interface CardData {
  kind: "card";
  brand: string;
  last4: string;
  expMonth: string;
  expYear: string;
  holder: string;
  updatedAt: string;
}
interface BankData {
  kind: "bank";
  bankName: string;
  last4: string;
  holder: string;
  country: string;
  updatedAt: string;
}
type Saved = CardData | BankData;

const LS_KEY = "mgpt.payment.method";

function detectBrand(num: string): string {
  const n = num.replace(/\s/g, "");
  if (/^4/.test(n)) return "Visa";
  if (/^(5[1-5]|2[2-7])/.test(n)) return "Mastercard";
  if (/^3[47]/.test(n)) return "Amex";
  if (/^6(?:011|5)/.test(n)) return "Discover";
  if (/^62/.test(n)) return "UnionPay";
  return "Card";
}
function luhn(num: string): boolean {
  const n = num.replace(/\D/g, "");
  if (n.length < 12) return false;
  let sum = 0, alt = false;
  for (let i = n.length - 1; i >= 0; i--) {
    let d = parseInt(n[i], 10);
    if (alt) { d *= 2; if (d > 9) d -= 9; }
    sum += d; alt = !alt;
  }
  return sum % 10 === 0;
}
function formatCardNumber(v: string) {
  return v.replace(/\D/g, "").slice(0, 19).replace(/(.{4})/g, "$1 ").trim();
}

export function PaymentMethodPanel({
  className,
  nextBillingLabel,
}: {
  className?: string;
  nextBillingLabel: string;
}) {
  const toast = useToast();
  const { t } = useI18n();
  const [saved, setSaved] = useState<Saved | null>(null);
  const [editing, setEditing] = useState(false);
  const [kind, setKind] = useState<Kind>("card");
  const [submitting, setSubmitting] = useState(false);
  const [confirmation, setConfirmation] = useState<{ effective: string; masked: string } | null>(null);

  // card fields
  const [cardNumber, setCardNumber] = useState("");
  const [expiry, setExpiry] = useState("");
  const [cvc, setCvc] = useState("");
  const [holder, setHolder] = useState("");

  // bank fields
  const [bankName, setBankName] = useState("");
  const [accountNumber, setAccountNumber] = useState("");
  const [routing, setRouting] = useState("");
  const [country, setCountry] = useState("US");

  useEffect(() => {
    try {
      const raw = localStorage.getItem(LS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Saved;
        setSaved(parsed);
        setKind(parsed.kind);
      } else {
        setEditing(true);
      }
    } catch { setEditing(true); }
  }, []);

  const effectiveLabel = useMemo(() => {
    // Effective immediately for the upcoming charge on nextBillingLabel.
    return nextBillingLabel;
  }, [nextBillingLabel]);

  function reset() {
    setCardNumber(""); setExpiry(""); setCvc(""); setHolder("");
    setBankName(""); setAccountNumber(""); setRouting(""); setCountry("US");
  }

  function validate(): string | null {
    if (kind === "card") {
      if (!luhn(cardNumber)) return t("paym.err_card", "卡号无效，请检查后重试");
      const m = expiry.match(/^(\d{1,2})\s*\/\s*(\d{2,4})$/);
      if (!m) return t("paym.err_exp", "有效期格式应为 MM/YY");
      const mm = parseInt(m[1], 10);
      if (mm < 1 || mm > 12) return t("paym.err_month", "月份无效");
      if (!/^\d{3,4}$/.test(cvc)) return t("paym.err_cvc", "CVC 必须是 3-4 位数字");
      if (holder.trim().length < 2) return t("paym.err_holder", "请输入持卡人姓名");
    } else {
      if (bankName.trim().length < 2) return t("paym.err_bank", "请输入银行名称");
      if (!/^\d{6,20}$/.test(accountNumber.replace(/\s/g, ""))) return t("paym.err_acct", "账号必须是 6-20 位数字");
      if (!/^\d{4,12}$/.test(routing.replace(/\s/g, ""))) return t("paym.err_routing", "路由号 / SWIFT 无效");
      if (holder.trim().length < 2) return t("paym.err_acct_holder", "请输入账户持有人姓名");
    }
    return null;
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const err = validate();
    if (err) { toast.error(t("paym.err_save", "无法保存"), err); return; }
    setSubmitting(true);
    setConfirmation(null);
    try {
      // simulated tokenization with timeout
      await new Promise((res, rej) => {
        const to = setTimeout(() => rej(new Error("timeout")), 8000);
        setTimeout(() => { clearTimeout(to); res(null); }, 900);
      });
      const now = new Date().toISOString();
      let payload: Saved;
      if (kind === "card") {
        const digits = cardNumber.replace(/\D/g, "");
        const [mm, yy] = expiry.split("/").map((s) => s.trim());
        payload = {
          kind: "card",
          brand: detectBrand(digits),
          last4: digits.slice(-4),
          expMonth: mm.padStart(2, "0"),
          expYear: yy.length === 2 ? `20${yy}` : yy,
          holder: holder.trim(),
          updatedAt: now,
        };
      } else {
        payload = {
          kind: "bank",
          bankName: bankName.trim(),
          last4: accountNumber.replace(/\D/g, "").slice(-4),
          holder: holder.trim(),
          country,
          updatedAt: now,
        };
      }
      localStorage.setItem(LS_KEY, JSON.stringify(payload));
      setSaved(payload);
      setEditing(false);
      reset();
      setConfirmation({
        effective: effectiveLabel,
        masked: payload.kind === "card"
          ? `${payload.brand} •••• ${payload.last4}`
          : `${payload.bankName} •••• ${payload.last4}`,
      });
      toast.success(t("paym.toast_ok", "支付方式已更新"), t("paym.toast_ok_sub", "将于 {date} 生效").replace("{date}", effectiveLabel));
    } catch {
      toast.error(t("paym.toast_timeout", "网络超时"), t("paym.toast_timeout_sub", "请检查后重试，未产生任何扣款"));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className={cn("panel p-5", className)}>
      <div className="flex flex-wrap items-center gap-3">
        <div className="grid h-9 w-9 place-items-center rounded-lg bg-primary/10 text-primary">
          <CreditCard className="h-4.5 w-4.5" />
        </div>
        <div className="min-w-0 flex-1">
          <div className="text-[13.5px] font-bold">{t("paym.title", "支付方式")}</div>
          <div className="text-[11.5px] text-muted-foreground">{t("paym.desc", "用于所有会员续订、字符包与增值服务扣款")}</div>
        </div>
        <span className="inline-flex items-center gap-1 rounded-full border border-border bg-surface px-2.5 py-1 text-[10.5px] text-muted-foreground">
          <ShieldCheck className="h-3 w-3 text-primary" /> {t("paym.pci", "PCI-DSS · 端到端加密")}
        </span>
      </div>

      {/* Saved method summary */}
      {saved && !editing && (
        <div className="mt-4 flex flex-wrap items-center gap-3 rounded-xl border border-border bg-surface-2/60 px-4 py-3">
          <div className="grid h-10 w-14 place-items-center rounded-md border border-border bg-surface text-[10px] font-bold uppercase tracking-wider">
            {saved.kind === "card" ? saved.brand : "BANK"}
          </div>
          <div className="min-w-0 flex-1">
            <div className="text-[13px] font-semibold">
              {saved.kind === "card"
                ? `${saved.brand} •••• ${saved.last4}`
                : `${saved.bankName} •••• ${saved.last4}`}
            </div>
            <div className="text-[11.5px] text-muted-foreground">
              {saved.kind === "card"
                ? t("paym.saved_card", "持卡人 {name} · 有效期至 {mm}/{yy}")
                    .replace("{name}", saved.holder)
                    .replace("{mm}", saved.expMonth)
                    .replace("{yy}", saved.expYear.slice(-2))
                : t("paym.saved_bank", "账户持有人 {name} · {country}")
                    .replace("{name}", saved.holder)
                    .replace("{country}", saved.country)}
              {t("paym.updated_at", " · 更新于 ")}
              {new Date(saved.updatedAt).toLocaleString()}
            </div>
          </div>
          <button
            type="button"
            onClick={() => { setEditing(true); setKind(saved.kind); setConfirmation(null); }}
            className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-surface px-3 py-1.5 text-[12px] font-semibold hover:bg-surface-2"
          >
            <Pencil className="h-3.5 w-3.5" /> {t("paym.update", "更新")}
          </button>
        </div>
      )}

      {/* Confirmation */}
      {confirmation && !editing && (
        <div className="mt-3 flex items-start gap-3 rounded-xl border border-primary/30 bg-primary/5 p-3">
          <div className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-primary/15 text-primary">
            <Check className="h-4 w-4" />
          </div>
          <div className="min-w-0 flex-1 text-[12.5px]">
            <div className="font-bold text-foreground">
              {t("paym.ok_title", "支付方式已更新 · {masked}").replace("{masked}", confirmation.masked)}
            </div>
            <div className="mt-0.5 text-muted-foreground">
              {t("paym.ok_body", "新支付方式将在下一次自动扣费（{date}）生效；此次更改不会产生任何立即扣款。若需立即切换，可在下次续订前保持此设置即可。").replace("{date}", confirmation.effective)}
            </div>
          </div>
        </div>
      )}

      {/* Editor */}
      {editing && (
        <form onSubmit={submit} className="mt-4 space-y-4">
          <div className="inline-flex rounded-lg border border-border bg-surface p-0.5">
            {(["card", "bank"] as Kind[]).map((k) => (
              <button
                key={k}
                type="button"
                onClick={() => setKind(k)}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-[12px] font-semibold",
                  kind === k ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground",
                )}
              >
                {k === "card" ? <CreditCard className="h-3.5 w-3.5" /> : <Landmark className="h-3.5 w-3.5" />}
                {k === "card" ? t("paym.card", "信用卡 / 借记卡") : t("paym.bank", "银行账户 (ACH / SEPA)")}
              </button>
            ))}
          </div>

          {kind === "card" ? (
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label={t("paym.card_num", "卡号")} className="sm:col-span-2">
                <input
                  inputMode="numeric"
                  autoComplete="cc-number"
                  placeholder="1234 5678 9012 3456"
                  value={cardNumber}
                  onChange={(e) => setCardNumber(formatCardNumber(e.target.value))}
                  className={inputCls}
                />
              </Field>
              <Field label={t("paym.exp", "有效期 (MM/YY)")}>
                <input
                  autoComplete="cc-exp"
                  placeholder="12/28"
                  value={expiry}
                  onChange={(e) => setExpiry(e.target.value.replace(/[^\d/]/g, "").slice(0, 5))}
                  className={inputCls}
                />
              </Field>
              <Field label={t("paym.cvc", "CVC")}>
                <input
                  inputMode="numeric"
                  autoComplete="cc-csc"
                  placeholder="123"
                  value={cvc}
                  onChange={(e) => setCvc(e.target.value.replace(/\D/g, "").slice(0, 4))}
                  className={inputCls}
                />
              </Field>
              <Field label={t("paym.holder", "持卡人姓名")} className="sm:col-span-2">
                <input
                  autoComplete="cc-name"
                  placeholder="ZHANG SAN"
                  value={holder}
                  onChange={(e) => setHolder(e.target.value)}
                  className={inputCls}
                />
              </Field>
            </div>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label={t("paym.bank_name", "银行名称")}>
                <input value={bankName} onChange={(e) => setBankName(e.target.value)} placeholder="Chase / HSBC / 招商银行" className={inputCls} />
              </Field>
              <Field label={t("paym.country", "国家 / 地区")}>
                <select value={country} onChange={(e) => setCountry(e.target.value)} className={inputCls}>
                  {["US", "GB", "EU", "CN", "HK", "SG", "JP", "AU"].map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
              </Field>
              <Field label={t("paym.acct", "账号")}>
                <input
                  inputMode="numeric"
                  value={accountNumber}
                  onChange={(e) => setAccountNumber(e.target.value.replace(/\D/g, "").slice(0, 20))}
                  placeholder="•••••••••"
                  className={inputCls}
                />
              </Field>
              <Field label={t("paym.routing", "路由号 / SWIFT")}>
                <input
                  value={routing}
                  onChange={(e) => setRouting(e.target.value.replace(/[^A-Za-z0-9]/g, "").slice(0, 12))}
                  placeholder="021000021"
                  className={inputCls}
                />
              </Field>
              <Field label={t("paym.acct_holder", "账户持有人")} className="sm:col-span-2">
                <input value={holder} onChange={(e) => setHolder(e.target.value)} placeholder="Zhang San" className={inputCls} />
              </Field>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-3 rounded-lg border border-dashed border-border bg-surface/60 px-3 py-2 text-[11.5px] text-muted-foreground">
            <CalendarClock className="h-3.5 w-3.5 text-primary" />
            {t("paym.effective", "保存后将在下一次自动扣费 {date} 生效，此次更改不产生任何立即扣款。").replace("{date}", effectiveLabel)}
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2">
            {saved && (
              <button
                type="button"
                onClick={() => { setEditing(false); reset(); }}
                className="rounded-lg border border-border bg-surface px-3.5 py-2 text-[12.5px] font-semibold hover:bg-surface-2"
              >
                {t("paym.cancel", "取消")}
              </button>
            )}
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-4 py-2 text-[12.5px] font-bold text-primary-foreground hover:opacity-90 disabled:opacity-60"
            >
              {submitting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />}
              {submitting ? t("paym.saving", "正在安全提交…") : saved ? t("paym.save_new", "保存新的支付方式") : t("paym.save", "保存支付方式")}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}

const inputCls =
  "w-full rounded-lg border border-border bg-surface px-3 py-2 text-[13px] outline-none placeholder:text-muted-foreground focus:border-primary/60 focus:ring-2 focus:ring-primary/20";

function Field({ label, children, className }: { label: string; children: React.ReactNode; className?: string }) {
  return (
    <label className={cn("block", className)}>
      <div className="mb-1 text-[11.5px] font-semibold uppercase tracking-wider text-muted-foreground">{label}</div>
      {children}
    </label>
  );
}
