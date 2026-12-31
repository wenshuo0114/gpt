import { useEffect, useRef, useState } from "react";
import { Copy, Loader2, CheckCircle2, AlertTriangle, Circle } from "lucide-react";
import { useAppStore } from "@/lib/app-store";
import { useToast } from "@/components/toast";
import { useI18n } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { OWN_BROWSER_API_BASE } from "@/lib/api-routing";

type Status = "idle" | "checking" | "online" | "offline";

const HEARTBEAT_MS = 60_000;
const TIMEOUT_MS = 6_000;

/**
 * Footer strip: shows production API origin and probes health via the
 * same-origin proxy (`/api/shuogpt/health`) so browser CORS does not
 * falsely report "端点无法访问" while the app works fine.
 */
export function ApiStatusFooter() {
  const { apiEndpoint } = useAppStore();
  const toast = useToast();
  const { t } = useI18n();
  const [clientReady, setClientReady] = useState(false);
  // Display label stays the public origin; probe uses same path as api-client.
  const displayOrigin = apiEndpoint.replace(/\/+$/, "");
  const publicHealthUrl = `${displayOrigin}/health`;
  const probeUrl = clientReady ? `${OWN_BROWSER_API_BASE}/health` : publicHealthUrl;

  const [status, setStatus] = useState<Status>("idle");
  const [latencyMs, setLatencyMs] = useState<number | null>(null);
  const [httpStatus, setHttpStatus] = useState<number | null>(null);
  const [announce, setAnnounce] = useState("");
  const mounted = useRef(true);

  useEffect(() => {
    setClientReady(true);
  }, []);

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  useEffect(() => {
    let cancelled = false;

    const probe = async () => {
      if (cancelled) return;
      setStatus("checking");
      setAnnounce(`正在预检 ${probeUrl}`);
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
      const started =
        typeof performance !== "undefined" ? performance.now() : Date.now();
      try {
        const res = await fetch(probeUrl, {
          method: "GET",
          signal: ctrl.signal,
          // same-origin proxy — no CORS preflight needed
        });
        clearTimeout(timer);
        if (cancelled || !mounted.current) return;
        setHttpStatus(res.status);
        setLatencyMs(
          Math.round(
            (typeof performance !== "undefined" ? performance.now() : Date.now()) -
              started,
          ),
        );
        if (res.ok) {
          setStatus("online");
          setAnnounce("节点在线");
        } else {
          setStatus("offline");
          setAnnounce(`连接中断 · HTTP ${res.status}`);
        }
      } catch {
        clearTimeout(timer);
        if (cancelled || !mounted.current) return;
        setHttpStatus(null);
        setStatus("offline");
        setAnnounce("连接中断");
      }
    };

    void probe();
    const iv = setInterval(probe, HEARTBEAT_MS);
    return () => {
      cancelled = true;
      clearInterval(iv);
    };
  }, [probeUrl]);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(displayOrigin);
      toast.log("已复制 API 地址", displayOrigin, { category: "api.footer" });
    } catch {
      toast.log("复制失败", displayOrigin, { category: "api.footer", level: "warn" });
    }
  };

  const dot =
    status === "online"
      ? "bg-success"
      : status === "offline"
      ? "bg-destructive"
      : status === "checking"
      ? "bg-warning"
      : "bg-muted-foreground/60";

  const label =
    status === "online"
      ? "节点在线"
      : status === "offline"
      ? "连接中断"
      : status === "checking"
      ? "正在预检"
      : "待检测";

  return (
    <footer
      role="contentinfo"
      className="sticky bottom-0 z-30 border-t border-border bg-background/80 backdrop-blur supports-[backdrop-filter]:bg-background/60"
    >
      <div className="mx-auto flex max-w-full flex-wrap items-center gap-x-4 gap-y-1.5 px-4 py-2 text-[12px] text-muted-foreground sm:flex-nowrap">
        <div className="flex min-w-0 items-center gap-2">
          <span
            aria-hidden
            className={cn("inline-block h-2 w-2 shrink-0 rounded-full", dot, status === "checking" && "animate-pulse")}
          />
          {status === "checking" ? (
            <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-warning" aria-hidden />
          ) : status === "online" ? (
            <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-success" aria-hidden />
          ) : status === "offline" ? (
            <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-destructive" aria-hidden />
          ) : (
            <Circle className="h-3.5 w-3.5 shrink-0" aria-hidden />
          )}
          <span className="whitespace-nowrap font-semibold text-foreground">{label}</span>
        </div>

        <div className="flex min-w-0 flex-1 items-center gap-1.5">
          <span className="whitespace-nowrap text-muted-foreground">{t("shell.footer_endpoint")}:</span>
          <code
            className="min-w-0 select-text truncate rounded bg-surface px-1.5 py-0.5 font-mono text-[11.5px] text-foreground"
            title={displayOrigin}
          >
            {displayOrigin}
          </code>
        </div>

        <div className="flex min-w-0 items-center gap-1.5">
          <span className="whitespace-nowrap text-muted-foreground">{t("shell.footer_health")}:</span>
          <code
            className="min-w-0 select-text truncate rounded bg-surface px-1.5 py-0.5 font-mono text-[11.5px] text-foreground"
            title={probeUrl}
          >
            {probeUrl}
          </code>
          <button
            type="button"
            onClick={copy}
            className="rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-primary"
            aria-label={t("shell.copy_api")}
          >
            <Copy className="h-3 w-3" />
          </button>
        </div>

        {(latencyMs !== null || httpStatus !== null) && (
          <div className="whitespace-nowrap text-muted-foreground">
            {httpStatus !== null && <span>HTTP {httpStatus}</span>}
            {httpStatus !== null && latencyMs !== null && <span> · </span>}
            {latencyMs !== null && <span>{latencyMs}ms</span>}
          </div>
        )}

        <div aria-live="polite" role="status" className="sr-only">
          {announce}
        </div>
      </div>
    </footer>
  );
}
