import { useEffect, useState } from "react";
import { X, Loader2, CheckCircle2, PlugZap, Copy, AlertTriangle } from "lucide-react";
import { useAppStore, DEFAULT_API_ENDPOINT } from "@/lib/app-store";
import { useI18n } from "@/lib/i18n";
import { useToast } from "@/components/toast";
import { cn } from "@/lib/utils";
import { OWN_BROWSER_API_BASE } from "@/lib/api-routing";

// 口径：字符额度 + 密钥自备；业务后端锁定
export function ApiDrawer({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t } = useI18n();
  const { apiEndpoint } = useAppStore();
  const toast = useToast();
  const [draft] = useState(apiEndpoint);
  const [checking, setChecking] = useState(false);
  const [status, setStatus] = useState<"idle" | "ok" | "fail">("idle");

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  const [lastCheckUrl, setLastCheckUrl] = useState<string | null>(null);
  const [lastError, setLastError] = useState<string | null>(null);
  const [lastHttpStatus, setLastHttpStatus] = useState<number | null>(null);
  const [lastLatencyMs, setLastLatencyMs] = useState<number | null>(null);

  const TIMEOUT_MS = 6000;
  // Probe via same-origin proxy — matches api-client; avoids browser CORS false negatives.
  const previewHealthUrl = `${OWN_BROWSER_API_BASE}/health`;
  const publicOrigin = apiEndpoint.replace(/\/+$/, "");

  const test = async () => {
    setChecking(true);
    setStatus("idle");
    setLastError(null);
    setLastHttpStatus(null);
    setLastLatencyMs(null);
    const url = previewHealthUrl;
    setLastCheckUrl(url);
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
    const started = performance.now();
    try {
      const res = await fetch(url, { method: "GET", signal: ctrl.signal });
      clearTimeout(timer);
      setLastHttpStatus(res.status);
      setLastLatencyMs(Math.round(performance.now() - started));
      if (!res.ok) throw new Error(`HTTP ${res.status} ${res.statusText || ""}`.trim());
      let version = "";
      try {
        const data = (await res.json()) as { version?: string };
        version = data?.version ?? "";
      } catch {}
      setStatus("ok");
      // Reachability result stays in the drawer panel — no right-side toast spam.
      toast.log(
        t("api.reachable"),
        version ? `v${version} · ${publicOrigin}` : `${publicOrigin}${t("api.via_local_proxy")}`,
        { category: "api.health" },
      );
    } catch (err) {
      clearTimeout(timer);
      setLastLatencyMs(Math.round(performance.now() - started));
      const msg = ctrl.signal.aborted
        ? t("api.timeout_msg").replace("{s}", String(TIMEOUT_MS / 1000))
        : err instanceof Error
          ? err.message
          : t("api.unknown_error");
      setStatus("fail");
      setLastError(msg);
      // "unreachable" results only get logged, no popup toast
      toast.log(t("api.unreachable"), `${msg} · ${url}`, {
        category: "api.health",
        level: "warn",
      });
    } finally {
      setChecking(false);
    }
  };


  return (
    <div className={cn("fixed inset-0 z-[80] overflow-hidden", open ? "" : "pointer-events-none")}>
      <button
        aria-label="Close"
        onClick={onClose}
        className={cn(
          "absolute inset-0 bg-foreground/40 backdrop-blur-sm transition-opacity",
          open ? "opacity-100" : "opacity-0",
        )}
      />
      <aside
        role="dialog"
        aria-label="API endpoint"
        className={cn(
          "absolute right-0 top-0 flex h-full w-full max-w-md flex-col border-l border-border bg-background shadow-panel transition-transform",
          open ? "visible translate-x-0" : "invisible translate-x-full",
        )}
      >
        <header className="flex items-center gap-3 border-b border-border px-5 py-4">
          <div className="grid h-9 w-9 place-items-center rounded-lg bg-primary/15 text-primary">
            <PlugZap className="h-4 w-4" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="text-[15px] font-bold">{t("api.title")}</div>
            <div className="text-[12px] text-muted-foreground">{t("api.subtitle")}</div>
          </div>
          <button
            onClick={onClose}
            className="rounded-md p-1.5 text-muted-foreground hover:bg-muted"
            aria-label="Close"
          >
            <X className="h-4 w-4" />
          </button>
        </header>

        <div className="flex-1 space-y-5 overflow-y-auto px-5 py-5">
          <div>
            <div className="mb-1.5 text-eyebrow">{t("settings.api_endpoint")}</div>
            <div
              className="w-full rounded-lg border border-border bg-surface px-3 py-2 font-mono text-[12.5px] text-foreground"
              aria-readonly="true"
            >
              {draft}
            </div>
            <p className="mt-1.5 text-[11.5px] text-muted-foreground">
              {t("api.lock_hint").replace("{url}", DEFAULT_API_ENDPOINT)}
            </p>
          </div>

          <div className="rounded-lg border border-border bg-surface p-3">
            <div className="mb-1 text-eyebrow">
              {t("api.health_check").replace("{n}", String(TIMEOUT_MS / 1000))}
            </div>
            <div className="font-mono text-[11.5px] break-all text-foreground">{previewHealthUrl}</div>
            <p className="mt-1.5 text-[11px] text-muted-foreground">
              {t("api.health_proxy")}
            </p>
          </div>

          <div className="flex gap-2">
            <button
              onClick={test}
              disabled={checking}
              className="inline-flex flex-1 items-center justify-center gap-2 rounded-lg border border-border bg-surface px-3 py-2 text-[13px] font-semibold hover:border-border-strong disabled:opacity-60"
            >
              {checking ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : status === "ok" ? (
                <CheckCircle2 className="h-4 w-4 text-success" />
              ) : null}
              {t("api.test")}
            </button>
          </div>


          {lastCheckUrl && (
            <div
              className={cn(
                "flex items-start gap-2 rounded-lg border p-3 text-[12px]",
                status === "ok"
                  ? "border-success/40 bg-success/10 text-success"
                  : status === "fail"
                    ? "border-destructive/40 bg-destructive/10 text-destructive"
                    : "border-border bg-surface text-muted-foreground",
              )}
            >
              {status === "fail" ? (
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              ) : status === "ok" ? (
                <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              ) : null}
              <div className="min-w-0 flex-1 space-y-0.5">
                <div className="font-mono text-[11.5px] break-all">{lastCheckUrl}</div>
                <div className="text-[11.5px] opacity-90">
                  {lastHttpStatus !== null && <>HTTP {lastHttpStatus} · </>}
                  {lastLatencyMs !== null && <>{lastLatencyMs}ms</>}
                  {lastError && <> · {lastError}</>}
                </div>
              </div>
            </div>
          )}

          <div className="panel-inset space-y-2 p-4 text-[12.5px] leading-relaxed">
            <div className="text-eyebrow">{t("api.contract")}</div>
            {[
              ["GET  /health", t("api.contract.health")],
              ["POST /auth/login", t("api.contract.login")],
              ["GET  /entitlements", t("api.contract.entitlements")],
              ["POST /translate", t("api.contract.translate")],
              ["GET  /apps", t("api.contract.apps")],
              ["GET  /personas", t("api.contract.personas")],
            ].map(([m, d]) => (
              <div key={m} className="flex items-center justify-between gap-3">
                <span className="font-mono text-[11.5px]">{m}</span>
                <span className="text-muted-foreground">{d}</span>
              </div>
            ))}
            <button
              onClick={() => {
                navigator.clipboard.writeText(draft);
                toast.info(t("common.copied"));
              }}
              className="mt-2 inline-flex items-center gap-1.5 text-[12px] font-semibold text-primary hover:underline"
            >
              <Copy className="h-3 w-3" />
              {t("api.copy_base")}
            </button>
          </div>

          <div className="rounded-lg border border-warning/40 bg-warning/10 p-3 text-[12px] text-warning">
            {t("api.note")}
          </div>
        </div>
      </aside>
    </div>
  );
}
