import { useEffect, useLayoutEffect, useRef, useState, useCallback, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Settings2, RotateCcw, ChevronDown, GripHorizontal, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { useI18n } from "@/lib/i18n";
import { LanguagePicker } from "@/components/language-picker";
import { languageLabel, type Tier } from "@/lib/languages";

export type Density = "compact" | "standard" | "comfortable";

interface LangSlot {
  label: string;
  value: string;
  onChange?: (code: string) => void;
  hint?: string;
  disabled?: boolean;
  tier?: Tier;
}

interface Props {
  targetFs: number;
  onTargetFs: (v: number) => void;
  sourceFs: number;
  onSourceFs: (v: number) => void;
  density: Density;
  onDensity: (d: Density) => void;
  showOriginals: boolean;
  onShowOriginals: (v: boolean) => void;
  onReset: () => void;
  minTarget?: number;
  maxTarget?: number;
  minSource?: number;
  maxSource?: number;
  languages?: LangSlot[];
  extra?: ReactNode;
  align?: "left" | "right";
  className?: string;
}

/**
 * Compact "显示" button. Click to open a popover panel containing
 * font-size sliders, bubble density selector, show-originals toggle,
 * language pickers, and a reset-to-defaults action.
 *
 * Supports free dragging so it never blocks the primary chat log.
 */
export function DisplayControls({
  targetFs,
  onTargetFs,
  sourceFs,
  onSourceFs,
  density,
  onDensity,
  showOriginals,
  onShowOriginals,
  onReset,
  minTarget = 12,
  maxTarget = 22,
  minSource = 10,
  maxSource = 16,
  languages,
  extra,
  align = "right",
  className,
}: Props) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const btnRef = useRef<HTMLButtonElement>(null);
  const popRef = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);
  const [dragOffset, setDragOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);

  const PANEL_W = 320;

  const updatePos = () => {
    const b = btnRef.current?.getBoundingClientRect();
    if (!b) return;
    const vw = window.innerWidth;
    const gap = 6;
    let left = align === "right" ? b.right - PANEL_W : b.left;
    // clamp to viewport with 8px margin
    left = Math.max(8, Math.min(left, vw - PANEL_W - 8));
    const top = b.bottom + gap;
    setPos({ top, left });
  };

  useLayoutEffect(() => {
    if (!open) return;
    updatePos();
    const onScroll = () => updatePos();
    window.addEventListener("scroll", onScroll, true);
    window.addEventListener("resize", onScroll);
    return () => {
      window.removeEventListener("scroll", onScroll, true);
      window.removeEventListener("resize", onScroll);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (isDragging) return;
      const t = e.target as Node;
      if (btnRef.current?.contains(t)) return;
      if (popRef.current?.contains(t)) return;
      setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open, isDragging]);

  // Pointer drag logic
  const handlePointerDown = useCallback((e: React.PointerEvent) => {
    // Only drag when clicking header (not buttons/inputs)
    const target = e.target as HTMLElement;
    if (target.closest("button") || target.closest("input") || target.closest("select")) return;
    
    e.preventDefault();
    setIsDragging(true);
    const startX = e.clientX;
    const startY = e.clientY;
    const initialOffset = { ...dragOffset };

    const onPointerMove = (ev: PointerEvent) => {
      const dx = ev.clientX - startX;
      const dy = ev.clientY - startY;
      setDragOffset({ x: initialOffset.x + dx, y: initialOffset.y + dy });
    };

    const onPointerUp = () => {
      setIsDragging(false);
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
    };

    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerUp);
  }, [dragOffset]);

  return (
    <div ref={ref} className={cn("relative", className)}>
      <button
        ref={btnRef}
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="dialog"
        aria-expanded={open}
        title={t("dispctl.title")}
        className={cn(
          "inline-flex items-center gap-1.5 rounded-md border bg-surface px-2.5 py-1.5 text-[11.5px] font-semibold transition-colors",
          open
            ? "border-primary/60 text-primary"
            : "border-border hover:border-primary/60 hover:text-primary",
        )}
      >
        <Settings2 className="h-3.5 w-3.5" />
        {t("dispctl.display")}
        <ChevronDown className={cn("h-3 w-3 transition-transform", open && "rotate-180")} />
      </button>

      {open && pos && typeof document !== "undefined" && createPortal(
        <div
          ref={popRef}
          role="dialog"
          aria-label={t("dispctl.title")}
          style={{
            position: "fixed",
            top: pos.top + dragOffset.y,
            left: pos.left + dragOffset.x,
            width: PANEL_W,
          }}
          className="z-[1000] max-h-[min(85vh,680px)] overflow-y-auto rounded-xl border border-border-strong bg-popover/95 backdrop-blur-md p-4 shadow-2xl transition-shadow"
        >
          {/* Draggable grab header */}
          <div
            onPointerDown={handlePointerDown}
            className="mb-3 flex cursor-grab items-center justify-between border-b border-border/60 pb-2.5 active:cursor-grabbing select-none"
            title={t("dispctl.drag_hint")}
          >
            <div className="flex items-center gap-1.5 text-xs font-bold text-foreground">
              <GripHorizontal className="h-4 w-4 text-primary shrink-0" />
              <span>{t("dispctl.title")} <span className="text-[10px] font-normal text-muted-foreground">({t("dispctl.draggable")})</span></span>
            </div>
            <div className="flex items-center gap-1">
              {(dragOffset.x !== 0 || dragOffset.y !== 0) && (
                <button
                  type="button"
                  onClick={() => setDragOffset({ x: 0, y: 0 })}
                  className="rounded px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground hover:bg-surface hover:text-foreground"
                  title={t("dispctl.reset_position")}
                >
                  {t("dispctl.reposition")}
                </button>
              )}
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="rounded p-1 text-muted-foreground hover:bg-surface hover:text-foreground"
                title={t("dispctl.close")}
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          <div className="space-y-3 text-[12.5px]">
            <label className="flex items-center gap-2">
              <span className="w-8 shrink-0 text-muted-foreground">{t("dispctl.target")}</span>
              <input
                type="range"
                min={minTarget}
                max={maxTarget}
                step={1}
                value={targetFs}
                onChange={(e) => onTargetFs(Number(e.target.value))}
                className="h-1 flex-1 rounded accent-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                aria-label={t("dispctl.target_fs")}
              />
              <span className="w-8 text-right tabular-nums text-foreground">{targetFs}</span>
            </label>
            <label className="flex items-center gap-2">
              <span className="w-8 shrink-0 text-muted-foreground">{t("dispctl.source")}</span>
              <input
                type="range"
                min={minSource}
                max={maxSource}
                step={1}
                value={sourceFs}
                onChange={(e) => onSourceFs(Number(e.target.value))}
                className="h-1 flex-1 rounded accent-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                aria-label={t("dispctl.source_fs")}
              />
              <span className="w-8 text-right tabular-nums text-foreground">{sourceFs}</span>
            </label>

            <div className="flex items-center gap-2">
              <span className="w-8 shrink-0 text-muted-foreground">{t("dispctl.density")}</span>
              <div className="flex flex-1 items-center gap-1" role="group" aria-label={t("dispctl.density")}>
                {(["compact", "standard", "comfortable"] as const).map((d) => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => onDensity(d)}
                    aria-pressed={density === d}
                    className={cn(
                      "flex-1 rounded-md border px-2 py-1 text-[11px] font-semibold transition-colors",
                      density === d
                        ? "border-primary/60 bg-primary/10 text-foreground"
                        : "border-border/70 text-muted-foreground hover:text-foreground",
                    )}
                  >
                    {d === "compact" ? t("dispctl.compact") : d === "standard" ? t("dispctl.standard") : t("dispctl.comfortable")}
                  </button>
                ))}
              </div>
            </div>

            <label className="flex items-center justify-between gap-2 rounded-md border border-border bg-surface px-2.5 py-1.5">
              <span className="text-muted-foreground">{t("dispctl.show_originals")}</span>
              <input
                type="checkbox"
                checked={showOriginals}
                onChange={(e) => onShowOriginals(e.target.checked)}
                className="h-4 w-4 accent-primary"
              />
            </label>
          </div>

          {languages && languages.length > 0 && (
            <>
              <div className="mt-4 mb-2 text-eyebrow">{t("dispctl.tr_languages")}</div>
              <div className="space-y-3">
                {languages.map((l, i) => (
                  <div key={i}>
                    <div className="mb-1 flex items-center justify-between text-[11.5px]">
                      <span className="font-semibold">{l.label}</span>
                      {l.hint && (
                        <span className="text-[10.5px] text-muted-foreground">{l.hint}</span>
                      )}
                    </div>
                    {l.onChange && !l.disabled ? (
                      <LanguagePicker
                        value={l.value}
                        onChange={l.onChange}
                        tier={l.tier ?? "free"}
                      />
                    ) : (
                      <div className="rounded-lg border border-border bg-muted/40 px-3 py-2 text-[12.5px] font-semibold text-muted-foreground">
                        {languageLabel(l.value)}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </>
          )}

          {extra && <div className="mt-4">{extra}</div>}

          <div className="mt-4 flex items-center justify-between border-t border-border pt-3">
            <span className="text-[11px] text-muted-foreground">Alt + = / − / R</span>
            <button
              type="button"
              onClick={onReset}
              className="inline-flex items-center gap-1 rounded-md border border-border bg-surface px-2 py-1 text-[11px] font-semibold text-muted-foreground hover:border-primary/50 hover:text-primary"
            >
              <RotateCcw className="h-3 w-3" /> {t("dispctl.restore_default")}
            </button>
          </div>
        </div>,
        document.body,
      )}
    </div>
  );
}
