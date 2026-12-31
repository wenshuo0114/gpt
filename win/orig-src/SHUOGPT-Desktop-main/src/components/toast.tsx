import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { CheckCircle2, AlertTriangle, Info, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { useI18n } from "@/lib/i18n";
import {
  appendClientLog,
  ensureClientLogPruneScheduler,
  isNoiseLogMessage,
  type ClientLogLevel,
} from "@/lib/client-event-log";

type ToastKind = "success" | "error" | "info";
interface Toast {
  id: string;
  kind: ToastKind;
  title: string;
  desc?: string;
}
interface ToastOpts {
  /** Force show even if classified as noise. */
  force?: boolean;
  /** Never show UI — only write client event log. */
  silent?: boolean;
  category?: string;
}
interface ToastCtx {
  push: (t: Omit<Toast, "id">, opts?: ToastOpts) => void;
  success: (title: string, desc?: string, opts?: ToastOpts) => void;
  error: (title: string, desc?: string, opts?: ToastOpts) => void;
  info: (title: string, desc?: string, opts?: ToastOpts) => void;
  /** Explicit silent record (no popup). */
  log: (title: string, desc?: string, opts?: ToastOpts & { level?: ClientLogLevel }) => void;
}
const Ctx = createContext<ToastCtx | null>(null);

const MAX_VISIBLE = 3;
const DEDUPE_MS = 10_000;
const TTL: Record<ToastKind, number> = {
  success: 3200,
  info: 2800,
  error: 5200,
};

function kindToLevel(kind: ToastKind): ClientLogLevel {
  if (kind === "error") return "error";
  if (kind === "success") return "info";
  return "info";
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const { t: translate } = useI18n();
  const [items, setItems] = useState<Toast[]>([]);
  const recentRef = useRef<Map<string, number>>(new Map());

  useEffect(() => {
    ensureClientLogPruneScheduler();
  }, []);

  const dismiss = useCallback((id: string) => {
    setItems((xs) => xs.filter((x) => x.id !== id));
  }, []);

  const push = useCallback(
    (t: Omit<Toast, "id">, opts?: ToastOpts) => {
      const title = (t.title || "").trim() || translate("toast.notification_default_title");
      const desc = t.desc?.trim() || undefined;
      const noise = isNoiseLogMessage(title, desc);
      const silent = Boolean(opts?.silent) || (noise && !opts?.force);

      // Always record; noise / silent stay out of the right-side stack.
      appendClientLog({
        level: kindToLevel(t.kind),
        category: opts?.category || (noise ? "connectivity" : "ui"),
        title,
        detail: desc,
        silent,
      });

      if (silent) return;

      const dedupeKey = `${t.kind}|${title}|${desc || ""}`;
      const now = Date.now();
      const last = recentRef.current.get(dedupeKey) || 0;
      if (now - last < DEDUPE_MS) return;
      recentRef.current.set(dedupeKey, now);
      // Opportunistic map prune
      if (recentRef.current.size > 80) {
        for (const [k, ts] of recentRef.current) {
          if (now - ts > DEDUPE_MS * 3) recentRef.current.delete(k);
        }
      }

      const id = Math.random().toString(36).slice(2, 9);
      setItems((xs) => {
        const next = [...xs, { ...t, title, desc, id }];
        // Cap concurrent right-side cards — drop oldest first.
        return next.length > MAX_VISIBLE ? next.slice(next.length - MAX_VISIBLE) : next;
      });
      window.setTimeout(() => dismiss(id), TTL[t.kind] ?? 3600);
    },
    [dismiss, translate],
  );

  const value: ToastCtx = {
    push,
    success: (title, desc, opts) => push({ kind: "success", title, desc }, opts),
    error: (title, desc, opts) => push({ kind: "error", title, desc }, opts),
    info: (title, desc, opts) => push({ kind: "info", title, desc }, opts),
    log: (title, desc, opts) => {
      appendClientLog({
        level: opts?.level || "info",
        category: opts?.category || "ops",
        title,
        detail: desc,
        silent: true,
      });
    },
  };

  return (
    <Ctx.Provider value={value}>
      {children}
      <div
        className="pointer-events-none fixed bottom-4 right-4 z-[100] flex w-[min(340px,calc(100vw-2rem))] flex-col gap-1.5"
        aria-live="polite"
      >
        {items.map((t) => (
          <ToastCard key={t.id} toast={t} onClose={() => dismiss(t.id)} />
        ))}
      </div>
    </Ctx.Provider>
  );
}

function ToastCard({ toast, onClose }: { toast: Toast; onClose: () => void }) {
  const { t } = useI18n();
  const [enter, setEnter] = useState(false);
  useEffect(() => {
    const id = requestAnimationFrame(() => setEnter(true));
    return () => cancelAnimationFrame(id);
  }, []);
  const Icon = toast.kind === "success" ? CheckCircle2 : toast.kind === "error" ? AlertTriangle : Info;
  const tone =
    toast.kind === "success"
      ? "border-success/40 text-success"
      : toast.kind === "error"
        ? "border-destructive/50 text-destructive"
        : "border-primary/40 text-primary";
  return (
    <div
      className={cn(
        "pointer-events-auto flex items-start gap-2.5 rounded-lg border bg-popover/95 px-3 py-2.5 shadow-md backdrop-blur-sm transition-opacity duration-150",
        tone,
        enter ? "opacity-100" : "opacity-0",
      )}
    >
      <Icon className="mt-0.5 h-3.5 w-3.5 shrink-0 opacity-80" />
      <div className="min-w-0 flex-1">
        <div className="text-[12.5px] font-semibold leading-snug text-foreground">{toast.title}</div>
        {toast.desc && (
          <div className="mt-0.5 text-[11.5px] leading-snug text-muted-foreground">{toast.desc}</div>
        )}
      </div>
      <button
        onClick={onClose}
        aria-label={t("toast.close")}
        className="rounded p-0.5 text-muted-foreground hover:bg-muted hover:text-foreground"
      >
        <X className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}

export function useToast() {
  const c = useContext(Ctx);
  if (!c) throw new Error("useToast must be inside ToastProvider");
  return c;
}
