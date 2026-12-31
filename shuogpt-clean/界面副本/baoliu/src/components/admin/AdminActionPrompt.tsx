import React, { useState, useEffect, useRef } from "react";
import { ShieldAlert, X, AlertTriangle } from "lucide-react";
import { createRoot } from "react-dom/client";
import { cn } from "@/lib/utils";

export interface AdminActionParams {
  action_id: string;
  reason: string;
  admin_totp_code: string;
}

interface AdminStepUpProps {
  title: string;
  description: string;
  isDestructive?: boolean;
  onSuccess: (params: AdminActionParams) => void;
  onCancel: () => void;
}

function AdminStepUpModal({ title, description, isDestructive, onSuccess, onCancel }: AdminStepUpProps) {
  const [reason, setReason] = useState("");
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const firstRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    queueMicrotask(() => firstRef.current?.focus());
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onCancel();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onCancel]);

  const reasonOk = reason.trim().length >= 4;
  const codeOk = /^\d{6}$/.test(code.trim());
  const canSubmit = reasonOk && codeOk;

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!reasonOk) {
      setError("请填写至少 4 个字符的操作原因");
      return;
    }
    if (!codeOk) {
      setError("请输入 6 位管理员 TOTP 校验码");
      return;
    }
    const actionId = `ACT_${Date.now()}_${Math.random().toString(36).slice(2, 8).toUpperCase()}`;
    onSuccess({ action_id: actionId, reason: reason.trim(), admin_totp_code: code.trim() });
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-[60] flex items-center justify-center bg-background/80 p-4 backdrop-blur-sm"
      onClick={(e) => {
        if (e.target === e.currentTarget) onCancel();
      }}
    >
      <div
        className={cn(
          "w-full max-w-lg overflow-hidden rounded-2xl bg-surface shadow-2xl",
          isDestructive ? "border border-destructive/40" : "border border-warning/40",
        )}
      >
        <div
          className={cn(
            "flex items-start gap-3 border-b border-border px-5 py-4",
            isDestructive ? "bg-destructive/5" : "bg-warning/5",
          )}
        >
          <div
            className={cn(
              "mt-0.5 grid h-9 w-9 shrink-0 place-items-center rounded-xl",
              isDestructive ? "bg-destructive/15 text-destructive" : "bg-warning/15 text-warning",
            )}
          >
            <ShieldAlert className="h-4.5 w-4.5" />
          </div>
          <div className="flex-1">
            <h2 className="text-[15px] font-semibold text-foreground">{title}</h2>
            <p className="mt-0.5 text-[12.5px] text-muted-foreground">{description}</p>
          </div>
          <button
            type="button"
            aria-label="关闭"
            onClick={onCancel}
            className="rounded-md p-1 text-muted-foreground hover:bg-muted"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 px-5 py-4">
          <div>
            <label className="mb-1.5 block text-[12px] font-medium">
              操作原因 <span className="text-destructive">*</span>
            </label>
            <textarea
              ref={firstRef}
              value={reason}
              onChange={(e) => {
                setReason(e.target.value);
                setError(null);
              }}
              rows={3}
              placeholder="请详细填写操作原因，该记录将被写入审计日志"
              className={cn(
                "w-full resize-none rounded-lg border bg-surface-2 px-3 py-2 text-[13px] focus:outline-none",
                isDestructive ? "border-border focus:border-destructive/60" : "border-border focus:border-warning/60",
              )}
            />
          </div>
          <div>
            <label className="mb-1.5 block text-[12px] font-medium">
              管理员 TOTP 校验码 <span className="text-destructive">*</span>
            </label>
            <input
              type="text"
              inputMode="numeric"
              maxLength={6}
              autoComplete="one-time-code"
              value={code}
              onChange={(e) => {
                setCode(e.target.value.replace(/\D/g, "").slice(0, 6));
                setError(null);
              }}
              placeholder="123456"
              className="w-full rounded-lg border border-border bg-surface-2 px-3 py-3 text-center font-mono text-xl tracking-[0.4em] focus:border-primary focus:outline-none"
            />
          </div>
          {error && (
            <div className="flex items-start gap-2 rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-[12px] text-destructive">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span className="font-mono">{error}</span>
            </div>
          )}
          <div className="mt-2 flex justify-end gap-2">
            <button
              type="button"
              onClick={onCancel}
              className="px-4 py-2 text-sm font-medium text-muted-foreground hover:text-foreground"
            >
              取消
            </button>
            <button
              type="submit"
              disabled={!canSubmit}
              className={cn(
                "flex items-center justify-center gap-2 rounded-lg px-6 py-2 text-sm font-medium text-primary-foreground transition-colors hover:brightness-110 disabled:opacity-50",
                isDestructive ? "bg-destructive" : "bg-warning text-warning-foreground",
              )}
            >
              确认授权
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export function promptAdminAction(
  title: string,
  description: string,
  isDestructive = false,
): Promise<AdminActionParams> {
  return new Promise((resolve, reject) => {
    const container = document.createElement("div");
    document.body.appendChild(container);
    const root = createRoot(container);

    function cleanup() {
      root.unmount();
      if (container.parentNode) container.parentNode.removeChild(container);
    }

    function handleSuccess(params: AdminActionParams) {
      cleanup();
      resolve(params);
    }

    function handleCancel() {
      cleanup();
      reject(new Error("CANCELLED"));
    }

    root.render(
      <AdminStepUpModal
        title={title}
        description={description}
        isDestructive={isDestructive}
        onSuccess={handleSuccess}
        onCancel={handleCancel}
      />,
    );
  });
}
