import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { useNavigate } from "@tanstack/react-router";

/**
 * 全局快捷键系统
 * - 导航类快捷键在此处理并路由
 * - UI 类通过 window CustomEvent `mgpt:shortcut` 广播，组件自行订阅
 * - 用户可在设置里重绑定，存于 localStorage
 */

export type ShortcutCategory = "navigation" | "ui" | "bridge";

export type ShortcutAction = {
  id: string;
  label: string;
  /** English label; settings table uses this when UI locale is en */
  labelEn?: string;
  description: string;
  descriptionEn?: string;
  category: ShortcutCategory;
  defaultCombo: string; // e.g. "Alt+T"
  /** navigation 类的目标路径；ui / bridge 类留空 */
  path?: string;
  /** 可选 hash，配合 path 落到页内锚点（如设置里的快捷键表） */
  hash?: string;
  /** 只在当前页有效（不由全局监听器分发） */
  scoped?: boolean;
};

export const SHORTCUT_ACTIONS: ShortcutAction[] = [
  // Navigation
  { id: "nav.home",       label: "首页",   labelEn: "Home",          description: "回到产品首页",        descriptionEn: "Back to the homepage",          category: "navigation", defaultCombo: "Alt+H", path: "/" },
  { id: "nav.translate",  label: "翻译编辑器",       labelEn: "Translation editor",  description: "打开双栏翻译",    descriptionEn: "Open the two-pane translator",    category: "navigation", defaultCombo: "Alt+T", path: "/translate" },
  { id: "nav.chat",       label: "AI 对话",         labelEn: "AI Chat",             description: "打开 AI 实验室",         descriptionEn: "Open the AI Lab",         category: "navigation", defaultCombo: "Alt+C", path: "/ai" },
  { id: "nav.bridge",     label: "真实桥接",         labelEn: "Real Bridge",         description: "打开真实桥接",           descriptionEn: "Open Real Bridge",           category: "navigation", defaultCombo: "Alt+B", path: "/bridge" },
  { id: "nav.apps",       label: "软件接入",         labelEn: "Connected apps",      description: "查看已接入的软件",       descriptionEn: "View connected apps",       category: "navigation", defaultCombo: "Alt+A", path: "/apps" },
  { id: "nav.personas",   label: "人设管理",         labelEn: "Personas",            description: "管理人设与话术",         descriptionEn: "Manage personas and scripts",         category: "navigation", defaultCombo: "Alt+N", path: "/personas" },
  { id: "nav.plans",      label: "会员套餐",         labelEn: "Plans",               description: "价格与充值",             descriptionEn: "Pricing and top-ups",             category: "navigation", defaultCombo: "Alt+M", path: "/plans" },
  { id: "nav.history",    label: "翻译历史",         labelEn: "Translation history", description: "查看历史记录",           descriptionEn: "View past records",           category: "navigation", defaultCombo: "Alt+Y", path: "/history" },
  { id: "nav.settings",   label: "设置",             labelEn: "Settings",            description: "打开设置页面",           descriptionEn: "Open the settings page",           category: "navigation", defaultCombo: "Alt+,", path: "/settings" },
  { id: "nav.contact",    label: "号码底库",         labelEn: "Contact DB",         description: "打开企业号码底库",           descriptionEn: "Open the contact number archive",     category: "navigation", defaultCombo: "Alt+U", path: "/contact" },
  { id: "nav.ailab",      label: "AI 实验室",        labelEn: "AI Lab",             description: "打开 AI 实验室",             descriptionEn: "Open the AI Lab",                     category: "navigation", defaultCombo: "Alt+L", path: "/ai-lab" },
  { id: "nav.voicelab",   label: "语音克隆",         labelEn: "Voice cloning",      description: "打开语音克隆实验室",         descriptionEn: "Open the voice cloning lab",          category: "navigation", defaultCombo: "Alt+R", path: "/voice-lab" },
  { id: "nav.medialab",   label: "影像换脸",         labelEn: "Face swap",          description: "打开影像换脸实验室",         descriptionEn: "Open the face-swap media lab",        category: "navigation", defaultCombo: "Alt+X", path: "/media-lab" },

  // UI (broadcast via CustomEvent)
  { id: "ui.openShortcuts", label: "打开快捷键设置", labelEn: "Open shortcut settings", description: "建议先设这一条，设完可随时回来", descriptionEn: "Set this first; you can return to this table anytime", category: "ui", defaultCombo: "Alt+.", path: "/settings", hash: "shortcuts" },
  { id: "ui.support",     label: "客服 / 充值抽屉",   labelEn: "Support / top-up drawer", description: "打开统一支持抽屉",       descriptionEn: "Open the unified support drawer",       category: "ui", defaultCombo: "Alt+K" },
  { id: "ui.help",        label: "快捷键帮助",       labelEn: "Shortcut help",           description: "显示当前页快捷键面板",   descriptionEn: "Show the shortcut panel for this page",   category: "ui", defaultCombo: "Alt+/" },

  // Bridge scoped（真实桥接页内快捷键，仅展示）
  { id: "bridge.togglecontacts", label: "切换联系人栏", labelEn: "Toggle contacts panel", description: "折叠 / 展开左侧联系人",   descriptionEn: "Collapse / expand the left contacts panel",   category: "bridge", defaultCombo: "Alt+1", scoped: true },
  { id: "bridge.focuscomposer",  label: "聚焦输入框",   labelEn: "Focus composer",         description: "跳到消息输入框",         descriptionEn: "Jump to the message composer",         category: "bridge", defaultCombo: "Alt+2", scoped: true },
  { id: "bridge.togglerail",     label: "切换设置栏",   labelEn: "Toggle settings rail",   description: "折叠 / 展开右侧设置",     descriptionEn: "Collapse / expand the right settings rail",     category: "bridge", defaultCombo: "Alt+3", scoped: true },
  { id: "bridge.preview",        label: "发送前预览",   labelEn: "Preview before sending", description: "在气泡里预览翻译结果",   descriptionEn: "Preview the translated result in the bubble",   category: "bridge", defaultCombo: "Alt+P", scoped: true },
  { id: "bridge.send",           label: "发送消息",     labelEn: "Send message",           description: "发送当前草稿",           descriptionEn: "Send the current draft",           category: "bridge", defaultCombo: "Alt+Enter", scoped: true },
  { id: "bridge.simulate",       label: "模拟收到消息", labelEn: "Simulate incoming message", description: "调试用，模拟对方发来消息", descriptionEn: "Debug tool: simulate an incoming message", category: "bridge", defaultCombo: "Alt+I", scoped: true },
  { id: "bridge.toggleorig",     label: "显示原文",     labelEn: "Show original text",     description: "切换气泡是否显示原文",   descriptionEn: "Toggle whether the bubble shows the original text",   category: "bridge", defaultCombo: "Alt+O", scoped: true },
];

const STORE_KEY = "mgpt.shortcuts.v1";

type Bindings = Record<string, string>;

function loadBindings(): Bindings {
  if (typeof localStorage === "undefined") return {};
  try {
    return JSON.parse(localStorage.getItem(STORE_KEY) || "{}");
  } catch {
    return {};
  }
}

/** normalize a KeyboardEvent → "Alt+Shift+K" style */
export function comboFromEvent(e: KeyboardEvent): string {
  const parts: string[] = [];
  if (e.ctrlKey) parts.push("Ctrl");
  if (e.altKey) parts.push("Alt");
  if (e.shiftKey) parts.push("Shift");
  if (e.metaKey) parts.push("Meta");
  const k = e.key;
  if (!k || ["Control", "Alt", "Shift", "Meta"].includes(k)) return "";
  const key =
    k === " " ? "Space" :
    k.length === 1 ? k.toUpperCase() :
    k;
  parts.push(key);
  return parts.join("+");
}

function normalizeCombo(combo: string): string {
  // canonical order: Ctrl, Alt, Shift, Meta, KEY
  const set = new Set(
    combo.split("+").map((s) => s.trim()).filter(Boolean).map((s) => {
      const lc = s.toLowerCase();
      if (lc === "control" || lc === "ctrl") return "Ctrl";
      if (lc === "option" || lc === "alt") return "Alt";
      if (lc === "shift") return "Shift";
      if (lc === "cmd" || lc === "command" || lc === "meta") return "Meta";
      if (lc === "enter" || lc === "return") return "Enter";
      if (lc === "space") return "Space";
      if (lc === "esc" || lc === "escape") return "Escape";
      if (s.length === 1) return s.toUpperCase();
      return s;
    }),
  );
  const key = [...set].find((s) => !["Ctrl", "Alt", "Shift", "Meta"].includes(s)) || "";
  const mods = ["Ctrl", "Alt", "Shift", "Meta"].filter((m) => set.has(m));
  return [...mods, key].filter(Boolean).join("+");
}

type Ctx = {
  bindings: Bindings;
  getCombo: (id: string) => string;
  setCombo: (id: string, combo: string) => void;
  resetCombo: (id: string) => void;
  clearCombo: (id: string) => void;
  resetAll: () => void;
  actions: ShortcutAction[];
  /** find action colliding with a combo, excluding one id */
  findConflict: (combo: string, excludeId?: string) => ShortcutAction | undefined;
};

const ShortcutsContext = createContext<Ctx | null>(null);

export function ShortcutsProvider({ children }: { children: ReactNode }) {
  const navigate = useNavigate();
  const [bindings, setBindings] = useState<Bindings>(loadBindings);

  useEffect(() => {
    try { localStorage.setItem(STORE_KEY, JSON.stringify(bindings)); } catch {}
  }, [bindings]);

  const getCombo = (id: string) => {
    const a = SHORTCUT_ACTIONS.find((x) => x.id === id);
    if (!a) return "";
    return bindings[id] ?? a.defaultCombo;
  };

  const setCombo = (id: string, combo: string) => {
    setBindings((prev) => ({ ...prev, [id]: normalizeCombo(combo) }));
  };
  const resetCombo = (id: string) => {
    setBindings((prev) => {
      const next = { ...prev };
      delete next[id];
      return next;
    });
  };
  const clearCombo = (id: string) => {
    setBindings((prev) => ({ ...prev, [id]: "" }));
  };
  const resetAll = () => setBindings({});

  const findConflict = (combo: string, excludeId?: string) => {
    const target = normalizeCombo(combo);
    return SHORTCUT_ACTIONS.find(
      (a) => a.id !== excludeId && getCombo(a.id) === target,
    );
  };

  // Global listener — only fires when not typing in inputs (unless combo has Alt/Ctrl/Meta)
  useEffect(() => {
    const isTypingTarget = (el: EventTarget | null) => {
      if (!(el instanceof HTMLElement)) return false;
      const tag = el.tagName;
      return tag === "INPUT" || tag === "TEXTAREA" || el.isContentEditable;
    };

    const onKey = (e: KeyboardEvent) => {
      const combo = comboFromEvent(e);
      if (!combo) return;

      // Only match global (non-scoped) actions here; Bridge handles its own scoped ones
      const hasModifier = e.altKey || e.ctrlKey || e.metaKey;
      if (!hasModifier) return;
      if (isTypingTarget(e.target) && !e.altKey && !e.ctrlKey && !e.metaKey) return;

      for (const a of SHORTCUT_ACTIONS) {
        if (a.scoped) continue;
        if (getCombo(a.id) !== combo) continue;
        e.preventDefault();
        if (a.path) {
          if (a.hash) navigate({ to: a.path, hash: a.hash });
          else navigate({ to: a.path });
        }
        if (a.category !== "navigation" || a.hash) {
          window.dispatchEvent(new CustomEvent("mgpt:shortcut", { detail: { id: a.id } }));
        }
        return;
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bindings]);

  const value = useMemo<Ctx>(
    () => ({ bindings, getCombo, setCombo, resetCombo, clearCombo, resetAll, actions: SHORTCUT_ACTIONS, findConflict }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [bindings],
  );

  return <ShortcutsContext.Provider value={value}>{children}</ShortcutsContext.Provider>;
}

export function useShortcuts() {
  const ctx = useContext(ShortcutsContext);
  if (!ctx) throw new Error("useShortcuts must be used inside <ShortcutsProvider>");
  return ctx;
}

/** subscribe to a specific action id via CustomEvent */
export function useShortcutEvent(id: string, handler: () => void) {
  useEffect(() => {
    const onEvt = (e: Event) => {
      const detail = (e as CustomEvent).detail as { id?: string } | undefined;
      if (detail?.id === id) handler();
    };
    window.addEventListener("mgpt:shortcut", onEvt);
    return () => window.removeEventListener("mgpt:shortcut", onEvt);
  }, [id, handler]);
}
