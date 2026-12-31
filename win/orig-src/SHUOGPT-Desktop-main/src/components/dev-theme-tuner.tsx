import { useEffect, useState, useCallback, useMemo } from "react";
import { Palette, X, Copy, RotateCcw, Save, Sparkles, Shuffle, Plus, Trash2, Monitor } from "lucide-react";
import { cn } from "@/lib/utils";
import { useAppStore } from "@/lib/app-store";
import { useI18n } from "@/lib/i18n";


/**
 * Dev-only color tuner. Mounts only when import.meta.env.DEV is true.
 * Adjust OKLCH L/C/H for any semantic token on both light (:root) and
 * dark (.dark) themes; changes apply live and persist in localStorage.
 * Includes background, foreground, primary, accent, secondary, muted,
 * border, ring, card, sidebar — plus curated presets and randomize.
 */

type Mode = "light" | "dark";
type OKLCH = { l: number; c: number; h: number };
type TokenMap = Record<string, OKLCH>;
type ThemeState = Record<Mode, TokenMap>;

const STORAGE_KEY = "shuo:dev-theme-tuner:v5";
const STORAGE_KEY_LEGACY = "shuo:dev-theme-tuner:v4";

// Token catalog. Each token is written to both `:root`/`.dark` scopes.
// `mirror` lists other CSS vars that should follow the same value (e.g. --ring follows --primary).
const TOKENS: {
  key: string;
  label: string;
  mirror?: string[];
  group: "surface" | "brand" | "state" | "chrome";
}[] = [
  { key: "background", label: "背景底色", group: "surface" },
  { key: "foreground", label: "前景文字", group: "surface" },
  { key: "surface", label: "卡片/浮层面", group: "surface", mirror: ["card", "popover"] },
  { key: "surface-2", label: "次层表面", group: "surface" },
  { key: "primary", label: "主品牌色", group: "brand", mirror: ["ring", "sidebar-primary", "sidebar-ring"] },
  { key: "accent", label: "强调点缀色", group: "brand" },
  { key: "secondary", label: "次要辅助色", group: "brand" },
  { key: "muted", label: "弱调背景", group: "chrome" },
  { key: "muted-foreground", label: "弱调文字", group: "chrome" },
  { key: "border", label: "边框分隔", group: "chrome" },
  { key: "border-strong", label: "边框加强", group: "chrome" },
  { key: "input", label: "输入框底", group: "chrome" },
  { key: "sidebar", label: "侧边栏", group: "chrome" },
  { key: "sidebar-accent", label: "侧栏选中底", group: "chrome" },
  { key: "sidebar-border", label: "侧栏边框", group: "chrome" },
  { key: "destructive", label: "危险/错误", group: "state" },
  { key: "success", label: "成功/通过", group: "state" },
  { key: "warning", label: "警告/提醒", group: "state" },
];

// Baselines — mirror the shipped palette in `src/styles.css` exactly,
// so the tuner opens on the same colors the app already renders.
const DEFAULTS: ThemeState = {
  light: {
    background: { l: 1.0, c: 0.047, h: 236.0 },
    foreground: { l: 0.125, c: 0.03, h: 119.0 },
    surface: { l: 1.0, c: 0.055, h: 256.0 },
    "surface-2": { l: 1.0, c: 0.061, h: 268.0 },
    primary: { l: 0.56, c: 0.121, h: 245.0 },
    accent: { l: 0.85, c: 0.16, h: 235.0 },
    secondary: { l: 0.83, c: 0.063, h: 222.0 },
    muted: { l: 0.955, c: 0.055, h: 256.0 },
    "muted-foreground": { l: 0.28, c: 0.044, h: 224.0 },
    border: { l: 0.715, c: 0.083, h: 217.0 },
    "border-strong": { l: 0.72, c: 0.195, h: 245.0 },
    input: { l: 1.0, c: 0.083, h: 245.0 },
    sidebar: { l: 1.0, c: 0.05, h: 202.0 },
    "sidebar-accent": { l: 1.0, c: 0.044, h: 283.0 },
    "sidebar-border": { l: 0.81, c: 0.083, h: 202.0 },
    destructive: { l: 0.725, c: 0.18, h: 18.0 },
    success: { l: 0.39, c: 0.077, h: 258.0 },
    warning: { l: 0.745, c: 0.4, h: 86.0 },
  },
  dark: {
    background: { l: 0.435, c: 0.027, h: 210.0 },
    foreground: { l: 1.0, c: 0.014, h: 260.0 },
    surface: { l: 0.46, c: 0.03, h: 210.0 },
    "surface-2": { l: 0.5, c: 0.033, h: 210.0 },
    primary: { l: 0.82, c: 0.066, h: 229.0 },
    accent: { l: 0.78, c: 0.11, h: 257.0 },
    secondary: { l: 0.54, c: 0.109, h: 210.0 },
    muted: { l: 0.57, c: 0.03, h: 210.0 },
    "muted-foreground": { l: 0.945, c: 0.011, h: 210.0 },
    border: { l: 0.57, c: 0.028, h: 203.0 },
    "border-strong": { l: 0.705, c: 0.083, h: 229.0 },
    input: { l: 0.54, c: 0.044, h: 224.0 },
    sidebar: { l: 0.43, c: 0.056, h: 210.0 },
    "sidebar-accent": { l: 0.49, c: 0.061, h: 210.0 },
    "sidebar-border": { l: 0.57, c: 0.028, h: 210.0 },
    destructive: { l: 0.86, c: 0.18, h: 20.0 },
    success: { l: 0.92, c: 0.126, h: 165.0 },
    warning: { l: 0.98, c: 0.126, h: 62.0 },
  },
};

// Hue anchors of DEFAULTS（浅色主色 / 强调；深色相对偏移保留）.
const ANCHOR_H = { primary: 245, accent: 235, neutral: 210 } as const;

// Curated presets — quickly reflavor the whole palette by hue-shifting the defaults.
// Optional `tune` overrides let a preset lock in its own signature L/C for either mode,
// so switching light/dark (including via system preference) preserves the identity.
type PresetTune = Partial<Record<string, Partial<OKLCH>>>;
type Preset = {
  id: string;
  name: string;
  tag: string;
  primaryH: number;
  accentH: number;
  neutralH: number;
  tuneLight?: PresetTune;
  tuneDark?: PresetTune;
};

const PRESETS: Preset[] = [
  // Anchored on ANCHOR_H so this preset reproduces the shipped default exactly.
  {
    id: "glacier",
    name: "冰川",
    tag: "深色冰川·默认",
    primaryH: 245,
    accentH: 235,
    neutralH: 210,
  },
  {
    id: "tiffany",
    name: "蒂芙尼",
    tag: "蒂芙尼青",
    primaryH: 186,
    accentH: 205,
    neutralH: 190,
  },
  {
    id: "ocean",
    name: "海洋",
    tag: "深海静默",
    primaryH: 235,
    accentH: 195,
    neutralH: 230,
  },
  {
    id: "celadon",
    name: "青瓷",
    tag: "青瓷冷釉",
    primaryH: 178,
    accentH: 200,
    neutralH: 185,
  },
  { id: "violet", name: "紫罗兰", tag: "夜色紫罗兰", primaryH: 305, accentH: 348, neutralH: 310 },
  { id: "cyber", name: "赛博", tag: "赛博霓虹", primaryH: 285, accentH: 175, neutralH: 270 },
  {
    id: "macaron",
    name: "马卡龙",
    tag: "马卡龙粉",
    primaryH: 348,
    accentH: 320,
    neutralH: 345,
  },
  {
    id: "sage",
    name: "鼠尾草",
    tag: "鼠尾草灰绿",
    primaryH: 152,
    accentH: 125,
    neutralH: 148,
  },
  {
    id: "kali",
    name: "Kali",
    tag: "Kali 龙焰",
    primaryH: 210,
    accentH: 15,
    neutralH: 220,
  },
  {
    id: "taro",
    name: "香芋",
    tag: "香芋马卡龙",
    primaryH: 312,
    accentH: 330,
    neutralH: 308,
  },
  {
    id: "arch",
    name: "Arch",
    tag: "Arch 冰蓝",
    primaryH: 200,
    accentH: 220,
    neutralH: 210,
  },
];

const wrapHue = (h: number) => ((h % 360) + 360) % 360;

function applyPreset(preset: Preset): ThemeState {
  const shift = (m: Mode): TokenMap => {
    const base = DEFAULTS[m];
    const tune = m === "dark" ? preset.tuneDark : preset.tuneLight;
    const out: TokenMap = {};
    for (const t of TOKENS) {
      const v = base[t.key];
      let h = v.h;
      if (t.key === "border-strong" || (t.key === "input" && m === "light")) {
        h = wrapHue(preset.primaryH + (v.h - ANCHOR_H.primary));
      } else if (t.key === "input" && m === "dark") {
        h = wrapHue(preset.neutralH + (v.h - ANCHOR_H.neutral));
      } else if (t.group === "brand") {
        const [target, anchor] =
          t.key === "accent"
            ? [preset.accentH, ANCHOR_H.accent]
            : t.key === "secondary"
              ? [preset.neutralH, ANCHOR_H.neutral]
              : [preset.primaryH, ANCHOR_H.primary];
        h = wrapHue(target + (v.h - anchor));
      } else if (t.group === "surface" || t.group === "chrome") {
        h = wrapHue(preset.neutralH + (v.h - ANCHOR_H.neutral));
      }
      const tuned = tune?.[t.key];
      out[t.key] = {
        l: tuned?.l ?? v.l,
        c: tuned?.c ?? v.c,
        h: tuned?.h ?? h,
      };
    }
    return out;
  };
  return { light: shift("light"), dark: shift("dark") };
}


function loadState(): ThemeState {
  if (typeof window === "undefined") return DEFAULTS;
  try {
    const raw =
      window.localStorage.getItem(STORAGE_KEY) ??
      window.localStorage.getItem(STORAGE_KEY_LEGACY);
    if (!raw) return DEFAULTS;
    const parsed = JSON.parse(raw);
    // Merge with defaults so newly-added tokens still render.
    const merged: ThemeState = {
      light: { ...DEFAULTS.light, ...(parsed.light ?? {}) },
      dark: { ...DEFAULTS.dark, ...(parsed.dark ?? {}) },
    };
    // 旧存档若 chroma 异常偏高会糊成一片青——只压表面/弱字，且保留用户色相与合理彩度上限
    for (const m of ["light", "dark"] as const) {
      const map = merged[m];
      if (map["surface-2"] && map["surface-2"].c > 0.14) {
        map["surface-2"] = { ...map["surface-2"], c: 0.09 };
      }
      if (map.muted && map.muted.c > 0.14) {
        map.muted = { ...map.muted, c: 0.1 };
      }
      if (map["muted-foreground"] && map["muted-foreground"].c > 0.12) {
        map["muted-foreground"] = { ...map["muted-foreground"], c: 0.08 };
      }
    }
    // 旧存档缺伴生色时，跟已调过的主色/侧栏同色相，避免继续卡紫色
    for (const m of ["light", "dark"] as const) {
      const side = merged[m].sidebar;
      const primary = merged[m].primary;
      const border = merged[m].border;
      const saved = parsed?.[m] ?? {};
      if (!saved["sidebar-accent"] && side) {
        const base = DEFAULTS[m]["sidebar-accent"];
        const sideDef = DEFAULTS[m].sidebar;
        merged[m]["sidebar-accent"] = {
          l: Math.max(0, Math.min(1, side.l + (base.l - sideDef.l))),
          c: base.c,
          h: side.h,
        };
      }
      if (!saved["sidebar-border"] && side && border) {
        merged[m]["sidebar-border"] = { ...border, h: side.h };
      }
      if (!saved["border-strong"] && primary && border) {
        const base = DEFAULTS[m]["border-strong"];
        merged[m]["border-strong"] = { ...base, h: primary.h };
      }
      if (!saved.input && primary) {
        const base = DEFAULTS[m].input;
        merged[m].input = { ...base, h: m === "dark" && side ? side.h : primary.h };
      }
    }
    return merged;
  } catch {
    return DEFAULTS;
  }
}

function toOklchStr({ l, c, h }: OKLCH): string {
  return `oklch(${l.toFixed(3)} ${c.toFixed(3)} ${h.toFixed(1)})`;
}

export type ThemeMods = { satMul: number; lightAdj: number };
export const DEFAULT_MODS: ThemeMods = { satMul: 1, lightAdj: 0 };
/** Floor so operators cannot accidentally wash the whole UI to greyscale. */
const MIN_SAT_MUL = 0.55;

function sanitizeMods(raw: Partial<ThemeMods> | null | undefined): ThemeMods {
  const sat = typeof raw?.satMul === "number" && Number.isFinite(raw.satMul) ? raw.satMul : 1;
  const light =
    typeof raw?.lightAdj === "number" && Number.isFinite(raw.lightAdj) ? raw.lightAdj : 0;
  return {
    satMul: Math.max(MIN_SAT_MUL, Math.min(2, sat)),
    lightAdj: Math.max(-0.15, Math.min(0.15, light)),
  };
}

/** True when stored palette looks washed-out / greyscale (common accident). */
function isDesaturatedState(state: ThemeState, mods: ThemeMods): boolean {
  if (mods.satMul < 0.65) return true;
  const sampleKeys = ["primary", "accent", "success", "warning", "destructive"] as const;
  let colored = 0;
  for (const mode of ["light", "dark"] as const) {
    for (const k of sampleKeys) {
      const v = state[mode][k];
      if (v && v.c * mods.satMul >= 0.04) colored++;
    }
  }
  return colored < 4;
}

/** Apply saturation multiplier and lightness offset to a token value.
 *  Foreground/text tokens are excluded from lightness adjustment to preserve contrast. */
function tweakToken(key: string, v: OKLCH, mods: ThemeMods): OKLCH {
  const isFg = key === "foreground" || key.endsWith("-foreground");
  const sat = Math.max(MIN_SAT_MUL, mods.satMul);
  // Brand / state colors keep a chroma floor so UI never looks pure B&W.
  const isBrand =
    key === "primary" ||
    key === "accent" ||
    key === "secondary" ||
    key === "destructive" ||
    key === "success" ||
    key === "warning";
  const baseC = isBrand ? Math.max(v.c, 0.06) : v.c;
  const c = Math.max(0, Math.min(0.4, baseC * sat));
  const l = isFg ? v.l : Math.max(0, Math.min(1, v.l + mods.lightAdj));
  return { l, c, h: v.h };
}

function companionDecls(map: TokenMap, mods: ThemeMods, mode: Mode): string[] {
  const primary = map.primary;
  const accent = map.accent;
  const fg = map.foreground;
  const bg = map.background;
  const border = map.border;
  const secondary = map.secondary;
  const destructive = map.destructive;
  const mutedFg = map["muted-foreground"];
  const sidebar = map.sidebar;
  if (!primary || !fg || !border || !bg) return [];

  const lines: string[] = [];
  const push = (name: string, v: OKLCH, tweakAs = name) => {
    lines.push(`  --${name}: ${toOklchStr(tweakToken(tweakAs, v, mods))};`);
  };

  // 对比字色：随主色色相，避免仍用旧紫前景
  push(
    "primary-foreground",
    mode === "light" ? { l: 0.99, c: 0.005, h: primary.h } : { l: 0.18, c: 0.05, h: primary.h },
  );
  push(
    "secondary-foreground",
    mode === "light"
      ? { l: 0.99, c: 0.005, h: secondary?.h ?? primary.h }
      : { l: 0.98, c: 0.02, h: secondary?.h ?? primary.h },
  );
  push("accent-foreground", { l: fg.l, c: Math.min(fg.c, 0.09), h: fg.h });
  push("destructive-foreground", {
    l: 0.99,
    c: 0.005,
    h: destructive?.h ?? 20,
  });
  push("card-foreground", fg);
  push("popover-foreground", fg);
  push("sidebar-foreground", fg);
  push("sidebar-accent-foreground", fg);

  push("text-strong", mode === "light" ? { l: 0.19, c: 0.087, h: fg.h } : { l: 0.98, c: 0.01, h: fg.h });
  push("text-subtle", mutedFg ?? { l: mode === "light" ? 0.625 : 0.75, c: 0.04, h: fg.h });
  push("text-faint", mode === "light" ? { l: 0.64, c: 0.085, h: fg.h } : { l: 0.6, c: 0.02, h: fg.h });
  push("placeholder", mutedFg ?? { l: mode === "light" ? 0.6 : 0.68, c: 0.04, h: fg.h });
  push("bg-disabled", { l: bg.l, c: Math.min(bg.c, 0.06), h: bg.h });

  // 装饰点缀原先写死青蓝，跟主色/强调色走
  const accentH = accent?.h ?? wrapHue(primary.h + 40);
  push("cyber-amber", { l: 0.68, c: 0.16, h: primary.h }, "primary");
  push("cyber-amber-dim", { l: 0.54, c: 0.14, h: primary.h }, "primary");
  push("cyber-emerald", { l: 0.78, c: 0.12, h: accentH }, "accent");
  push("cyber-emerald-dim", { l: 0.62, c: 0.14, h: accentH }, "accent");

  lines.push("  --border-resting: var(--border);");
  lines.push("  --border-hover: var(--border-strong);");
  if (sidebar) {
    // no-op: sidebar-border already in TOKENS when present
  }
  return lines;
}

function buildDecls(
  map: TokenMap,
  customs: Record<string, string>,
  mods: ThemeMods,
  mode: Mode,
): string {
  const lines: string[] = [];
  for (const t of TOKENS) {
    const v = map[t.key];
    if (!v) continue;
    const s = toOklchStr(tweakToken(t.key, v, mods));
    lines.push(`  --${t.key}: ${s};`);
    for (const m of t.mirror ?? []) lines.push(`  --${m}: ${s};`);
  }
  lines.push(...companionDecls(map, mods, mode));
  for (const [k, v] of Object.entries(customs)) {
    if (k.trim()) lines.push(`  --${k.trim()}: ${v};`);
  }
  return lines.join("\n");
}

function applyStyle(
  state: ThemeState,
  customs: { light: Record<string, string>; dark: Record<string, string> },
  mods: ThemeMods,
) {
  if (typeof document === "undefined") return;
  const id = "dev-theme-tuner-style";
  let tag = document.getElementById(id) as HTMLStyleElement | null;
  if (!tag) {
    tag = document.createElement("style");
    tag.id = id;
    document.head.appendChild(tag);
  }
  tag.textContent = `:root {\n${buildDecls(state.light, customs.light, mods, "light")}\n}\n.dark {\n${buildDecls(state.dark, customs.dark, mods, "dark")}\n}`;
}

function buildCssExport(
  state: ThemeState,
  customs: { light: Record<string, string>; dark: Record<string, string> },
  mods: ThemeMods,
): string {
  return `:root {\n${buildDecls(state.light, customs.light, mods, "light")}\n}\n\n.dark {\n${buildDecls(state.dark, customs.dark, mods, "dark")}\n}`;
}


function Slider({
  label,
  value,
  min,
  max,
  step,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  onChange: (v: number) => void;
}) {
  return (
    <label className="flex items-center gap-2 text-[11px] text-muted-foreground">
      <span className="w-3 font-mono uppercase">{label}</span>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(parseFloat(e.target.value))}
        className="flex-1 accent-primary"
      />
      <span className="w-11 text-right font-mono tabular-nums text-foreground">
        {value.toFixed(label === "H" ? 0 : 3)}
      </span>
    </label>
  );
}

function TokenRow({
  label,
  tokenKey,
  value,
  onChange,
  expanded,
  onToggle,
}: {
  label: string;
  tokenKey: string;
  value: OKLCH;
  onChange: (v: OKLCH) => void;
  expanded: boolean;
  onToggle: () => void;
}) {
  return (
    <div className="rounded-md border border-border/60 bg-background/60">
      <button
        type="button"
        onClick={onToggle}
        className="flex w-full items-center gap-2 px-2.5 py-1.5 text-left"
      >
        <span
          className="h-5 w-5 shrink-0 rounded border border-border/60"
          style={{ background: toOklchStr(value) }}
        />
        <div className="flex flex-1 items-baseline justify-between">
          <span className="text-xs font-semibold text-foreground">{label}</span>
          <span className="font-mono text-[10px] text-muted-foreground">--{tokenKey}</span>
        </div>
      </button>
      {expanded ? (
        <div className="flex flex-col gap-1 border-t border-border/60 px-2.5 py-2">
          <Slider label="L" min={0} max={1} step={0.005} value={value.l} onChange={(l) => onChange({ ...value, l })} />
          <Slider label="C" min={0} max={0.4} step={0.005} value={value.c} onChange={(c) => onChange({ ...value, c })} />
          <Slider label="H" min={0} max={360} step={1} value={value.h} onChange={(h) => onChange({ ...value, h })} />
        </div>
      ) : null}
    </div>
  );
}

export function DevThemeTuner({ variant = "floating" }: { variant?: "floating" | "inline" }) {
  // Available in preview & production so operators can retune the palette
  // without a dev build. State stays local to the browser via localStorage.
  return <DevThemeTunerInner variant={variant} />;
}

function DevThemeTunerInner({ variant }: { variant: "floating" | "inline" }) {
  const { t } = useI18n();
  const { theme: appTheme, setTheme: setAppTheme } = useAppStore();
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<Mode>(() =>
    typeof document !== "undefined" && document.documentElement.classList.contains("dark")
      ? "dark"
      : "light",
  );
  const [state, setState] = useState<ThemeState>(() => loadState());
  const [expanded, setExpanded] = useState<string | null>("primary");
  const [copied, setCopied] = useState(false);
  const [customs, setCustoms] = useState<{ light: Record<string, string>; dark: Record<string, string> }>(() => {
    try {
      const raw =
        window.localStorage.getItem(STORAGE_KEY + ":customs") ??
        window.localStorage.getItem(STORAGE_KEY_LEGACY + ":customs");
      if (raw) return JSON.parse(raw);
    } catch {}
    return { light: {}, dark: {} };
  });
  const [newCustomKey, setNewCustomKey] = useState("");
  const [newCustomVal, setNewCustomVal] = useState("");
  const [mods, setMods] = useState<ThemeMods>(() => {
    try {
      const raw =
        window.localStorage.getItem(STORAGE_KEY + ":mods") ??
        window.localStorage.getItem(STORAGE_KEY_LEGACY + ":mods");
      if (raw) return sanitizeMods(JSON.parse(raw) as Partial<ThemeMods>);
    } catch {}
    return DEFAULT_MODS;
  });

  // 不再自动「救回原厂」：以前 sat 稍低或重挂就会清空 localStorage，
  // 换页/刷新后颜色跳回粉紫默认。备份只靠用户点下载；定稿再写入 styles.css。

  useEffect(() => {
    applyStyle(state, customs, mods);
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
      window.localStorage.setItem(STORAGE_KEY + ":customs", JSON.stringify(customs));
      window.localStorage.setItem(STORAGE_KEY + ":mods", JSON.stringify(mods));
    } catch {}
  }, [state, customs, mods]);


  useEffect(() => {
    if (typeof document === "undefined") return;
    const el = document.documentElement;
    const obs = new MutationObserver(() => {
      setMode(el.classList.contains("dark") ? "dark" : "light");
    });
    obs.observe(el, { attributes: true, attributeFilter: ["class"] });
    return () => obs.disconnect();
  }, []);

  const updateToken = useCallback(
    (m: Mode, key: string, val: OKLCH) => {
      setState((prev) => {
        const nextMode = { ...prev[m], [key]: val };
        // 拖主色/侧栏时，连带伴生色相，避免半套新色半套旧紫
        if (key === "sidebar") {
          if (nextMode["sidebar-accent"]) {
            nextMode["sidebar-accent"] = { ...nextMode["sidebar-accent"], h: val.h };
          }
          if (nextMode["sidebar-border"]) {
            nextMode["sidebar-border"] = { ...nextMode["sidebar-border"], h: val.h };
          }
          if (m === "dark" && nextMode.input) {
            nextMode.input = { ...nextMode.input, h: val.h };
          }
        }
        if (key === "primary") {
          if (nextMode["border-strong"]) {
            nextMode["border-strong"] = { ...nextMode["border-strong"], h: val.h };
          }
          if (m === "light" && nextMode.input) {
            nextMode.input = { ...nextMode.input, h: val.h };
          }
        }
        if (key === "border" && nextMode["sidebar-border"] && nextMode.sidebar) {
          nextMode["sidebar-border"] = { ...val, h: nextMode.sidebar.h };
        }
        return { ...prev, [m]: nextMode };
      });
    },
    [],
  );

  const reset = () => {
    setState(DEFAULTS);
    setCustoms({ light: {}, dark: {} });
    setMods(DEFAULT_MODS);
    try {
      window.localStorage.removeItem(STORAGE_KEY);
      window.localStorage.removeItem(STORAGE_KEY_LEGACY);
      window.localStorage.removeItem(STORAGE_KEY + ":customs");
      window.localStorage.removeItem(STORAGE_KEY_LEGACY + ":customs");
      window.localStorage.removeItem(STORAGE_KEY + ":mods");
      window.localStorage.removeItem(STORAGE_KEY_LEGACY + ":mods");
      document.getElementById("dev-theme-tuner-style")?.remove();
      requestAnimationFrame(() => applyStyle(DEFAULTS, { light: {}, dark: {} }, DEFAULT_MODS));
    } catch {}
  };

  const usePreset = (p: Preset) => setState(applyPreset(p));

  const randomize = () => {
    const rnd = (min: number, max: number) => min + Math.random() * (max - min);
    const primaryH = rnd(0, 360);
    const accentH = (primaryH + rnd(30, 90)) % 360;
    const neutralH = primaryH;
    setState(applyPreset({ name: "Random", tag: "随机灵感", primaryH, accentH, neutralH }));
  };

  const downloadTextFile = (filename: string, text: string, mime: string) => {
    const blob = new Blob([text], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  const copyCss = async () => {
    const css = buildCssExport(state, customs, mods);
    try {
      await navigator.clipboard.writeText(css);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
      return;
    } catch {
      /* Cursor 内置浏览常拦剪贴板 → 改下载 */
    }
    try {
      downloadTextFile("theme-tokens.css", css, "text/css;charset=utf-8");
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      /* ignore */
    }
  };

  const saveJson = () => {
    downloadTextFile(
      "theme-tokens.json",
      JSON.stringify({ state, customs, mods }, null, 2),
      "application/json",
    );
  };

  const addCustom = () => {
    const k = newCustomKey.trim().replace(/^--/, "");
    const v = newCustomVal.trim();
    if (!k || !v) return;
    setCustoms((prev) => ({ ...prev, [mode]: { ...prev[mode], [k]: v } }));
    setNewCustomKey("");
    setNewCustomVal("");
  };

  const removeCustom = (k: string) => {
    setCustoms((prev) => {
      const next = { ...prev[mode] };
      delete next[k];
      return { ...prev, [mode]: next };
    });
  };

  const groups = useMemo(() => {
    const by: Record<string, typeof TOKENS> = { surface: [], brand: [], chrome: [], state: [] };
    for (const t of TOKENS) by[t.group].push(t);
    return by;
  }, []);

  const groupNames: Record<(typeof TOKENS)[number]["group"], string> = {
    surface: t("tuner.g.surface", "界面底色"),
    brand: t("tuner.g.brand", "品牌色"),
    chrome: t("tuner.g.chrome", "装饰色"),
    state: t("tuner.g.state", "状态色"),
  };

  if (!open) {
    return variant === "inline" ? (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="inline-flex items-center gap-1.5 rounded-md border border-border bg-surface px-2 py-1.5 text-[12px] font-medium hover:border-primary/60 hover:text-primary"
        title={t("ui.theme_tuner_title", "开发 · 主题调色台")}
        aria-label={t("ui.theme_tuner_aria", "打开主题调色台")}
      >
        <Palette className="h-3.5 w-3.5 text-primary" />
        <span className="hidden sm:inline">{t("ui.theme_tuner", "调色")}</span>
      </button>
    ) : (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="fixed bottom-[4.75rem] left-3 z-[60] flex h-9 w-9 items-center justify-center rounded-full border border-border/70 bg-background/80 text-foreground shadow-lg backdrop-blur transition hover:bg-primary hover:text-primary-foreground lg:bottom-4 lg:left-4 lg:h-10 lg:w-10"
        title={t("ui.theme_tuner_title", "开发 · 主题调色台")}
        aria-label={t("ui.theme_tuner_aria", "打开主题调色台")}
      >
        <Palette className="h-4 w-4" />
      </button>
    );
  }

  const cur = state[mode];
  const curCustoms = customs[mode];

  return (
    <div
      className={cn(
        "fixed z-[60] flex max-h-[85vh] w-[340px] flex-col rounded-xl border border-border/70 bg-background/95 shadow-2xl backdrop-blur",
        variant === "inline" ? "right-4 top-16" : "left-4 bottom-4",
      )}
    >
      <div className="flex items-center justify-between border-b border-border/60 p-3">
        <div className="flex items-center gap-2">
          <Palette className="h-4 w-4 text-primary" />
          <span className="text-sm font-semibold text-foreground">{t("tuner.title", "主题调色台")}</span>
          <span className="rounded bg-muted px-1.5 py-0.5 text-[10px] font-mono uppercase text-muted-foreground">
            {t("tuner.dev", "开发")}
          </span>
        </div>
        <button
          type="button"
          onClick={() => setOpen(false)}
          className="rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
          aria-label={t("tuner.close", "关闭")}
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Signature presets — hero strip */}
      <div className="border-b border-border/60 bg-gradient-to-br from-primary/[0.06] via-transparent to-accent/[0.06] px-3 pt-3 pb-2">
        <div className="mb-2 flex items-center justify-between">
          <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
            <Sparkles className="h-3 w-3 text-primary" />
            {t("tuner.pick_sig", "选一个属于你的签名色")}
          </div>
          <span className="text-[9px] font-mono uppercase tracking-wider text-muted-foreground/70">
            {t("tuner.sig_presets", "签名预设")}
          </span>
        </div>
        <div className="-mx-1 flex snap-x snap-mandatory gap-1.5 overflow-x-auto px-1 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {PRESETS.map((p) => {
            const active = Math.abs(((cur.primary?.h ?? 0) - p.primaryH + 540) % 360 - 180) < 4;
            const c1 = `oklch(0.62 0.19 ${p.primaryH})`;
            const c2 = `oklch(0.70 0.16 ${p.accentH})`;
            const c3 = `oklch(0.55 0.05 ${p.neutralH})`;
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => usePreset(p)}
                className={`group relative flex min-w-[104px] shrink-0 snap-start flex-col gap-1.5 rounded-lg border p-2 text-left transition ${
                  active
                    ? "border-primary/60 bg-primary/5 shadow-[0_0_0_1px_var(--primary),0_8px_24px_-12px_var(--primary)]"
                    : "border-border/60 bg-background/60 hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-md"
                }`}
              >
                <div className="flex h-6 overflow-hidden rounded-md ring-1 ring-black/5">
                  <span className="flex-1" style={{ background: c1 }} />
                  <span className="flex-1" style={{ background: c2 }} />
                  <span className="flex-1" style={{ background: c3 }} />
                </div>
                <div className="flex items-baseline justify-between gap-1">
                  <span className="text-[11px] font-semibold text-foreground">{t(`tuner.p.${p.id}`, p.name)}</span>
                  {active && (
                    <span className="rounded-sm bg-primary px-1 py-px text-[8px] font-bold uppercase leading-none tracking-wider text-primary-foreground">
                      {t("tuner.sig", "签名")}
                    </span>
                  )}
                </div>
                <span className="text-[9.5px] leading-tight text-muted-foreground">{t(`tuner.p.${p.id}_tag`, p.tag)}</span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="flex items-center gap-2 border-b border-border/60 px-3 py-2">
        <span className="shrink-0 text-[12px] font-semibold text-foreground">{t("tuner.theme", "主题")}</span>
        <div className="inline-flex rounded-md border border-border/60 p-0.5 text-xs">
          {(["light", "dark"] as Mode[]).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => {
                setMode(m);
                setAppTheme(m);
              }}
              className={`rounded px-2.5 py-1 font-medium transition ${
                mode === m ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground"
              }`}
            >
              {m === "light" ? t("tuner.light", "浅色") : t("tuner.dark", "深色")}
            </button>
          ))}
        </div>
        <button
          type="button"
          onClick={() => setAppTheme(appTheme === "system" ? (mode as "light" | "dark") : "system")}
          className={cn(
            "flex items-center gap-1 rounded-md border px-2 py-1 text-[11px] font-medium transition",
            appTheme === "system"
              ? "border-primary/60 bg-primary/10 text-primary"
              : "border-border/60 text-muted-foreground hover:text-foreground",
          )}
          title={t("tuner.system_title", "启用后随操作系统深色/浅色偏好自动切换，当前预设会在两种模式下保留")}
        >
          <Monitor className="h-3 w-3" />
          {appTheme === "system" ? t("tuner.system_on", "跟随系统 · 开") : t("tuner.system", "跟随系统")}
        </button>
        <button
          type="button"
          onClick={randomize}
          className="ml-auto flex items-center gap-1 rounded-md border border-border/60 px-2 py-1 text-[11px] font-medium text-foreground hover:bg-muted"
          title={t("tuner.inspire_title", "随机生成一套配色")}
        >
          <Shuffle className="h-3 w-3" /> {t("tuner.inspire", "灵感")}
        </button>
      </div>

      <div className="border-b border-border/50 bg-muted/25 px-3 py-2 text-[10.5px] leading-snug text-muted-foreground">
        {t("tuner.persist_hint")}
      </div>

      {/* Global intensity — saturation multiplier + lightness offset applied on top of the picked theme. */}
      <div className="border-b border-border/60 bg-muted/20 px-3 py-2.5">
        <div className="mb-1.5 flex items-center justify-between">
          <span className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
            {t("tuner.intensity", "整体强度")}
          </span>
          <button
            type="button"
            onClick={reset}
            className="inline-flex items-center gap-1 rounded-md border border-primary/40 bg-primary/10 px-2 py-0.5 text-[10px] font-semibold text-primary transition hover:bg-primary/15"
            title={t("tuner.restore_title", "清除本地自定义配色，恢复仓库默认（冰川）")}
          >
            <RotateCcw className="h-3 w-3" />
            {t("tuner.restore", "恢复默认")}
          </button>
        </div>
        <div className="flex flex-col gap-1">
          <label className="flex items-center gap-2 text-[11px] text-muted-foreground">
            <span className="w-10 shrink-0">{t("tuner.sat", "饱和度")}</span>
            <input
              type="range"
              min={MIN_SAT_MUL}
              max={1.6}
              step={0.02}
              value={mods.satMul}
              onChange={(e) =>
                setMods((m) => sanitizeMods({ ...m, satMul: parseFloat(e.target.value) }))
              }
              className="flex-1 accent-primary"
            />
            <span className="w-11 text-right font-mono tabular-nums text-foreground">
              {Math.round(mods.satMul * 100)}%
            </span>
          </label>
          <label className="flex items-center gap-2 text-[11px] text-muted-foreground">
            <span className="w-10 shrink-0">{t("tuner.lightness", "明度")}</span>
            <input
              type="range"
              min={-0.12}
              max={0.12}
              step={0.005}
              value={mods.lightAdj}
              onChange={(e) => setMods((m) => ({ ...m, lightAdj: parseFloat(e.target.value) }))}
              className="flex-1 accent-primary"
            />
            <span className="w-11 text-right font-mono tabular-nums text-foreground">
              {mods.lightAdj > 0 ? "+" : ""}
              {mods.lightAdj.toFixed(3)}
            </span>
          </label>
        </div>
        <div className="mt-1.5 flex flex-wrap gap-1">
          {[
            { labelKey: "tuner.pale", satMul: 0.7, lightAdj: 0.03 },
            { labelKey: "tuner.std", satMul: 1, lightAdj: 0 },
            { labelKey: "tuner.bright", satMul: 1.25, lightAdj: 0 },
            { labelKey: "tuner.rich", satMul: 1.45, lightAdj: -0.02 },
          ].map((p) => (
            <button
              key={p.labelKey}
              type="button"
              onClick={() => setMods({ satMul: p.satMul, lightAdj: p.lightAdj })}
              className="rounded-md border border-border/60 bg-background px-2 py-0.5 text-[10px] font-medium text-foreground hover:border-primary/50 hover:text-primary"
            >
              {t(p.labelKey)}
            </button>
          ))}
        </div>
      </div>





      {/* Tokens */}
      <div className="flex-1 overflow-y-auto p-3">
        {(["surface", "brand", "chrome", "state"] as const).map((g) => (
          <div key={g} className="mb-3 last:mb-0">
            <div className="mb-1.5 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">{groupNames[g]}</div>
            <div className="flex flex-col gap-1.5">
              {groups[g].map((tok) => (
                <TokenRow
                  key={tok.key}
                  label={t(`tuner.tok.${tok.key}`, tok.label)}
                  tokenKey={tok.key}
                  value={cur[tok.key] ?? DEFAULTS[mode][tok.key]}
                  onChange={(v) => updateToken(mode, tok.key, v)}
                  expanded={expanded === tok.key}
                  onToggle={() => setExpanded(expanded === tok.key ? null : tok.key)}
                />
              ))}
            </div>
          </div>
        ))}

        {/* Custom vars */}
        <div className="mb-3">
          <div className="mb-1.5 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
            {t("tuner.custom_vars", "自定义变量（{mode}）").replace(
              "{mode}",
              mode === "light" ? t("tuner.light", "浅色") : t("tuner.dark", "深色"),
            )}
          </div>
          <div className="flex flex-col gap-1">
            {Object.entries(curCustoms).map(([k, v]) => (
              <div key={k} className="flex items-center gap-1.5 rounded-md border border-border/60 bg-background/60 px-2 py-1">
                <span className="h-4 w-4 shrink-0 rounded border border-border/60" style={{ background: v }} />
                <span className="flex-1 truncate font-mono text-[10px] text-foreground">--{k}</span>
                <span className="truncate font-mono text-[10px] text-muted-foreground" title={v}>{v}</span>
                <button
                  type="button"
                  onClick={() => removeCustom(k)}
                  className="rounded p-0.5 text-muted-foreground hover:bg-muted hover:text-destructive"
                  aria-label={t("tuner.remove", "移除")}
                >
                  <Trash2 className="h-3 w-3" />
                </button>
              </div>
            ))}
            <div className="flex items-center gap-1">
              <input
                value={newCustomKey}
                onChange={(e) => setNewCustomKey(e.target.value)}
                placeholder={t("tuner.ph_var", "变量名")}
                className="w-24 rounded border border-border/60 bg-background px-1.5 py-1 font-mono text-[10px] text-foreground outline-none focus:border-primary"
              />
              <input
                value={newCustomVal}
                onChange={(e) => setNewCustomVal(e.target.value)}
                placeholder={t("tuner.ph_color", "颜色值：oklch(...) / #hex / rgb(...)")}
                className="flex-1 rounded border border-border/60 bg-background px-1.5 py-1 font-mono text-[10px] text-foreground outline-none focus:border-primary"
              />
              <button
                type="button"
                onClick={addCustom}
                className="rounded border border-border/60 bg-background p-1 text-foreground hover:bg-primary hover:text-primary-foreground"
                aria-label={t("tuner.add", "添加")}
              >
                <Plus className="h-3 w-3" />
              </button>
            </div>
          </div>
        </div>
      </div>

      <div className="flex items-center gap-1.5 border-t border-border/60 p-3">
        <button
          type="button"
          onClick={copyCss}
          className="flex flex-1 items-center justify-center gap-1.5 rounded-md border border-border/60 bg-background px-2 py-1.5 text-xs font-medium text-foreground transition hover:bg-primary hover:text-primary-foreground"
        >
          <Copy className="h-3.5 w-3.5" />
          {copied ? t("tuner.copied", "已复制/已下载") : t("tuner.copy_css", "复制 CSS")}
        </button>
        <button
          type="button"
          onClick={saveJson}
          className="flex items-center justify-center gap-1.5 rounded-md border border-border/60 bg-background px-2 py-1.5 text-xs font-medium text-foreground transition hover:bg-muted"
          title={t("tuner.download", "下载配置（theme-tokens.json）·含强度")}
        >
          <Save className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onClick={reset}
          className="flex items-center justify-center gap-1.5 rounded-md border border-border/60 bg-background px-2 py-1.5 text-xs font-medium text-muted-foreground transition hover:bg-muted hover:text-foreground"
          title={t("tuner.reset", "重置为默认")}
        >
          <RotateCcw className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
}
