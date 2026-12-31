import { useState, useEffect } from "react";
import { Sparkles, Gift, CheckCircle2, Mail, Loader2 } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useI18n } from "@/lib/i18n";
import { useAppStore } from "@/lib/app-store";
import { useToast } from "@/components/toast";
import { cn } from "@/lib/utils";

const STORAGE_KEY = "shuogpt_beta_reservation_email";

interface EarlyReservationDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSuccess?: () => void;
}

export function EarlyReservationDialog({
  open,
  onOpenChange,
  onSuccess,
}: EarlyReservationDialogProps) {
  const { t } = useI18n();
  const { user } = useAppStore();
  const toast = useToast();
  const [email, setEmail] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [isReserved, setIsReserved] = useState(false);

  useEffect(() => {
    if (typeof window !== "undefined") {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        setIsReserved(true);
        setEmail(saved);
      } else if (user?.email) {
        setEmail(user.email);
      }
    }
  }, [open, user]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const targetEmail = email.trim();
    if (!targetEmail || !targetEmail.includes("@")) {
      toast.error(
        t("plans.reserve_email_invalid", "请输入有效的通知接收邮箱"),
      );
      return;
    }

    setSubmitting(true);
    setTimeout(() => {
      setSubmitting(false);
      try {
        localStorage.setItem(STORAGE_KEY, targetEmail);
      } catch {
        // LocalStorage fallback
      }
      setIsReserved(true);
      toast.success(
        t("plans.reserve_success_title", "已成功登记！"),
        t(
          "plans.reserve_success_desc",
          "公测上线将第一时间通过邮件发送专属礼包码 (含 10,000 字符奖励)。",
        ),
      );
      onSuccess?.();
      onOpenChange(false);
    }, 600);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[460px] border-primary/30 bg-background/95 backdrop-blur-md">
        <DialogHeader>
          <div className="mx-auto mb-2 flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-primary/20 to-secondary/30 text-primary shadow-soft">
            <Gift className="h-6 w-6 text-primary animate-pulse" />
          </div>
          <DialogTitle className="text-center text-[17px] font-bold tracking-tight text-foreground">
            {t("plans.reserve_dialog_title", "内测预约 · 公测首发福利")}
          </DialogTitle>
          <DialogDescription className="text-center text-[13px] leading-relaxed text-muted-foreground pt-1.5">
            {t(
              "plans.reserve_dialog_desc",
              "登记您的邮箱即可锁定公测首发特惠资格。系统将在公测正式上线时，第一时间向您的邮箱发放 10,000 字符专属免费礼包码及首月折扣券。",
            )}
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4 pt-2">
          <div className="space-y-1.5">
            <label
              htmlFor="reserve-email"
              className="text-[12.5px] font-semibold text-foreground flex items-center justify-between"
            >
              <span>{t("plans.reserve_email_label", "通知接收邮箱")}</span>
              <span className="text-[11px] font-normal text-primary">
                {t("plans.reserve_email_bonus", "🎁 附赠 10,000 字符体验礼包")}
              </span>
            </label>
            <div className="relative">
              <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <input
                id="reserve-email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder={t(
                  "plans.reserve_email_placeholder",
                  "name@example.com",
                )}
                className="w-full rounded-lg border border-border bg-surface pl-9 pr-3 py-2 text-[13.5px] outline-none transition-colors focus:border-primary focus:ring-1 focus:ring-primary"
              />
            </div>
          </div>

          <div className="rounded-lg border border-primary/20 bg-primary/5 p-3 text-[12px] text-muted-foreground space-y-1">
            <div className="flex items-center gap-1.5 font-semibold text-primary">
              <Sparkles className="h-3.5 w-3.5" />
              <span>{t("plans.reserve_perks_title", "公测首发特权权益：")}</span>
            </div>
            <p>{t("plans.reserve_perk1", "1. 赠送 10,000 字符永久有效翻译额度")}</p>
            <p>{t("plans.reserve_perk2", "2. 会员首月 5 折公测专享抵扣码")}</p>
            <p>{t("plans.reserve_perk3", "3. 新功能优先体验与专属客服支持")}</p>
          </div>

          <DialogFooter className="pt-2 sm:justify-end gap-2">
            <button
              type="button"
              onClick={() => onOpenChange(false)}
              className="rounded-lg border border-border bg-surface px-4 py-2 text-[13px] font-medium text-foreground hover:bg-surface-2 transition-colors"
            >
              {t("common.cancel", "取消")}
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-primary px-5 py-2 text-[13px] font-bold text-primary-foreground shadow-soft hover:brightness-110 transition-all disabled:opacity-50"
            >
              {submitting ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  <span>{t("plans.reserve_submitting", "登记中…")}</span>
                </>
              ) : (
                <>
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  <span>
                    {isReserved
                      ? t("plans.reserve_reserved_badge", "更新预约邮箱")
                      : t("plans.reserve_submit", "立即预约")}
                  </span>
                </>
              )}
            </button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function useBetaReservation() {
  const [isReserved, setIsReserved] = useState(false);
  const [dialogOpen, setDialogOpen] = useState(false);

  useEffect(() => {
    if (typeof window !== "undefined") {
      const saved = localStorage.getItem(STORAGE_KEY);
      setIsReserved(Boolean(saved));
    }
  }, []);

  const openReservation = () => {
    setDialogOpen(true);
  };

  const handleSuccess = () => {
    setIsReserved(true);
  };

  return {
    isReserved,
    dialogOpen,
    setDialogOpen,
    openReservation,
    handleSuccess,
  };
}
