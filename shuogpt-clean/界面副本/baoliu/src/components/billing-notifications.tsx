import { Bell, Mail, MonitorSmartphone, CalendarClock, ReceiptText, AlertTriangle } from "lucide-react";
import { useAppStore } from "@/lib/app-store";
import { useI18n } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { toast } from "sonner";

interface Props {
  className?: string;
  nextBillingLabel?: string;
  compact?: boolean;
}

const DAY_PRESETS = [0, 1, 3, 7, 14];

export function BillingNotifications({ className, nextBillingLabel, compact }: Props) {
  const { t } = useI18n();
  const { billingNotify, setBillingNotify, user } = useAppStore();

  const reminderPreviewLabel = (() => {
    if (!nextBillingLabel) return null;
    if (billingNotify.reminderDays === 0) return t("billn.preview_day", "扣费当天提醒");
    return t("billn.preview_ahead", "扣费前 {n} 天提醒").replace("{n}", String(billingNotify.reminderDays));
  })();

  const registeredEmail = user?.email?.trim() || null;

  const handleToggle = (patch: Parameters<typeof setBillingNotify>[0], label: string, on: boolean) => {
    setBillingNotify(patch);
    toast(`${label} · ${on ? t("billn.on", "已开启") : t("billn.off_toast", "已关闭")}`);
  };

  return (
    <section
      className={cn(
        "rounded-2xl border border-border bg-surface/70 p-5",
        compact ? "" : "shadow-[0_1px_0_rgba(255,255,255,0.02)_inset]",
        className,
      )}
    >
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="grid h-9 w-9 place-items-center rounded-lg bg-primary/15 text-primary">
            <Bell className="h-4 w-4" />
          </div>
          <div>
            <div className="text-eyebrow">Billing notifications</div>
            <h3 className="mt-1 text-[15px] font-semibold text-foreground">{t("billn.title", "扣费提醒与账单通知")}</h3>
            <p className="mt-1 text-[12.5px] text-muted-foreground">
              {t("billn.desc", "提醒站内，账单邮件默认注册地址。扣费提醒走站内通知；账单（发票 / 回执）必须发到注册邮箱。")}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <div className="flex items-center gap-1.5 rounded-full border border-warning/40 bg-warning/10 px-2.5 py-1 text-[11px] text-warning">
            <AlertTriangle className="h-3 w-3" /> {t("billn.mail_off", "账单邮件未接通")}
          </div>
          {!billingNotify.inApp && (
            <div className="flex items-center gap-1.5 rounded-full border border-warning/40 bg-warning/10 px-2.5 py-1 text-[11px] text-warning">
              <AlertTriangle className="h-3 w-3" /> {t("billn.remind_off", "扣费提醒已关闭")}
            </div>
          )}
        </div>
      </header>

      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <ChannelToggle
          icon={MonitorSmartphone}
          title={t("billn.inapp", "站内通知")}
          desc={t("billn.inapp_desc", "扣费提醒：站内横幅与铃铛，不走邮箱")}
          checked={billingNotify.inApp}
          onChange={(v) => handleToggle({ inApp: v }, t("billn.inapp", "站内通知"), v)}
        />
        <ChannelRow
          icon={Mail}
          title={t("billn.mail", "账单邮件")}
          desc={
            registeredEmail
              ? t("billn.mail_to", "默认发送至 {email}。当前未接通，不会真发信。").replace("{email}", registeredEmail)
              : t("billn.mail_reg", "默认发送至注册邮箱。当前未接通，不会真发信。")
          }
          badge={t("billn.off", "未接通")}
        />
      </div>

      <div className="mt-5 rounded-xl border border-border bg-surface p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <CalendarClock className="h-4 w-4 text-primary" />
            <div className="text-[13px] font-semibold text-foreground">{t("billn.ahead_title", "默认扣费提前提醒")}</div>
          </div>
          <div className="text-[12px] text-muted-foreground">
            {t("billn.ahead_default", "默认 {n} 天").replace("{n}", "3")}
            {reminderPreviewLabel && nextBillingLabel
              ? t("billn.next", " · 下次 {date}").replace("{date}", nextBillingLabel)
              : ""}
          </div>
        </div>

        <div className="mt-3 flex flex-wrap gap-2">
          {DAY_PRESETS.map((d) => {
            const active = billingNotify.reminderDays === d;
            return (
              <button
                key={d}
                type="button"
                onClick={() => handleToggle({ reminderDays: d }, t("billn.when_toast", "扣费提醒时间"), true)}
                className={cn(
                  "rounded-lg border px-3 py-1.5 text-[12.5px] font-medium transition",
                  active
                    ? "border-primary/60 bg-primary/15 text-primary"
                    : "border-border bg-surface text-muted-foreground hover:text-foreground",
                )}
              >
                {d === 0 ? t("billn.same_day", "当天") : t("billn.ahead_n", "提前 {n} 天").replace("{n}", String(d))}
                {d === 3 && !active && (
                  <span className="ml-1 text-[10px] text-muted-foreground/70">{t("billn.default", "默认")}</span>
                )}
              </button>
            );
          })}

          <label className="ml-auto flex items-center gap-2 rounded-lg border border-border bg-surface px-3 py-1.5 text-[12px] text-muted-foreground">
            {t("billn.custom", "自定义")}
            <input
              type="number"
              min={0}
              max={14}
              value={billingNotify.reminderDays}
              onChange={(e) => setBillingNotify({ reminderDays: Number(e.target.value) || 0 })}
              className="w-14 rounded-md border border-border bg-transparent px-2 py-0.5 text-center text-[12.5px] text-foreground focus:border-primary focus:outline-none"
            />
            {t("billn.days", "天")}
          </label>
        </div>

        {reminderPreviewLabel && (
          <div className="mt-3 rounded-lg border border-dashed border-border/70 bg-background/40 px-3 py-2 text-[11.5px] text-muted-foreground">
            {t("billn.preview", "预览 · {when}{next}{how}")
              .replace("{when}", reminderPreviewLabel)
              .replace("{next}", nextBillingLabel ? t("billn.preview_next", "，下次扣费 {date}").replace("{date}", nextBillingLabel) : "")
              .replace("{how}", billingNotify.inApp
                ? t("billn.preview_inapp", "，将通过站内通知送达。")
                : t("billn.preview_need", "，请开启站内通知，否则不会提醒。"))}
          </div>
        )}
      </div>

      <div className="mt-4 grid gap-2 sm:grid-cols-2">
        <ChannelRow
          icon={ReceiptText}
          title={t("billn.receipt", "扣费成功回执")}
          desc={t("billn.receipt_desc", "电子发票 / 收据走注册邮箱。当前未接通，不会真发信。")}
          badge={t("billn.off", "未接通")}
          compact
        />
        <ChannelToggle
          icon={AlertTriangle}
          title={t("billn.fail", "扣费失败告警")}
          desc={t("billn.fail_desc", "信用卡失败或余额不足时，站内立即提醒")}
          checked={billingNotify.failures}
          onChange={(v) => handleToggle({ failures: v }, t("billn.fail", "扣费失败告警"), v)}
          compact
        />
      </div>
    </section>
  );
}

function ChannelToggle({
  icon: Icon,
  title,
  desc,
  checked,
  onChange,
  compact,
}: {
  icon: typeof Bell;
  title: string;
  desc: string;
  checked: boolean;
  onChange: (v: boolean) => void;
  compact?: boolean;
}) {
  const { t } = useI18n();
  return (
    <label
      className={cn(
        "flex cursor-pointer items-start gap-3 rounded-xl border border-border bg-surface transition hover:border-primary/40",
        compact ? "p-3" : "p-3.5",
      )}
    >
      <div className="mt-0.5 grid h-8 w-8 place-items-center rounded-lg bg-primary/10 text-primary">
        <Icon className="h-4 w-4" />
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <div className="text-[13px] font-semibold text-foreground">{title}</div>
          {checked && (
            <span className="rounded-full bg-primary/15 px-1.5 py-0.5 text-[10px] font-semibold text-primary">
              {t("billn.on", "已开启")}
            </span>
          )}
        </div>
        <div className="mt-0.5 text-[11.5px] leading-relaxed text-muted-foreground">{desc}</div>
      </div>
      <input
        type="checkbox"
        role="switch"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="mt-1 h-4 w-4 accent-primary"
      />
    </label>
  );
}

function ChannelRow({
  icon: Icon,
  title,
  desc,
  badge,
  compact,
}: {
  icon: typeof Bell;
  title: string;
  desc: string;
  badge: string;
  compact?: boolean;
}) {
  return (
    <div
      className={cn(
        "flex items-start gap-3 rounded-xl border border-border bg-surface",
        compact ? "p-3" : "p-3.5",
      )}
    >
      <div className="mt-0.5 grid h-8 w-8 place-items-center rounded-lg bg-primary/10 text-primary">
        <Icon className="h-4 w-4" />
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <div className="text-[13px] font-semibold text-foreground">{title}</div>
          <span className="rounded-full border border-warning/40 bg-warning/10 px-1.5 py-0.5 text-[10px] font-semibold text-warning">
            {badge}
          </span>
        </div>
        <div className="mt-0.5 text-[11.5px] leading-relaxed text-muted-foreground">{desc}</div>
      </div>
    </div>
  );
}
