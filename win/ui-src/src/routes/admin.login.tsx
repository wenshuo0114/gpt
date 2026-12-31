/**
 * Dedicated admin console login — lives under /admin/login
 * and is the entry point on studio.shuogpt.com.
 */
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { AlertCircle, KeyRound, Loader2, LogIn, ShieldCheck } from "lucide-react";
import { useAppStore } from "@/lib/app-store";
import { ApiError } from "@/lib/api-client";
import { isAdminConsoleHost, workbenchUrl } from "@/lib/admin-host";
import { PUBLIC_HTTPS } from "@/lib/site-config";
import {
  getEnvironmentFingerprint,
  markEnvironmentTrusted,
  markLocalTotpSetup,
} from "@/lib/device-trust";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/admin/login")({
  component: AdminLoginPage,
  head: () => ({
    meta: [
      { title: "管理控制台登录 · SHUOGPT" },
      { name: "robots", content: "noindex,nofollow" },
    ],
  }),
});

function isTotpRequired(e: unknown): boolean {
  if (!(e instanceof ApiError)) return false;
  const msg = (e.message || "").toLowerCase();
  return (
    e.message.includes("双重验证") ||
    e.message.includes("验证码") ||
    msg.includes("totp") ||
    msg.includes("2fa") ||
    msg.includes("otp")
  );
}

function AdminLoginPage() {
  const { user, loginWith, signOut } = useAppStore();
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [totpCode, setTotpCode] = useState("");
  const [totpRequired, setTotpRequired] = useState(true); // always show for admin console
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    if (user?.isAdmin) {
      navigate({ to: "/admin", replace: true });
    }
  }, [user, navigate]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setErr(null);
    if (!email.trim() || !password) {
      setErr("请填写邮箱和密码");
      return;
    }
    if (totpRequired && totpCode && !/^\d{6}$/.test(totpCode)) {
      setErr("双重验证码须为 6 位数字");
      return;
    }
    setBusy(true);
    try {
      await loginWith(
        email.trim(),
        password,
        totpCode.trim() ? totpCode.trim() : undefined,
      );
      // Re-read from store via loginWith side effects — check isAdmin after refresh
      const { getCurrentUser } = await import("@/lib/mock-api");
      const u = getCurrentUser();
      if (!u?.isAdmin) {
        setErr(
          `登录成功，但 ${u?.email || email} 不是管理员（is_admin≠true）。请在 VPS 数据库确认该邮箱。`,
        );
        await signOut();
        return;
      }
      if (totpCode.trim().length === 6) {
        markLocalTotpSetup(u.id);
        const fp = await getEnvironmentFingerprint();
        markEnvironmentTrusted(u.id, u.email, fp);
      }
      setTotpCode("");
      navigate({ to: "/admin", replace: true });
    } catch (e) {
      if (!totpRequired && isTotpRequired(e)) {
        setTotpRequired(true);
        setErr("请输入身份验证器中的 6 位动态码后再次登录。");
      } else {
        if (totpCode) setTotpCode("");
        setErr(e instanceof ApiError ? e.message : (e as Error).message || "登录失败");
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex min-h-screen flex-col bg-background text-foreground">
      <header className="border-b border-border px-6 py-4">
        <div className="mx-auto flex max-w-lg items-center justify-between">
          <div>
            <div className="text-[11px] font-mono uppercase tracking-widest text-primary">
              SHUOGPT · Operations
            </div>
            <div className="mt-0.5 text-[15px] font-bold">
              管理控制台登录
              {isAdminConsoleHost() ? " · studio" : ""}
            </div>
          </div>
          <a
            href={workbenchUrl("/")}
            className="text-[12.5px] font-semibold text-muted-foreground hover:text-primary"
          >
            返回首页
          </a>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center px-4 py-10">
        <form onSubmit={submit} className="panel space-y-4 p-6">
          <div className="flex items-center gap-2 text-[13px] text-muted-foreground">
            <ShieldCheck className="h-4 w-4 text-primary" />
            仅 <code className="font-mono text-foreground">is_admin=1</code> 的账号可进入
          </div>

          <label className="block text-sm">
            <span className="text-eyebrow">管理员邮箱</span>
            <input
              type="email"
              autoComplete="username"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="mt-1 w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm outline-none focus:border-primary"
              placeholder="you@example.com"
            />
          </label>

          <label className="block text-sm">
            <span className="text-eyebrow">密码</span>
            <input
              type="password"
              autoComplete="current-password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="mt-1 w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm outline-none focus:border-primary"
            />
          </label>

          {totpRequired && (
            <div className="rounded-xl border-2 border-primary/40 bg-primary/5 p-3">
              <label className="block text-sm">
                <span className="text-eyebrow inline-flex items-center gap-1.5">
                  <KeyRound className="h-3.5 w-3.5 text-primary" />
                  双重验证码 (TOTP)
                  <span className="text-[10px] font-medium text-muted-foreground">已绑定则必填</span>
                </span>
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  value={totpCode}
                  onChange={(e) => setTotpCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                  className="mt-1.5 w-full rounded-lg border-2 border-primary/60 bg-surface px-3 py-3 text-center font-mono text-[22px] tracking-[0.4em] outline-none focus:border-primary"
                  placeholder="000000"
                  autoComplete="one-time-code"
                  data-testid="admin-login-totp"
                />
                <span className="mt-1.5 block text-[11.5px] text-muted-foreground">
                  打开验证器输入 6 位动态码。登录页只填验证码；二维码仅在首次绑定 / 注册后出现。
                </span>
              </label>
            </div>
          )}

          {err && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-[12.5px] text-destructive"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{err}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={busy}
            className={cn(
              "inline-flex w-full items-center justify-center gap-2 rounded-lg bg-primary px-4 py-2.5 text-[13.5px] font-bold text-primary-foreground",
              busy && "opacity-60",
            )}
          >
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <LogIn className="h-4 w-4" />}
            登录管理控制台
          </button>
        </form>

        <p className="mt-4 text-center text-[11.5px] text-muted-foreground">
          生产入口建议：
          <code className="mx-1 font-mono text-foreground">{PUBLIC_HTTPS.studio}</code>
          （与产品主站 {PUBLIC_HTTPS.workbench.replace(/^https:\/\//, "")} 分离）
        </p>
      </main>
    </div>
  );
}
