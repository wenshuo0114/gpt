import React, { useRef, useState, useCallback, useEffect } from "react";
import { X, Minus, Square } from "lucide-react";
import { cn } from "@/lib/utils";
import { useI18n } from "@/lib/i18n";

interface DraggablePanelProps {
  title?: string;
  initialPosition?: { x: number; y: number };
  onClose?: () => void;
  children?: React.ReactNode;
  width?: number | string;
  className?: string;
}

export const DraggablePanel: React.FC<DraggablePanelProps> = ({
  title,
  initialPosition,
  onClose,
  children,
  width = 340,
  className,
}) => {
  const { t } = useI18n();
  const [position, setPosition] = useState(initialPosition || { x: 20, y: 80 });
  const [minimized, setMinimized] = useState(false);
  const [visible, setVisible] = useState(true);

  const dragging = useRef(false);
  const dragOffset = useRef({ x: 0, y: 0 });
  const panelRef = useRef<HTMLDivElement>(null);

  // 初始化位置：如果未传，默认放到右上方
  useEffect(() => {
    if (!initialPosition && typeof window !== "undefined") {
      setPosition({ x: Math.max(20, window.innerWidth - 380), y: 80 });
    }
  }, [initialPosition]);

  const handlePointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      // 只响应左键
      if (e.button !== 0) return;
      dragging.current = true;
      dragOffset.current = {
        x: e.clientX - position.x,
        y: e.clientY - position.y,
      };
      e.currentTarget.setPointerCapture(e.pointerId);
      e.preventDefault();
    },
    [position]
  );

  const handlePointerMove = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (!dragging.current) return;
      setPosition({
        x: e.clientX - dragOffset.current.x,
        y: e.clientY - dragOffset.current.y,
      });
    },
    []
  );

  const handlePointerUp = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (!dragging.current) return;
      dragging.current = false;
      e.currentTarget.releasePointerCapture(e.pointerId);
    },
    []
  );

  const handleClose = useCallback(() => {
    setVisible(false);
    onClose?.();
  }, [onClose]);

  if (!visible) return null;

  return (
    <div
      ref={panelRef}
      className={cn(
        "fixed z-50 flex flex-col overflow-hidden rounded-xl border border-border bg-surface shadow-xl ring-1 ring-black/5 transition-colors",
        className
      )}
      style={{
        left: position.x,
        top: position.y,
        width,
      }}
    >
      {/* 拖动热区：标题栏 */}
      <div
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        className={cn(
          "flex items-center justify-between border-b border-border bg-muted/40 px-3 py-2",
          dragging.current ? "cursor-grabbing" : "cursor-grab",
          minimized && "border-b-0"
        )}
      >
        <span className="pointer-events-none text-xs font-bold uppercase tracking-wider text-muted-foreground">
          {title ?? t("dragpanel.default_title")}
        </span>

        <div className="flex gap-1">
          {/* 最小化 */}
          <button
            type="button"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={() => setMinimized((v) => !v)}
            title={minimized ? t("dragpanel.expand") : t("dragpanel.minimize")}
            className="flex h-6 w-6 items-center justify-center rounded hover:bg-muted/80 text-muted-foreground"
          >
            {minimized ? <Square className="h-3.5 w-3.5" /> : <Minus className="h-3.5 w-3.5" />}
          </button>

          {/* 关闭 */}
          {onClose && (
            <button
              type="button"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={handleClose}
              title={t("dragpanel.close")}
              className="flex h-6 w-6 items-center justify-center rounded hover:destructive/10 hover:text-destructive text-muted-foreground transition-colors"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* 内容区 */}
      {!minimized && (
        <div className="flex-1 overflow-y-auto" style={{ maxHeight: "calc(100vh - 120px)" }}>
          {children}
        </div>
      )}
    </div>
  );
};
