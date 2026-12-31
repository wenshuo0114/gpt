import { useCallback, useEffect, useRef, useState } from "react";
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Database,
  Gauge,
  Loader2,
  RefreshCw,
  ShieldAlert,
  Signal,
} from "lucide-react";
import { useAppStore } from "@/lib/app-store";
import { useI18n } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { api, ApiError } from "@/lib/api-client";
import { OWN_BROWSER_API_BASE } from "@/lib/api-routing";

const TIMEOUT_MS = 8_000;

export interface DiagnosticsPayload {
  api: { online: boolean; latencyMs?: number };
  database: { status: "ok" | "degraded" | "offline"; sizeMb?: number };
  activeChannels: number;
  avgTranslationLatencyMs: number;
  rateLimitBlocksToday: number;
}

type State =
  | { kind: "idle" }
  | { kind: "loading" }
  | { kind: "ok"; data: DiagnosticsPayload; at: number }
  | { kind: "error"; message: string; httpStatus?: number };

/**
 * Health dashboard. Calls the canonical `GET /health` endpoint via the
 * production API client and renders resolved URL + reachability. Legacy
 * `/api/diagnostics` mock is no longer used.
 */
export function DiagnosticsDashboard() {
  const { t } = useI18n();
  const { apiEndpoint } = useAppStore();
  const [clientReady, setClientReady] = useState(false);
  const base = apiEndpoint.replace(/\/+$/, "");
  // Show public origin for humans; actual probe is same-origin proxy (api.health).
  const diagnosticsUrl = clientReady
    ? `${OWN_BROWSER_API_BASE}/health → ${base}/health`
    : `${base}/health`;

  const [state, setState] = useState<State>({ kind: "idle" });
  const mounted = useRef(true);
  useEffect(() => {
    setClientReady(true);
  }, []);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  const runDiagnostics = useCallback(async () => {
    setState({ kind: "loading" });
    const started = performance.now();
    try {
      const res = await api.health();
      if (!mounted.current) return;
      const latency = Math.round(performance.now() - started);
      setState({
        kind: "ok",
        at: Date.now(),
        data: {
          api: { online: (res.status ?? "ok") !== "offline", latencyMs: latency },
          database: {
            status:
              res.database === "ok" || res.database === "degraded" || res.database === "offline"
                ? res.database
                : res.status === "ok"
                ? "ok"
                : "degraded",
          },
          activeChannels: res.active_channels ?? 0,
          avgTranslationLatencyMs: res.avg_translation_latency_ms ?? latency,
          rateLimitBlocksToday: res.rate_limit_blocks_today ?? 0,
        },
      });
    } catch (err) {
      if (!mounted.current) return;
      const httpStatus = err instanceof ApiError ? err.status : undefined;
      const aborted = err instanceof DOMException && err.name === "AbortError";
      setState({
        kind: "error",
        httpStatus,
        message: aborted
          ? t("diagnostics.timeout_msg").replace("{s}", String(TIMEOUT_MS / 1000))
          : err instanceof Error
          ? err.message
          : t("diagnostics.unknown_error"),
      });
    }
  }, []);

  useEffect(() => {
    runDiagnostics();
  }, [runDiagnostics]);

  const dataState = state.kind; // idle | loading | ok | error
  const isLoaded = state.kind === "ok" || state.kind === "error";

  return (
    <section
      className="panel space-y-6 p-6"
      aria-labelledby="diagnostics-heading"
      data-testid="diagnostics-dashboard"
      data-state={dataState}
      data-loaded={isLoaded ? "true" : "false"}
      data-ready={state.kind !== "idle" ? "true" : "false"}
    >
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0 space-y-2">
          <p className="text-eyebrow" data-testid="diagnostics-eyebrow">{t("diagnostics.eyebrow")}</p>
          <h2
            id="diagnostics-heading"
            className="text-xl font-semibold text-foreground"
          >
            {t("diagnostics.heading")}
          </h2>
          <p className="text-sm text-muted-foreground">
            {t("diagnostics.request_url_label")}
            <code
              data-testid="diagnostics-url"
              className="break-all rounded-md bg-surface-2 px-2 py-0.5 font-mono text-xs text-foreground"
            >
              {diagnosticsUrl}
            </code>
          </p>
        </div>
        <button
          type="button"
          onClick={runDiagnostics}
          disabled={state.kind === "loading"}
          className={cn(
            "inline-flex items-center gap-2 rounded-lg border border-border px-4 py-2 text-sm font-medium",
            "bg-surface text-foreground transition hover:bg-muted",
            "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
            "disabled:cursor-not-allowed disabled:opacity-60",
          )}
          data-testid="diagnostics-run"
          aria-label={t("diagnostics.run_full")}
        >
          {state.kind === "loading" ? (
            <Loader2 className="size-4 animate-spin" aria-hidden />
          ) : (
            <RefreshCw className="size-4" aria-hidden />
          )}
          <span>{t("diagnostics.run_full")}</span>
        </button>
      </header>

      <div
        className="text-sm"
        role="status"
        aria-live="polite"
        data-testid="diagnostics-status"
      >
        {state.kind === "idle" && (
          <p className="text-muted-foreground">{t("diagnostics.waiting_first_run")}</p>
        )}
        {state.kind === "loading" && (
          <p className="inline-flex items-center gap-2 text-muted-foreground">
            <Loader2 className="size-4 animate-spin" aria-hidden />
            {t("diagnostics.collecting_metrics")}
          </p>
        )}
        {state.kind === "error" && (
          <p
            className="inline-flex items-start gap-2 rounded-md border border-destructive/40 bg-destructive/10 p-3 text-destructive"
            data-testid="diagnostics-error"
          >
            <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
            <span className="break-words">
              {state.message}
              {state.httpStatus ? `（HTTP ${state.httpStatus}）` : ""}
            </span>
          </p>
        )}
        {state.kind === "ok" && (
          <p className="inline-flex items-center gap-2 text-success">
            <CheckCircle2 className="size-4" aria-hidden />
            {t("diagnostics.complete")} · {new Date(state.at).toLocaleTimeString()}
          </p>
        )}
      </div>

      <div
        className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3"
        data-testid="diagnostics-metrics"
        data-state={dataState}
      >
        <MetricCard
          icon={<Signal className="size-4" aria-hidden />}
          label={t("diagnostics.metric_api_status")}
          value={
            state.kind === "ok"
              ? state.data.api.online
                ? t("diagnostics.status_online")
                : t("diagnostics.status_offline")
              : "—"
          }
          tone={
            state.kind === "ok"
              ? state.data.api.online
                ? "success"
                : "danger"
              : "muted"
          }
          hint={
            state.kind === "ok" && state.data.api.latencyMs != null
              ? `${state.data.api.latencyMs} ms`
              : undefined
          }
          testId="metric-api"
        />
        <MetricCard
          icon={<Database className="size-4" aria-hidden />}
          label={t("diagnostics.metric_database")}
          value={
            state.kind === "ok"
              ? state.data.database.status === "ok"
                ? t("diagnostics.status_normal")
                : state.data.database.status === "degraded"
                ? t("diagnostics.status_degraded")
                : t("diagnostics.status_offline")
              : "—"
          }
          tone={
            state.kind === "ok"
              ? state.data.database.status === "ok"
                ? "success"
                : "danger"
              : "muted"
          }
          hint={
            state.kind === "ok" && state.data.database.sizeMb != null
              ? `${state.data.database.sizeMb.toFixed(1)} MB`
              : undefined
          }
          testId="metric-db"
        />
        <MetricCard
          icon={<Activity className="size-4" aria-hidden />}
          label={t("diagnostics.metric_active_channels")}
          value={state.kind === "ok" ? String(state.data.activeChannels) : "—"}
          tone="muted"
          testId="metric-channels"
        />
        <MetricCard
          icon={<Gauge className="size-4" aria-hidden />}
          label={t("diagnostics.metric_avg_latency")}
          value={
            state.kind === "ok"
              ? `${state.data.avgTranslationLatencyMs} ms`
              : "—"
          }
          tone="muted"
          testId="metric-latency"
        />
        <MetricCard
          icon={<ShieldAlert className="size-4" aria-hidden />}
          label={t("diagnostics.metric_rate_limit_blocks")}
          value={
            state.kind === "ok" ? String(state.data.rateLimitBlocksToday) : "—"
          }
          tone={
            state.kind === "ok" && state.data.rateLimitBlocksToday > 0
              ? "warn"
              : "muted"
          }
          testId="metric-rate-limit"
        />
      </div>
    </section>
  );
}

function MetricCard({
  icon,
  label,
  value,
  hint,
  tone,
  testId,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
  hint?: string;
  tone: "success" | "danger" | "warn" | "muted";
  testId?: string;
}) {
  const toneClass =
    tone === "success"
      ? "text-success"
      : tone === "danger"
      ? "text-destructive"
      : tone === "warn"
      ? "text-warning"
      : "text-foreground";
  return (
    <div
      className="panel bg-surface-2 space-y-2 p-4"
      data-testid={testId}
    >
      <div className="flex items-center gap-2 text-muted-foreground">
        {icon}
        <span className="text-xs uppercase tracking-wide">{label}</span>
      </div>
      <div className={cn("text-2xl font-semibold", toneClass)}>{value}</div>
      {hint ? (
        <div className="text-xs text-muted-foreground">{hint}</div>
      ) : null}
    </div>
  );
}
