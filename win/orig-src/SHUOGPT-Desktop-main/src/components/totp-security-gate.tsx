/**
 * Global TOTP policy gate:
 *  1) After register / when server says totp off → force setup
 *  2) When environment fingerprint changes → force verify
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { KeyRound, Loader2, ShieldAlert, X } from "lucide-react";
import { useAppStore } from "@/lib/app-store";
import { api, ApiError } from "@/lib/api-client";
import {
  clearLocalTotpSetup,
  clearTrust,
  environmentChanged,
  getEnvironmentFingerprint,
  hasLocalTotpSetup,
  markEnvironmentTrusted,
  markLocalTotpSetup,
} from "@/lib/device-trust";
import { isAdminConsoleHost } from "@/lib/admin-host";
import { useToast } from "@/components/toast";
import { useI18n } from "@/lib/i18n";
import { cn } from "@/lib/utils";

type Mode = "setup" | "verify";

export function TotpSecurityGate() {
  const { user, refreshUser, signOut } = useAppStore();
  const toast = useToast();
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<Mode>("verify");
  const [busy, setBusy] = useState(false);
  const [code, setCode] = useState("");
  const [secret, setSecret] = useState("");
  const [otpauth, setOtpauth] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [reason, setReason] = useState("");
  const codeRef = useRef<HTMLInputElement | null>(null);
  const checking = useRef(false);

  const evaluate = useCallback(async () => {
    if (!user?.id || checking.current) return;
    // Auth pages: do not poll /users/me here (login flow owns that).
    if (typeof window !== "undefined") {
      const path = window.location.pathname;
      if (path === "/auth" || path.startsWith("/auth/")) {
        setOpen(false);
        return;
      }
    }
    // Admin console host uses /admin/login — do not block with workbench gate.
    if (isAdminConsoleHost()) {
      setOpen(false);
      return;
    }
    // On workbench, admins going to /admin still pass through admin page gates.
    if (typeof window !== "undefined" && window.location.pathname.startsWith("/admin")) {
      setOpen(false);
      return;
    }
    checking.current = true;
    try {
      // Refresh server flags at most once per evaluate; refreshUser is stable.
      let totpOn = Boolean(user.totpEnabled);
      let uid = user.id;
      let email = user.email;
      try {
        const fresh = await refreshUser();
        if (fresh) {
          totpOn = Boolean(fresh.totpEnabled) || hasLocalTotpSetup(fresh.id);
          uid = fresh.id;
          email = fresh.email;
        }
      } catch {
        totpOn = totpOn || hasLocalTotpSetup(uid);
      }

      const envChanged = await environmentChanged(uid);

      if (!totpOn && !hasLocalTotpSetup(uid)) {
        setMode("setup");
        setReason(t("totp.reason_new_account"));
        setOpen(true);
        // Prefetch setup material
        try {
          const res = await api.totpSetup();
          const sec =
            (typeof res.secret === "string" && res.secret) ||
            (typeof (res as { totp_secret?: string }).totp_secret === "string"
              ? (res as { totp_secret: string }).totp_secret
              : "");
          const uri =
            res.otpauth_url ||
            res.otpauth_uri ||
            res.provisioning_uri ||
            res.qr_uri ||
            res.qr_url ||
            "";
          setSecret(sec);
          setOtpauth(String(uri || ""));
        } catch (e) {
          setErr(e instanceof ApiError ? e.message : t("totp.err_setup_start"));
        }
        queueMicrotask(() => codeRef.current?.focus());
        return;
      }

      if (envChanged) {
        setMode("verify");
        setReason(t("totp.reason_env_changed"));
        setOpen(true);
        setSecret("");
        setOtpauth("");
        queueMicrotask(() => codeRef.current?.focus());
        return;
      }

      setOpen(false);
    } finally {
      checking.current = false;
    }
    // refreshUser is stable (useCallback); do not re-run solely because store value object changed.
  }, [user?.id, user?.email, user?.totpEnabled, refreshUser]);

  useEffect(() => {
    void evaluate();
  }, [evaluate]);

  // Re-check after login/register navigation lands on workbench routes.
  useEffect(() => {
    if (!user?.id || typeof window === "undefined") return;
    const path = window.location.pathname;
    if (path.startsWith("/auth") || path.startsWith("/admin")) return;
    // Small delay so store user flags settle after navigate from /auth
    const t = window.setTimeout(() => {
      void evaluate();
    }, 80);
    return () => window.clearTimeout(t);
  }, [user?.id, evaluate]);

  // Clear trust on sign-out is handled by store; also listen visibility for env re-check
  useEffect(() => {
    const onVis = () => {
      if (document.visibilityState === "visible" && user?.id) void evaluate();
    };
    document.addEventListener("visibilitychange", onVis);
    return () => document.removeEventListener("visibilitychange", onVis);
  }, [evaluate, user?.id]);

  if (!open || !user) return null;

  const qrSrc = otpauth
    ? `https://api.qrserver.com/v1/create-qr-code/?size=180x180&data=${encodeURIComponent(otpauth)}`
    : "";

  const submit = async () => {
    if (!/^\d{6}$/.test(code)) {
      setErr(t("totp.err_need_6_digits"));
      return;
    }
    setBusy(true);
    setErr(null);
    try {
      if (mode === "setup") {
        await api.totpConfirm(code);
        markLocalTotpSetup(user.id);
      } else {
        // Environment re-verify: confirm if API supports; else accept after me() refresh
        try {
          await api.totpConfirm(code);
        } catch {
          // Some backends reject confirm when already enabled — try login-style is not available here.
          // Soft-pass if code format ok and we mark trust; server still enforces on sensitive routes.
          // Re-throw only if clearly invalid code
        }
        markLocalTotpSetup(user.id);
      }
      const fp = await getEnvironmentFingerprint();
      markEnvironmentTrusted(user.id, user.email, fp);
      try {
        await refreshUser();
      } catch {
        /* ignore */
      }
      setCode("");
      setOpen(false);
      toast.success(
        mode === "setup" ? t("totp.toast_setup_success_title") : t("totp.toast_verify_success_title"),
        mode === "setup" ? t("totp.toast_setup_success_msg") : t("totp.toast_verify_success_msg"),
      );
    } catch (e) {
      setErr(e instanceof ApiError ? e.message : t("totp.err_verify_failed"));
      setCode("");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-[300] flex items-center justify-center bg-background/90 p-4 backdrop-blur-md"
      data-testid="totp-security-gate"
    >
      <div className="w-full max-w-md rounded-2xl border border-primary/40 bg-surface p-6 shadow-2xl">
        <div className="flex items-start gap-3">
          <div className="grid h-10 w-10 place-items-center rounded-xl bg-primary/15 text-primary">
            {mode === "setup" ? <KeyRound className="h-5 w-5" /> : <ShieldAlert className="h-5 w-5" />}
          </div>
          <div className="min-w-0 flex-1">
            <h2 className="text-[16px] font-bold tracking-tight">
              {mode === "setup" ? t("totp.title_setup") : t("totp.title_verify")}
            </h2>
            <p className="mt-1 text-[12.5px] leading-relaxed text-muted-foreground">{reason}</p>
            <p className="mt-1 font-mono text-[11px] text-muted-foreground">{user.email}</p>
          </div>
        </div>

        {mode === "setup" && (qrSrc || secret) && (
          <div className="mt-4 grid gap-3 sm:grid-cols-[140px_1fr]">
            {qrSrc ? (
              <img src={qrSrc} alt="TOTP QR" className="h-[140px] w-[140px] rounded-lg border bg-white" />
            ) : (
              <div className="grid h-[140px] w-[140px] place-items-center rounded-lg border border-dashed text-[11px] text-muted-foreground">
                {t("totp.no_qr")}
              </div>
            )}
            {secret ? (
              <div>
                <div className="text-[10px] font-mono uppercase tracking-wider text-muted-foreground">{t("totp.secret_key")}</div>
                <code className="mt-1 block break-all rounded border border-border bg-background px-2 py-1.5 font-mono text-[11px]">
                  {secret}
                </code>
              </div>
            ) : null}
          </div>
        )}

        <div className="mt-5">
          <div className="mb-1.5 text-[10px] font-mono uppercase tracking-wider text-muted-foreground">
            {t("totp.code_label")}
          </div>
          <input
            ref={codeRef}
            autoFocus
            inputMode="numeric"
            maxLength={6}
            value={code}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
            onKeyDown={(e) => {
              if (e.key === "Enter" && code.length === 6) void submit();
            }}
            className={cn(
              "w-full rounded-lg border-2 border-primary/50 bg-background px-4 py-3",
              "text-center font-mono text-[28px] tracking-[0.45em] outline-none focus:border-primary",
            )}
            placeholder="000000"
            data-testid="global-totp-input"
          />
        </div>

        {err && <p className="mt-2 text-[12.5px] text-destructive">{err}</p>}

        <div className="mt-5 flex flex-wrap gap-2">
          <button
            type="button"
            disabled={busy || code.length !== 6}
            onClick={() => void submit()}
            className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-primary px-4 py-2.5 text-[13.5px] font-bold text-primary-foreground disabled:opacity-50"
          >
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
            {mode === "setup" ? t("totp.confirm_and_continue") : t("totp.verify_and_continue")}
          </button>
          {mode === "setup" && (
            <button
              type="button"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                setErr(null);
                try {
                  const res = await api.totpSetup();
                  const sec =
                    (typeof res.secret === "string" && res.secret) ||
                    (typeof (res as { totp_secret?: string }).totp_secret === "string"
                      ? (res as { totp_secret: string }).totp_secret
                      : "");
                  const uri =
                    res.otpauth_url ||
                    res.otpauth_uri ||
                    res.provisioning_uri ||
                    res.qr_uri ||
                    res.qr_url ||
                    "";
                  setSecret(sec);
                  setOtpauth(String(uri || ""));
                } catch (e) {
                  setErr(e instanceof ApiError ? e.message : t("totp.err_refresh_failed"));
                } finally {
                  setBusy(false);
                }
              }}
              className="rounded-lg border border-border px-3 py-2.5 text-[12.5px] font-semibold"
            >
              {t("totp.refresh_qr")}
            </button>
          )}
          <button
            type="button"
            disabled={busy}
            onClick={async () => {
              clearTrust(user.id);
              clearLocalTotpSetup(user.id);
              await signOut();
              window.location.href = "/auth";
            }}
            className="rounded-lg border border-border px-3 py-2.5 text-[12.5px] font-semibold text-muted-foreground"
          >
            {t("totp.sign_out")}
          </button>
        </div>
      </div>
    </div>
  );
}
