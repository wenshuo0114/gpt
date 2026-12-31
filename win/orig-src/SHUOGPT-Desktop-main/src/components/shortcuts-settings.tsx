import { useEffect, useMemo, useRef, useState } from "react";
import {
  useShortcuts,
  useShortcutEvent,
  comboFromEvent,
  type ShortcutAction,
  type ShortcutCategory,
} from "@/lib/shortcuts";
import { Keyboard, RotateCcw, Pencil, Check, X, AlertTriangle, Search, Eraser } from "lucide-react";
import { cn } from "@/lib/utils";
import { useI18n } from "@/lib/i18n";

function useCategoryMeta(t: (key: string, fallback?: string) => string): Record<ShortcutCategory, { label: string; hint: string }> {
  return {
    navigation: { label: t("shortcuts.cat_navigation_label"), hint: t("shortcuts.cat_navigation_hint") },
    ui: { label: t("shortcuts.cat_ui_label"), hint: t("shortcuts.cat_ui_hint") },
    bridge: { label: t("shortcuts.cat_bridge_label"), hint: t("shortcuts.cat_bridge_hint") },
  };
}

function isEnLocale(locale: string) {
  return locale.toLowerCase().replace("_", "-").startsWith("en");
}

function actionLabel(a: ShortcutAction, en: boolean) {
  return en && a.labelEn ? a.labelEn : a.label;
}

function actionDescription(a: ShortcutAction, en: boolean) {
  return en && a.descriptionEn ? a.descriptionEn : a.description;
}

export function ShortcutsSettings() {
  const { actions, getCombo, setCombo, resetCombo, clearCombo, resetAll, findConflict } = useShortcuts();
  const { locale, t } = useI18n();
  const en = isEnLocale(locale);
  const categoryMeta = useCategoryMeta(t);
  const [query, setQuery] = useState("");
  const panelRef = useRef<HTMLDivElement | null>(null);

  const scrollToTable = () => {
    panelRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  useEffect(() => {
    if (window.location.hash === "#shortcuts") scrollToTable();
  }, []);

  useShortcutEvent("ui.openShortcuts", scrollToTable);

  const normalizedQuery = query.trim().toLowerCase();

  const grouped = useMemo(() => {
    const g: Record<ShortcutCategory, ShortcutAction[]> = { navigation: [], ui: [], bridge: [] };
    for (const a of actions) {
      if (normalizedQuery) {
        const haystack = `${actionLabel(a, en)} ${actionDescription(a, en)} ${a.label} ${a.description} ${a.id} ${categoryMeta[a.category].label}`.toLowerCase();
        if (!haystack.includes(normalizedQuery)) continue;
      }
      if (a.id === "ui.openShortcuts") continue;
      g[a.category].push(a);
    }
    return g;
  }, [actions, categoryMeta, en, normalizedQuery]);

  const pinAction = actions.find((a) => a.id === "ui.openShortcuts");
  const pinVisible = Boolean(
    pinAction &&
      (!normalizedQuery ||
        `${actionLabel(pinAction, en)} ${actionDescription(pinAction, en)} ${pinAction.id}`
          .toLowerCase()
          .includes(normalizedQuery)),
  );

  const totalFiltered = useMemo(
    () =>
      grouped.navigation.length +
      grouped.ui.length +
      grouped.bridge.length +
      (pinVisible ? 1 : 0),
    [grouped, pinVisible],
  );

  return (
    <div id="shortcuts" ref={panelRef} className="panel p-5">
      <div className="mb-3 flex items-center gap-2">
        <Keyboard className="h-4 w-4 text-primary" />
        <div className="text-eyebrow">{t("shortcuts.global_title")}</div>
        <button
          onClick={resetAll}
          className="ml-auto inline-flex items-center gap-1 rounded-md border border-border bg-surface px-2 py-1 text-[11.5px] text-muted-foreground hover:border-primary/60 hover:text-primary"
        >
          <RotateCcw className="h-3 w-3" /> {t("shortcuts.reset_all")}
        </button>
      </div>

      <p className="mb-2 text-[12.5px] font-semibold leading-relaxed text-foreground">
        {t("shortcuts.hint_open_first")}
      </p>

      <p
        className="mb-4 text-[12.5px] leading-relaxed text-muted-foreground"
        dangerouslySetInnerHTML={{ __html: t("shortcuts.desc_html") }}
      />

      <div className="relative mb-4">
        <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t("shortcuts.search_ph")}
          className="w-full rounded-md border border-border bg-background py-2 pl-8 pr-20 text-[13px] text-foreground placeholder:text-muted-foreground outline-none focus:border-primary"
        />
        {query && (
          <button
            onClick={() => setQuery("")}
            className="absolute right-2 top-1/2 -translate-y-1/2 rounded-md px-2 py-0.5 text-[11px] text-muted-foreground hover:text-foreground"
          >
            {t("shortcuts.clear")}
          </button>
        )}
      </div>

      {totalFiltered === 0 && (
        <div className="rounded-lg border border-dashed border-border bg-surface/40 py-8 text-center text-[13px] text-muted-foreground">
          {t("shortcuts.no_match_prefix")}<span className="text-foreground">{query}</span>{t("shortcuts.no_match_suffix")}
        </div>
      )}

      <div className="space-y-5">
        {pinAction && pinVisible && (
          <div>
            <div className="mb-2 flex items-baseline gap-2">
              <div className="text-[12.5px] font-bold">{t("shortcuts.pin_title")}</div>
              <div className="text-[11px] text-muted-foreground">
                {t("shortcuts.pin_hint")}
              </div>
            </div>
            <div className="overflow-hidden rounded-lg border border-primary/40 bg-primary/5">
              <ShortcutRow
                action={pinAction}
                combo={getCombo(pinAction.id)}
                isFirst
                en={en}
                onCommit={(combo) => setCombo(pinAction.id, combo)}
                onReset={() => resetCombo(pinAction.id)}
                onClear={() => clearCombo(pinAction.id)}
                findConflict={findConflict}
              />
            </div>
          </div>
        )}
        {(Object.keys(grouped) as ShortcutCategory[]).map((cat) => (
          <div key={cat}>
            {grouped[cat].length > 0 && (
              <>
                <div className="mb-2 flex items-baseline gap-2">
                  <div className="text-[12.5px] font-bold">{categoryMeta[cat].label}</div>
                  <div className="text-[11px] text-muted-foreground">{categoryMeta[cat].hint}</div>
                </div>
                <div className="overflow-hidden rounded-lg border border-border bg-surface/40">
                  {grouped[cat].map((a, i) => (
                    <ShortcutRow
                      key={a.id}
                      action={a}
                      combo={getCombo(a.id)}
                      isFirst={i === 0}
                      en={en}
                      onCommit={(combo) => setCombo(a.id, combo)}
                      onReset={() => resetCombo(a.id)}
                      onClear={() => clearCombo(a.id)}
                      findConflict={findConflict}
                    />
                  ))}
                </div>
              </>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

function ShortcutRow({
  action,
  combo,
  isFirst,
  en,
  onCommit,
  onReset,
  onClear,
  findConflict,
}: {
  action: ShortcutAction;
  combo: string;
  isFirst: boolean;
  en: boolean;
  onCommit: (combo: string) => void;
  onReset: () => void;
  onClear: () => void;
  findConflict: (combo: string, excludeId?: string) => ShortcutAction | undefined;
}) {
  const { t } = useI18n();
  const [capturing, setCapturing] = useState(false);
  const [buffer, setBuffer] = useState("");
  const [activeKeys, setActiveKeys] = useState<Set<string>>(new Set());
  const bufferRef = useRef("");
  const activeKeysRef = useRef<Set<string>>(new Set());
  const zoneRef = useRef<HTMLDivElement | null>(null);

  const conflict = buffer ? findConflict(buffer, action.id) : undefined;
  const hasModifier = activeKeys.has("Ctrl") || activeKeys.has("Alt") || activeKeys.has("Shift") || activeKeys.has("Meta");

  const clear = () => {
    setBuffer("");
    bufferRef.current = "";
    setActiveKeys(new Set());
    activeKeysRef.current = new Set();
  };

  const startCapture = () => {
    clear();
    setCapturing(true);
    setTimeout(() => zoneRef.current?.focus(), 30);
  };

  const cancel = () => {
    setCapturing(false);
    clear();
  };

  const commit = (forcedCombo?: string) => {
    const c = forcedCombo || bufferRef.current;
    if (!c) return cancel();
    onCommit(c);
    setCapturing(false);
    clear();
  };

  const addActiveKey = (key: string) => {
    const next = new Set(activeKeysRef.current);
    next.add(key);
    activeKeysRef.current = next;
    setActiveKeys(next);
  };

  const removeActiveKey = (key: string) => {
    const next = new Set(activeKeysRef.current);
    next.delete(key);
    activeKeysRef.current = next;
    setActiveKeys(next);
    return next;
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    e.preventDefault();
    const k = e.key;
    if (k === "Escape") return cancel();

    if (e.ctrlKey) addActiveKey("Ctrl");
    if (e.altKey) addActiveKey("Alt");
    if (e.shiftKey) addActiveKey("Shift");
    if (e.metaKey) addActiveKey("Meta");

    if (!["Control", "Alt", "Shift", "Meta", "Escape"].includes(k)) {
      const displayKey = k === " " ? "Space" : k.length === 1 ? k.toUpperCase() : k;
      addActiveKey(displayKey);
      const c = comboFromEvent(e.nativeEvent);
      if (c) {
        setBuffer(c);
        bufferRef.current = c;
      }
    }
  };

  const handleKeyUp = (e: React.KeyboardEvent<HTMLDivElement>) => {
    e.preventDefault();
    const k = e.key;
    if (k === "Control" || k === "ControlLeft" || k === "ControlRight") removeActiveKey("Ctrl");
    if (k === "Alt" || k === "AltLeft" || k === "AltRight") removeActiveKey("Alt");
    if (k === "Shift" || k === "ShiftLeft" || k === "ShiftRight") removeActiveKey("Shift");
    if (k === "Meta" || k === "Command") removeActiveKey("Meta");

    const displayKey = k === " " ? "Space" : k.length === 1 ? k.toUpperCase() : k;
    removeActiveKey(displayKey);
    removeActiveKey(k);

    const remaining = activeKeysRef.current;
    if (remaining.size === 0 && bufferRef.current) {
      const conflict = findConflict(bufferRef.current, action.id);
      if (!conflict) {
        commit(bufferRef.current);
      }
    }
  };

  const sortedActiveKeys = useMemo(() => {
    const order: Record<string, number> = { Ctrl: 1, Alt: 2, Shift: 3, Meta: 4 };
    return [...activeKeys].sort((a, b) => (order[a] ?? 99) - (order[b] ?? 99));
  }, [activeKeys]);

  const statusText = useMemo(() => {
    if (conflict) return t("shortcuts.status_conflict");
    if (buffer && !hasModifier) return t("shortcuts.status_add_modifier");
    if (activeKeys.size > 0 && !buffer) return t("shortcuts.status_keep_holding");
    if (buffer) return t("shortcuts.status_release_to_save");
    return t("shortcuts.status_press_combo");
  }, [activeKeys.size, buffer, conflict, t, hasModifier]);

  return (
    <div className={cn("flex items-center gap-3 px-3 py-2.5", !isFirst && "border-t border-border/60")}>
      <div className="min-w-0 flex-1">
        <div className="truncate text-[13px] font-semibold">{actionLabel(action, en)}</div>
        <div className="truncate text-[11.5px] text-muted-foreground">{actionDescription(action, en)}</div>
      </div>

      {capturing ? (
        <div className="flex items-center gap-1.5">
          <div className="flex flex-col gap-1">
            <div
              ref={zoneRef}
              tabIndex={0}
              autoFocus
              onKeyDown={handleKeyDown}
              onKeyUp={handleKeyUp}
              className={cn(
                "flex h-[34px] w-[220px] items-center gap-1 rounded-md border px-2 py-1 outline-none focus:ring-2 focus:ring-primary/30",
                conflict
                  ? "border-warning/70 bg-warning/5"
                  : "border-primary bg-background",
              )}
            >
              {sortedActiveKeys.length > 0 ? (
                sortedActiveKeys.map((k) => (
                  <kbd
                    key={k}
                    className="inline-flex min-w-[22px] items-center justify-center rounded-md border border-border bg-surface px-1.5 py-0.5 font-mono text-[11px] font-semibold text-foreground shadow-[0_1px_0_0] shadow-border"
                  >
                    {k}
                  </kbd>
                ))
              ) : (
                <span className="text-[12px] text-muted-foreground">{t("shortcuts.status_press_combo")}</span>
              )}
            </div>
            <div
              className={cn(
                "flex items-center gap-1 text-[11px]",
                conflict ? "text-warning" : "text-muted-foreground",
              )}
            >
              {conflict && <AlertTriangle className="h-3 w-3 shrink-0" />}
              <span className="truncate">
                {conflict ? statusText.replace("{label}", actionLabel(conflict, en)) : statusText}
              </span>
            </div>
          </div>
          <button
            onClick={() => commit()}
            disabled={!buffer}
            title={t("shortcuts.save")}
            className="rounded-md border border-border bg-surface p-1 text-success hover:border-success/60 disabled:opacity-40"
          >
            <Check className="h-3.5 w-3.5" />
          </button>
          <button
            onClick={cancel}
            title={t("shortcuts.cancel")}
            className="rounded-md border border-border bg-surface p-1 text-muted-foreground hover:border-border-strong hover:text-foreground"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      ) : (
        <div className="flex items-center gap-1.5">
          {combo ? (
            <ComboKbd combo={combo} />
          ) : (
            <span className="rounded-md border border-dashed border-border bg-surface/40 px-2 py-1 text-[11px] text-muted-foreground">
              {t("shortcuts.unbound")}
            </span>
          )}
          <button
            onClick={startCapture}
            title={t("shortcuts.rebind")}
            className="rounded-md border border-border bg-surface p-1 text-muted-foreground hover:border-primary/60 hover:text-primary"
          >
            <Pencil className="h-3.5 w-3.5" />
          </button>
          <button
            onClick={onReset}
            title={t("shortcuts.restore_default")}
            className="rounded-md border border-border bg-surface p-1 text-muted-foreground hover:border-primary/60 hover:text-primary"
          >
            <RotateCcw className="h-3.5 w-3.5" />
          </button>
          <button
            onClick={onClear}
            title={t("shortcuts.clear_binding")}
            className="rounded-md border border-border bg-surface p-1 text-muted-foreground hover:border-destructive/60 hover:text-destructive"
          >
            <Eraser className="h-3.5 w-3.5" />
          </button>
        </div>
      )}
    </div>
  );
}

function ComboKbd({ combo }: { combo: string }) {
  const parts = combo.split("+");
  return (
    <div className="flex items-center gap-0.5">
      {parts.map((p, i) => (
        <kbd
          key={i}
          className="inline-flex min-w-[22px] items-center justify-center rounded-md border border-border bg-background px-1.5 py-0.5 font-mono text-[11px] font-semibold text-foreground shadow-[0_1px_0_0] shadow-border"
        >
          {p}
        </kbd>
      ))}
    </div>
  );
}
