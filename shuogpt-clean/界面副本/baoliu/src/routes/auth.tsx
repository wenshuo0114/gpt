import { createFileRoute, useNavigate, useSearch, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { AlertCircle, KeyRound, Loader2, LogIn, ShieldCheck, UserPlus } from "lucide-react";
import { AppShell } from "@/components/app-shell";
import { useAppStore } from "@/lib/app-store";
import { useI18n } from "@/lib/i18n";
import { ApiError } from "@/lib/api-client";
import {
  getEnvironmentFingerprint,
  markEnvironmentTrusted,
  markLocalTotpSetup,
} from "@/lib/device-trust";
import { z } from "zod";

const searchSchema = z.object({
  redirect: z.string().optional(),
  mode: z.enum(["login", "register"]).optional(),
});

export const Route = createFileRoute("/auth")({
  validateSearch: searchSchema,
  component: AuthPage,
  // `head()` runs outside React, so no hook / no t() here. Keep this meta in
  // English: EN is the dictionary fallback language and this page is
  // noindex,nofollow anyway, so there is nothing to localize for SEO.
  head: () => ({
    meta: [
      { title: "Sign in / Register · SHUOGPT" },
      { name: "robots", content: "noindex,nofollow" },
      { name: "description", content: "Sign in to or create your SHUOGPT account." },
    ],
  }),
});

/**
 * Recognize the backend's "TOTP required" signal.
 *
 * The API currently returns 401 with a Chinese `detail` such as
 * "需要正确的双重验证码", so the Chinese substrings must stay. English and
 * machine-readable variants are matched too: if the backend is ever localized
 * this check must not silently fail, because a false negative means the 6-digit
 * field never unlocks and an enrolled user can never sign in again.
 * Mirrors detectAdminGate() in admin.tsx.
 */
function isTotpRequired(e: unknown): boolean {
  if (!(e instanceof ApiError)) return false;
  const raw = e.message || "";
  const msg = raw.toLowerCase();
  // Email verification is a different gate — never mistake it for 2FA.
  if (raw.includes("验证邮箱") || raw.includes("邮箱未验证") || /email.?verif/i.test(raw)) {
    return false;
  }
  // A machine-readable error code is language-proof; prefer it when present.
  const code = String(
    (e.detail as { code?: unknown } | null | undefined)?.code ?? "",
  ).toLowerCase();
  if (/totp|2fa|mfa|otp/.test(code)) return true;
  return (
    raw.includes("双重验证码") ||
    raw.includes("双重验证") ||
    raw.includes("验证器") ||
    msg.includes("totp") ||
    msg.includes("two-factor") ||
    msg.includes("2fa") ||
    msg.includes("mfa") ||
    msg.includes("otp") ||
    // "Authenticator app code required" — deliberately NOT /authenticat/,
    // which would also swallow a plain "Authentication failed".
    /authenticator/i.test(raw) ||
    /one.?time (code|password)/i.test(raw) ||
    (e.status === 401 && (raw.includes("验证码") || /verification code/i.test(raw)))
  );
}

function AuthPage() {
  const { user, loginWith, registerWith } = useAppStore();
  const { t } = useI18n();
  const navigate = useNavigate();
  const search = useSearch({ from: "/auth" });
  const [mode, setMode] = useState<"login" | "register">(search.mode ?? "login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  // Login always shows the 6-digit field (QR is only for register/setup).
  // Code is never persisted; clear on success / mode switch / credential edit.
  const [totpCode, setTotpCode] = useState("");
  /** After API says TOTP is mandatory, block submit without 6 digits. */
  const [totpMandatory, setTotpMandatory] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  /** Must check before login/register — links to draft internal-test notice, not formal legal terms. */
  const [termsAccepted, setTermsAccepted] = useState(false);

  const target = search.redirect || "/translate";

  // Do not auto-bounce away while user still must enroll/verify 2FA —
  // TotpSecurityGate will block the app shell until done.
  useEffect(() => {
    if (!user) return;
    // Soft navigate after auth; global gate still intercepts if setup needed.
    navigate({ to: target, replace: true });
  }, [user, target, navigate]);

  function clearTotpCode() {
    setTotpCode("");
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setErr(null);
    if (!termsAccepted) {
      setErr(t("auth.err.terms_required"));
      return;
    }
    if (!email.trim() || !password) {
      setErr(t("auth.err.missing_creds"));
      return;
    }
    if (mode === "register" && password.length < 8) {
      setErr(t("auth.err.password_short"));
      return;
    }
    const code = totpCode.trim();
    if (mode === "login" && totpMandatory && !/^\d{6}$/.test(code)) {
      setErr(t("auth.err.totp_required"));
      return;
    }
    if (mode === "login" && code && !/^\d{6}$/.test(code)) {
      setErr(t("auth.err.totp_format"));
      return;
    }
    setBusy(true);
    try {
      if (mode === "login") {
        // Always attach TOTP when the user filled 6 digits (enrolled accounts).
        await loginWith(email.trim(), password, /^\d{6}$/.test(code) ? code : undefined);
        // Successful login with code → mark local trust so gate won't re-ask same env.
        try {
          const { getCurrentUser } = await import("@/lib/mock-api");
          const u = getCurrentUser();
          if (u && /^\d{6}$/.test(code)) {
            markLocalTotpSetup(u.id);
            const fp = await getEnvironmentFingerprint();
            markEnvironmentTrusted(u.id, u.email, fp);
          }
        } catch {
          /* non-fatal */
        }
      } else {
        await registerWith(email.trim(), password, name.trim() || undefined);
        // Register always requires client 2FA enroll (TotpSecurityGate shows QR).
      }
      // On success, drop the code from memory before we navigate away.
      setTotpCode("");
      setTotpMandatory(false);
      navigate({ to: target, replace: true });
    } catch (e) {
      if (mode === "login" && isTotpRequired(e)) {
        // Highlight mandatory 2FA; keep email/password; clear stale code.
        setTotpMandatory(true);
        setTotpCode("");
        setErr(t("auth.err.totp_retry"));
      } else {
        if (mode === "login") setTotpCode("");
        const msg =
          e instanceof ApiError
            ? e.message
            : (e as Error).message || t("auth.err.request_failed");
        setErr(msg);
      }
    } finally {
      setBusy(false);
    }
  }


  return (
    <AppShell
      title={mode === "login" ? t("auth.signin") : t("auth.signup")}
      requireAuth={false}
    >
      <div className="mx-auto flex max-w-md flex-col gap-6 px-4 py-12">
        <div className="panel p-6">
          <div className="mb-5 grid grid-cols-2 gap-1 rounded-xl border border-border bg-surface-2 p-1">
            <button
              type="button"
              onClick={() => {
                setMode("login");
                clearTotpCode();
                setTotpMandatory(false);
                setErr(null);
              }}
              className={
                "flex items-center justify-center gap-2 rounded-lg px-3 py-2 text-sm font-semibold transition " +
                (mode === "login"
                  ? "bg-background text-foreground shadow-soft"
                  : "text-muted-foreground hover:text-foreground")
              }
              data-testid="auth-tab-login"
            >
              <LogIn className="h-4 w-4" /> {t("auth.signin")}
            </button>
            <button
              type="button"
              onClick={() => {
                setMode("register");
                clearTotpCode();
                setTotpMandatory(false);
                setErr(null);
              }}
              className={
                "flex items-center justify-center gap-2 rounded-lg px-3 py-2 text-sm font-semibold transition " +
                (mode === "register"
                  ? "bg-background text-foreground shadow-soft"
                  : "text-muted-foreground hover:text-foreground")
              }
              data-testid="auth-tab-register"
            >
              <UserPlus className="h-4 w-4" /> {t("auth.signup")}
            </button>
          </div>

          <form onSubmit={submit} className="space-y-3" data-testid="auth-form">
            {mode === "register" && (
              <label className="block text-sm">
                <span className="text-eyebrow">{t("auth.display_name_optional")}</span>
                <input
                  className="mt-1 w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm outline-none focus:border-primary"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  autoComplete="nickname"
                />
              </label>
            )}
            <label className="block text-sm">
              <span className="text-eyebrow">{t("auth.email")}</span>
              <input
                type="email"
                required
                className="mt-1 w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm outline-none focus:border-primary"
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  // Credentials changed → drop stale TOTP code.
                  clearTotpCode();
                  setTotpMandatory(false);
                }}
                autoComplete="email"
                data-testid="auth-email"
              />
            </label>
            <label className="block text-sm">
              <span className="text-eyebrow">{t("auth.password")}</span>
              <input
                type="password"
                required
                minLength={mode === "register" ? 8 : 1}
                className="mt-1 w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm outline-none focus:border-primary"
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  clearTotpCode();
                  setTotpMandatory(false);
                }}
                autoComplete={mode === "login" ? "current-password" : "new-password"}
                data-testid="auth-password"
              />
              {mode === "register" && (
                <span className="mt-1 block text-[11.5px] text-muted-foreground">
                  {t("auth.password_hint")}
                </span>
              )}
            </label>

            {/* Login: always show 6-digit TOTP (QR only appears after register via TotpSecurityGate). */}
            {mode === "login" && (
              <div
                className="rounded-xl border-2 border-primary/40 bg-primary/5 p-3"
                data-testid="auth-totp-field"
              >
                <label className="block text-sm">
                  <span className="text-eyebrow inline-flex items-center gap-1.5">
                    <ShieldCheck className="h-3.5 w-3.5 text-primary" />
                    {t("auth.totp_label")}
                    {totpMandatory ? (
                      <span className="rounded bg-destructive/15 px-1.5 py-0.5 text-[10px] font-bold text-destructive">
                        {t("auth.totp_required_badge")}
                      </span>
                    ) : (
                      <span className="text-[10px] font-medium text-muted-foreground">
                        {t("auth.totp_if_enrolled")}
                      </span>
                    )}
                  </span>
                  <input
                    type="text"
                    inputMode="numeric"
                    pattern="\d{6}"
                    maxLength={6}
                    required={totpMandatory}
                    className="mt-1.5 w-full rounded-lg border-2 border-primary/60 bg-surface px-3 py-3 text-center font-mono text-[22px] tracking-[0.4em] outline-none focus:border-primary"
                    value={totpCode}
                    onChange={(e) => setTotpCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                    autoComplete="one-time-code"
                    name="one-time-code"
                    data-testid="auth-totp"
                    placeholder="000000"
                  />
                  <span className="mt-1.5 flex items-start gap-1.5 text-[11.5px] text-muted-foreground">
                    <KeyRound className="mt-0.5 h-3 w-3 shrink-0" />
                    {t("auth.totp_help")}
                  </span>
                </label>
              </div>
            )}

            {mode === "register" && (
              <div className="rounded-lg border border-border bg-muted/30 px-3 py-2 text-[11.5px] leading-relaxed text-muted-foreground">
                <span className="inline-flex items-center gap-1 font-semibold text-foreground">
                  <ShieldCheck className="h-3.5 w-3.5 text-primary" />
                  {t("auth.enroll_2fa_title")}
                </span>
                <br />
                {t("auth.enroll_2fa_body")}
              </div>
            )}

            {err && (
              <div
                role="alert"
                data-testid="auth-error"
                className="flex items-start gap-2 rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-[12.5px] text-destructive"
              >
                <AlertCircle className="mt-0.5 h-3.5 w-3.5" /> {err}
              </div>
            )}


            <button
              type="submit"
              disabled={busy || !termsAccepted}
              data-testid="auth-submit"
              className="auth-submit-glow inline-flex w-full items-center justify-center gap-2 rounded-lg bg-primary py-2.5 text-sm font-bold text-primary-foreground transition hover:brightness-110 disabled:opacity-50"
            >
              {busy ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" /> {t("auth.processing")}
                </>
              ) : mode === "login" ? (
                t("auth.submit_login")
              ) : (
                t("auth.submit_register")
              )}
            </button>
          </form>
        </div>

        <div className="space-y-2 text-center text-[12px] text-muted-foreground">
          <label className="mx-auto flex max-w-sm items-start gap-2 text-left">
            <input
              type="checkbox"
              checked={termsAccepted}
              onChange={(e) => setTermsAccepted(e.target.checked)}
              className="mt-0.5 h-4 w-4 shrink-0 accent-primary"
              data-testid="auth-terms-checkbox"
            />
            <span>
              {t("auth.terms_check_prefix")}
              <Link to="/terms" className="mx-1 text-primary hover:underline" target="_blank">
                {t("footer.terms")}
              </Link>
              {t("auth.terms_check_suffix")}
            </span>
          </label>
          <div className="text-[11px] text-amber-800/90 dark:text-amber-200/90">
            {t("auth.terms_draft_note")}
          </div>
          <div>{t("auth.terms_session_note")}</div>
        </div>
      </div>
    </AppShell>
  );
}
