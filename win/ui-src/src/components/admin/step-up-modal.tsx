import { useEffect, useRef, useState } from "react";
import { AlertTriangle, KeyRound, Loader2, ShieldAlert, Trash2, X } from "lucide-react";
import {
  api,
  ApiError,
  type AdminDeleteUserRequest,
  type AdminResetPasswordRequest,
  type AdminUser,
} from "@/lib/api-client";
import { cn } from "@/lib/utils";

type Mode = "reset" | "delete";

interface Props {
  open: boolean;
  mode: Mode;
  user: AdminUser | null;
  onClose: () => void;
  onSuccess: (msg: string) => void;
}

/**
 * Sensitive-action modal. Enforces:
 *  - non-empty audit reason (>= 6 chars)
 *  - 6-digit TOTP step-up code
 *  - typed-email confirmation (delete only)
 *
 * The bearer token flows through api-client — never read from localStorage.
 */
export function StepUpActionModal({ open, mode, user, onClose, onSuccess }: Props) {
  const [reason, setReason] = useState("");
  const [code, setCode] = useState("");
  const [confirmEmail, setConfirmEmail] = useState("");
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const firstRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    if (!open) return;
    setReason("");
    setCode("");
    setConfirmEmail("");
    setErr(null);
    setLoading(false);
    queueMicrotask(() => firstRef.current?.focus());
  }, [open, user?.id, mode]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !loading) onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, loading, onClose]);

  if (!open || !user) return null;

  const isDelete = mode === "delete";
  const reasonOk = reason.trim().length >= 6;
  const codeOk = /^\d{6}$/.test(code.trim());
  const emailOk = !isDelete || confirmEmail.trim().toLowerCase() === user.email.toLowerCase();
  const canSubmit = reasonOk && codeOk && emailOk && !loading;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSubmit) {
      if (!reasonOk) setErr("请填写至少 6 个字符的操作原因（会写入审计）");
      else if (!codeOk) setErr("请输入 6 位管理员 TOTP 校验码");
      else if (!emailOk) setErr("邮箱确认与目标账号不一致");
      return;
    }
    setLoading(true);
    setErr(null);
    const actionId = `ACT_${isDelete ? "DEL" : "RESET"}_${Date.now()}_${Math.random().toString(36).slice(2, 8).toUpperCase()}`;
    try {
      if (isDelete) {
        const body: AdminDeleteUserRequest = {
          action_id: actionId,
          reason: reason.trim(),
          step_up_code: code.trim(),
          confirm_email: user.email,
        };
        await api.adminDeleteUser(user.id, body);
        onSuccess(`已删除 ${user.email} (${actionId})`);
      } else {
        const body: AdminResetPasswordRequest = {
          action_id: actionId,
          reason: reason.trim(),
          step_up_code: code.trim(),
          generate_temporary: true,
        };
        const res = await api.adminResetPassword(user.id, body);
        const suffix = res.temporary_password ? ` · 临时密码 ${res.temporary_password}` : "";
        onSuccess(`已重置 ${user.email} 密码 (${actionId})${suffix}`);
      }
      onClose();
    } catch (e2) {
      setErr(e2 instanceof ApiError ? e2.message : (e2 as Error)?.message || "操作失败");
    } finally {
      setLoading(false);
    }
  };

  const accent = isDelete ? "destructive" : "warning";
  const Icon = isDelete ? Trash2 : KeyRound;
  const title = isDelete ? "删除账户 · 不可撤销" : "重置密码 · 需要 TOTP 校验";

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-[60] flex items-center justify-center bg-background/80 p-4 backdrop-blur-sm"
      onClick={(e) => {
        if (e.target === e.currentTarget && !loading) onClose();
      }}
    >
      <div
        className={cn(
          "w-full max-w-lg overflow-hidden rounded-2xl bg-surface shadow-2xl",
          isDelete ? "border border-destructive/40" : "border border-warning/40",
        )}
      >
        <div
          className={cn(
            "flex items-start gap-3 border-b border-border px-5 py-4",
            isDelete ? "bg-destructive/5" : "bg-warning/5",
          )}
        >
          <div
            className={cn(
              "mt-0.5 grid h-9 w-9 shrink-0 place-items-center rounded-xl",
              isDelete
                ? "bg-destructive/15 text-destructive"
                : "bg-warning/15 text-warning",
            )}
          >
            <Icon className="h-4.5 w-4.5" />
          </div>
          <div className="flex-1">
            <h2 className="text-[15px] font-semibold text-foreground">{title}</h2>
            <p className="mt-0.5 text-[12.5px] text-muted-foreground">
              目标：<span className="font-medium text-foreground">{user.email}</span> ·{" "}
              <span className="font-mono">#{String(user.id)}</span>
            </p>
          </div>
          <button
            type="button"
            aria-label="关闭"
            onClick={onClose}
            disabled={loading}
            className="rounded-md p-1 text-muted-foreground hover:bg-muted disabled:opacity-40"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={submit} className="space-y-4 px-5 py-4">
          <div>
            <label className="mb-1.5 block text-[12px] font-medium">
              操作原因 <span className="text-destructive">*</span>
            </label>
            <textarea
              ref={firstRef}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              rows={3}
              disabled={loading}
              placeholder={
                isDelete
                  ? "例：用户提交注销申请 #TK-8842，已核实身份并完成数据导出。"
                  : "例：用户丢失设备，客服工单 #TK-1234 已验明身份。"
              }
              className={cn(
                "w-full resize-none rounded-lg border bg-surface-2 px-3 py-2 text-[13px]",
                "focus:outline-none",
                isDelete ? "border-border focus:border-destructive/60" : "border-border focus:border-warning/60",
              )}
            />
            <p className="mt-1 text-[11px] text-muted-foreground">≥ 6 字符 · 写入 admin_audit</p>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-[12px] font-medium">
                <ShieldAlert className="mr-1 inline h-3.5 w-3.5 align-[-2px]" />
                TOTP 校验码 <span className="text-destructive">*</span>
              </label>
              <input
                inputMode="numeric"
                maxLength={6}
                autoComplete="one-time-code"
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                disabled={loading}
                placeholder="123456"
                className="w-full rounded-lg border border-border bg-surface-2 px-3 py-2 font-mono text-[16px] tracking-[0.4em] focus:border-primary focus:outline-none"
              />
            </div>
            {isDelete && (
              <div>
                <label className="mb-1.5 block text-[12px] font-medium">
                  邮箱确认 <span className="text-destructive">*</span>
                </label>
                <input
                  value={confirmEmail}
                  onChange={(e) => setConfirmEmail(e.target.value)}
                  autoComplete="off"
                  spellCheck={false}
                  disabled={loading}
                  placeholder={user.email}
                  className="w-full rounded-lg border border-border bg-surface-2 px-3 py-2 font-mono text-[12.5px] focus:border-destructive/60 focus:outline-none"
                />
              </div>
            )}
          </div>

          {err && (
            <div className="flex items-start gap-2 rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-[12px] text-destructive">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span className="font-mono">{err}</span>
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              disabled={loading}
              className="rounded-lg border border-border bg-surface px-3.5 py-2 text-[12.5px] font-medium hover:border-border-strong disabled:opacity-50"
            >
              取消
            </button>
            <button
              type="submit"
              disabled={!canSubmit}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-[12.5px] font-semibold text-primary-foreground shadow-sm",
                accent === "destructive"
                  ? "bg-gradient-to-r from-destructive to-destructive/80"
                  : "bg-gradient-to-r from-warning to-warning/80",
                "hover:brightness-110 active:brightness-95",
                "disabled:cursor-not-allowed disabled:opacity-40",
              )}
            >
              {loading ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  正在执行…
                </>
              ) : (
                <>
                  <Icon className="h-3.5 w-3.5" />
                  {isDelete ? "确认删除" : "确认重置"}
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
