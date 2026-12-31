import { useEffect, useRef, useState } from "react";
import { AlertTriangle, Loader2, ShieldOff, X } from "lucide-react";
import { api, ApiError, type AdminUser } from "@/lib/api-client";
import { cn } from "@/lib/utils";

interface RevokeDevicesModalProps {
  open: boolean;
  user: AdminUser | null;
  onClose: () => void;
  onSuccess: (result: { revoked: number; actionId: string }) => void;
}

/**
 * Admin one-shot "revoke all sessions" modal. POSTs to
 * /admin/users/:id/revoke-devices with an audit-grade action_id + reason.
 *
 * Uses the shared `api` client so the Bearer token flows from api-client's
 * in-memory store — never touches localStorage.
 */
export function RevokeDevicesModal({ open, user, onClose, onSuccess }: RevokeDevicesModalProps) {
  const [reason, setReason] = useState("");
  const [confirm, setConfirm] = useState("");
  const [code, setCode] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    if (open) {
      setReason("");
      setConfirm("");
      setCode("");
      setError(null);
      setLoading(false);
      queueMicrotask(() => textareaRef.current?.focus());
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !loading) onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, loading, onClose]);

  if (!open || !user) return null;

  const trimmedReason = reason.trim();
  const confirmOk = confirm.trim().toUpperCase() === "REVOKE";
  const codeOk = /^\d{6}$/.test(code.trim());
  const canSubmit = trimmedReason.length >= 6 && confirmOk && codeOk && !loading;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSubmit) {
      if (trimmedReason.length < 6) setError("请填写至少 6 个字符的强退理由，供审计留痕");
      else if (!confirmOk) setError('请在二次确认框中输入 "REVOKE" 以继续');
      else if (!codeOk) setError("请输入 6 位管理员 TOTP 校验码");
      return;
    }
    setLoading(true);
    setError(null);
    const actionId = `ACT_REVOKE_${Date.now()}_${Math.random().toString(36).slice(2, 8).toUpperCase()}`;
    try {
      const res = await api.adminRevokeDevices(user.id, {
        action_id: actionId,
        reason: trimmedReason,
        step_up_code: code.trim(),
      });
      onSuccess({ revoked: res.revoked ?? 0, actionId });
      onClose();
    } catch (err) {
      const detail =
        err instanceof ApiError ? err.message : (err as Error)?.message || "强退指令发送失败";
      setError(detail);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="revoke-modal-title"
      data-testid="revoke-devices-modal"
      className="fixed inset-0 z-[60] flex items-center justify-center bg-background/80 p-4 backdrop-blur-sm"
      onClick={(e) => {
        if (e.target === e.currentTarget && !loading) onClose();
      }}
    >
      <div className="w-full max-w-lg overflow-hidden rounded-2xl border border-destructive/30 bg-surface shadow-2xl">
        {/* Header */}
        <div className="flex items-start gap-3 border-b border-border bg-destructive/5 px-5 py-4">
          <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-destructive/15 text-destructive">
            <ShieldOff className="h-4.5 w-4.5" />
          </div>
          <div className="flex-1">
            <h2 id="revoke-modal-title" className="text-[15px] font-semibold text-foreground">
              强制下线全部设备
            </h2>
            <p className="mt-0.5 text-[12.5px] text-muted-foreground">
              即将撤销 <span className="font-medium text-foreground">{user.email}</span>{" "}
              (ID {String(user.id)}) 在 Windows / iOS / Web 上的所有活动会话。此操作会写入审计日志且不可撤回。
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
            <label htmlFor="revoke-reason" className="mb-1.5 block text-[12px] font-medium text-foreground">
              审计强退理由 <span className="text-destructive">*</span>
            </label>
            <textarea
              id="revoke-reason"
              ref={textareaRef}
              data-testid="revoke-reason"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="例如：1 分钟内跨国家（CN/US）高频并发登录，判定为凭据泄露，全端强制下线。"
              rows={4}
              disabled={loading}
              className="w-full resize-none rounded-lg border border-border bg-surface-2 px-3 py-2 text-[13px] text-foreground placeholder:text-muted-foreground/60 focus:border-destructive/60 focus:outline-none"
            />
            <p className="mt-1 text-[11px] text-muted-foreground">
              至少 6 字符。审计日志会保留操作者邮箱、目标账户、时间戳与该理由。
            </p>
          </div>

          <div>
            <label htmlFor="revoke-confirm" className="mb-1.5 block text-[12px] font-medium text-foreground">
              二次确认（输入 <span className="font-mono text-destructive">REVOKE</span>）
            </label>
            <input
              id="revoke-confirm"
              data-testid="revoke-confirm"
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
              autoComplete="off"
              spellCheck={false}
              disabled={loading}
              className="w-full rounded-lg border border-border bg-surface-2 px-3 py-2 text-[13px] font-mono uppercase tracking-[0.3em] text-foreground focus:border-destructive/60 focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="revoke-totp" className="mb-1.5 block text-[12px] font-medium text-foreground">
              管理员 TOTP 校验码（6 位）
            </label>
            <input
              id="revoke-totp"
              inputMode="numeric"
              maxLength={6}
              autoComplete="one-time-code"
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
              disabled={loading}
              placeholder="123456"
              className="w-full rounded-lg border border-border bg-surface-2 px-3 py-2 font-mono text-[15px] tracking-[0.4em] text-foreground focus:border-destructive/60 focus:outline-none"
            />
          </div>



          {error && (
            <div
              data-testid="revoke-error"
              className="flex items-start gap-2 rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-[12px] text-destructive"
            >
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span className="font-mono">{error}</span>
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
              data-testid="revoke-submit"
              disabled={!canSubmit}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-[12.5px] font-semibold text-primary-foreground shadow-sm",
                "bg-gradient-to-r from-destructive to-destructive/80",
                "hover:brightness-110 active:brightness-95",
                "disabled:cursor-not-allowed disabled:opacity-40",
              )}
            >
              {loading ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  正在销毁链路…
                </>
              ) : (
                <>
                  <ShieldOff className="h-3.5 w-3.5" />
                  执行一键强退
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
