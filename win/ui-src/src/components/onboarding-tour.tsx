import { useEffect, useState } from "react";
import { Link, useRouterState } from "@tanstack/react-router";
import { CheckCircle2, Circle, X, ArrowRight, Sparkles } from "lucide-react";
import { useAppStore } from "../lib/app-store";
import { useI18n } from "../lib/i18n";

const STORAGE_KEY = "mgpt.onboarding.v1";
const EVENT = "mgpt.onboarding.step";

export function markOnboardingStep(id: "connect" | "bridge" | "translate") {
  if (typeof window === "undefined") return;
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const state = raw
      ? JSON.parse(raw)
      : { done: { connect: false, bridge: false, translate: false }, dismissed: false };
    if (state.done[id]) return;
    state.done[id] = true;
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    window.dispatchEvent(new CustomEvent(EVENT));
  } catch {}
}

type StepId = "connect" | "bridge" | "translate";
interface Step {
  id: StepId;
  titleKey: string;
  descKey: string;
  to: string;
  ctaKey: string;
  match: (path: string) => boolean;
}

const STEPS: Step[] = [
  {
    id: "connect",
    titleKey: "onboarding.step1_title",
    descKey: "onboarding.step1_desc",
    to: "/apps",
    ctaKey: "onboarding.step1_cta",
    match: (p) => p.startsWith("/apps"),
  },
  {
    id: "bridge",
    titleKey: "onboarding.step2_title",
    descKey: "onboarding.step2_desc",
    to: "/bridge",
    ctaKey: "onboarding.step2_cta",
    match: (p) => p.startsWith("/bridge"),
  },
  {
    id: "translate",
    titleKey: "onboarding.step3_title",
    descKey: "onboarding.step3_desc",
    to: "/translate",
    ctaKey: "onboarding.step3_cta",
    match: (p) => p.startsWith("/translate"),
  },
];

function readState(): { done: Record<StepId, boolean>; dismissed: boolean } {
  if (typeof localStorage === "undefined") return { done: { connect: false, bridge: false, translate: false }, dismissed: false };
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) return JSON.parse(raw);
  } catch {}
  return { done: { connect: false, bridge: false, translate: false }, dismissed: false };
}

export function OnboardingTour() {
  const { user } = useAppStore();
  const { t } = useI18n();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const [state, setState] = useState(() => readState());
  const [collapsed, setCollapsed] = useState(false);

  // hydrate after mount (avoid SSR mismatch) + listen for external step marks
  useEffect(() => {
    setState(readState());
    const refresh = () => setState(readState());
    window.addEventListener(EVENT, refresh);
    window.addEventListener("storage", refresh);
    return () => {
      window.removeEventListener(EVENT, refresh);
      window.removeEventListener("storage", refresh);
    };
  }, []);

  // mark step complete when user visits the corresponding route
  useEffect(() => {
    if (!user) return;
    const hit = STEPS.find((s) => s.match(pathname));
    if (!hit || state.done[hit.id]) return;
    const next = { ...state, done: { ...state.done, [hit.id]: true } };
    setState(next);
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(next)); } catch {}
  }, [pathname, user, state]);

  if (!user || state.dismissed) return null;
  const allDone = STEPS.every((s) => state.done[s.id]);
  if (allDone) return null;

  const activeIdx = STEPS.findIndex((s) => !state.done[s.id]);
  const active = STEPS[activeIdx] ?? STEPS[0];
  const completed = STEPS.filter((s) => state.done[s.id]).length;

  const dismiss = () => {
    const next = { ...state, dismissed: true };
    setState(next);
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(next)); } catch {}
  };

  if (collapsed) {
    return (
      <button
        onClick={() => setCollapsed(false)}
        className="fixed bottom-6 left-6 z-40 flex items-center gap-2 rounded-full border border-border bg-card/95 px-4 py-2.5 text-sm font-medium text-foreground shadow-lg backdrop-blur transition hover:brightness-110"
      >
        <Sparkles className="h-4 w-4 text-primary" />
        <span>{t("onboarding.title")} {completed}/{STEPS.length}</span>
      </button>
    );
  }

  return (
    <div className="fixed bottom-6 left-6 z-40 w-[340px] max-w-[calc(100vw-2rem)] overflow-hidden rounded-2xl border border-border bg-card/95 shadow-2xl backdrop-blur">
      <div className="flex items-center justify-between border-b border-border px-4 py-3">
        <div className="flex items-center gap-2">
          <Sparkles className="h-4 w-4 text-primary" />
          <div className="text-sm font-semibold text-foreground">{t("onboarding.title")}</div>
          <div className="text-[11px] text-muted-foreground">{completed}/{STEPS.length}</div>
        </div>
        <div className="flex items-center gap-1">
          <button
            onClick={() => setCollapsed(true)}
            className="rounded-md px-2 py-1 text-[11px] text-muted-foreground hover:bg-accent"
            aria-label="Collapse"
          >
            {t("onboarding.collapse")}
          </button>
          <button
            onClick={dismiss}
            className="rounded-md p-1 text-muted-foreground hover:bg-accent"
            aria-label="Dismiss"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      <div className="px-4 py-3">
        <div className="mb-3 space-y-1.5">
          {STEPS.map((s, i) => {
            const done = state.done[s.id];
            const current = i === activeIdx;
            return (
              <div
                key={s.id}
                className={`flex items-center gap-2 rounded-lg px-2 py-1.5 text-xs ${
                  current ? "bg-primary/10 text-foreground" : "text-muted-foreground"
                }`}
              >
                {done ? (
                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-primary" />
                ) : (
                  <Circle className={`h-3.5 w-3.5 shrink-0 ${current ? "text-primary" : ""}`} />
                )}
                <span className={done ? "line-through opacity-60" : ""}>{t(s.titleKey)}</span>
              </div>
            );
          })}
        </div>

        <div className="rounded-lg border border-border/70 bg-background/40 p-3">
          <div className="text-sm font-semibold text-foreground">{t(active.titleKey)}</div>
          <p className="mt-1 text-xs leading-relaxed text-muted-foreground">{t(active.descKey)}</p>
          <Link
            to={active.to}
            className="mt-3 inline-flex items-center gap-1.5 rounded-md bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground shadow-sm transition hover:brightness-110"
          >
            {t(active.ctaKey)}
            <ArrowRight className="h-3 w-3" />
          </Link>
        </div>

        <div className="mt-3 flex items-center justify-between">
          <button onClick={dismiss} className="text-[11px] text-muted-foreground hover:text-foreground">
            {t("onboarding.skip")}
          </button>
          <div className="h-1 w-24 overflow-hidden rounded-full bg-muted">
            <div
              className="h-full bg-primary transition-all"
              style={{ width: `${(completed / STEPS.length) * 100}%` }}
            />
          </div>
        </div>
      </div>
    </div>
  );
}
