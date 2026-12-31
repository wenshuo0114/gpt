import { createFileRoute, Link } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Send,
  Languages,
  ShieldCheck,
  Wifi,
  Sparkles,
  Search,
  MoreHorizontal,
  Loader2,
  Eye,
  EyeOff,
  RefreshCcw,
  MessageSquare,
  PanelLeftClose,
  PanelLeftOpen,
  PanelRightClose,
  PanelRightOpen,
  Plus,
  Unplug,
  History as HistoryIcon,
  X,
  Keyboard,
  FileSearch,
  GripVertical,
  Copy,
  Check,
  RotateCcw,
  UserSquare2,
  ClipboardList,
  Bot,
  MessageSquareQuote,
  Settings2,
  ChevronDown,
} from "lucide-react";
import { AppShell } from "@/components/app-shell";
import { DraggablePanel } from "@/components/draggable-panel";
import { LanguagePicker } from "@/components/language-picker";
import { PlatformIcon, PlatformBadge } from "@/components/platform-icon";
import { useI18n } from "@/lib/i18n";
import { useAppStore } from "@/lib/app-store";
import { LANGUAGES } from "@/lib/languages";
import { api, type PersonaDto } from "@/lib/api-client";
import { apiTranslate } from "@/lib/mock-api";
import { useToast } from "@/components/toast";
import { cn } from "@/lib/utils";
import { randomId } from "@/lib/id";
import {
  loadAccounts,
  saveAccounts,
  loadAudit,
  appendAudit,
  PLATFORM_META as ACC_PLATFORM_META,
  type ConnectedAccount,
  type AuditEntry,
} from "@/lib/connected-accounts";
import {
  loadBridgePersonas,
  loadBridgePersonaId,
  saveBridgePersonaId,
  loadBridgeAutoReply,
  saveBridgeAutoReply,
  type BridgePersona,
} from "@/lib/bridge-persona";


function fill(template: string, vars: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (_, k: string) =>
    vars[k] != null ? String(vars[k]) : `{${k}}`,
  );
}

/** Single-line composer; migrate the old 140px default stored in localStorage. */
const COMPOSER_H_DEFAULT = 42;
const COMPOSER_H_LEGACY = 140;
const COMPOSER_H_MIN = 40;
const COMPOSER_H_MAX = 220;

function readComposerH(): number {
  if (typeof localStorage === "undefined") return COMPOSER_H_DEFAULT;
  const raw = Number(localStorage.getItem("mgpt.bridge.composerH"));
  if (!Number.isFinite(raw) || raw === COMPOSER_H_LEGACY) return COMPOSER_H_DEFAULT;
  return clampInt(raw, COMPOSER_H_MIN, COMPOSER_H_MAX);
}

export const Route = createFileRoute("/bridge")({
  component: BridgePage,
  head: () => ({
    meta: [
      { title: "Real Bridge · SHUOGPT" },
      { name: "robots", content: "noindex,nofollow" },
      {
        name: "description",
        content:
          "Official in-app chat window with real-time bidirectional translation.",
      },
    ],
  }),
});

// ---------- Types --------------------------------------------------------

type Platform = "whatsapp" | "telegram" | "discord" | "line" | "wechat" | "signal" | "messenger";

interface Contact {
  id: string;
  name: string;
  platform: Platform;
  handle: string;
  /** Language the contact writes in (what we need to translate FROM on incoming, and TO on outgoing). */
  lang: string;
  online: boolean;
  avatarColor: string;
  seed: string[]; // sample messages in their language (to demo incoming stream)
}

const CONTACT_NOTES_KEY = "mgpt.bridge.contactNotes.v1";

function loadContactNotes(): Record<string, string> {
  if (typeof localStorage === "undefined") return {};
  try {
    return JSON.parse(localStorage.getItem(CONTACT_NOTES_KEY) || "{}") || {};
  } catch {
    return {};
  }
}

function saveContactNotes(map: Record<string, string>) {
  if (typeof localStorage === "undefined") return;
  localStorage.setItem(CONTACT_NOTES_KEY, JSON.stringify(map));
}

interface Bubble {
  id: string;
  side: "in" | "out";
  /** Original text as sent/received on the platform */
  original: string;
  /** Auto-translated text shown to me (in→my lang) or that the other side received (out→their lang) */
  translated: string;
  origLang: string;
  targetLang: string;
  at: number;
  status: "sending" | "translating" | "delivered" | "failed";
  showOriginal: boolean;
  retry?: () => void;
}

const PLATFORM_META: Record<Platform, { label: string; tint: string; mark: string }> = {
  whatsapp: { label: "WhatsApp", tint: "text-success", mark: "bg-[#25D366] text-white" },
  telegram: { label: "Telegram", tint: "text-primary", mark: "bg-[#229ED9] text-white" },
  discord: { label: "Discord", tint: "text-primary", mark: "bg-[#5865F2] text-white" },
  line: { label: "LINE", tint: "text-success", mark: "bg-[#00B900] text-white" },
  wechat: { label: "WeChat", tint: "text-success", mark: "bg-[#07C160] text-white" },
  signal: { label: "Signal", tint: "text-primary", mark: "bg-[#3A76F0] text-white" },
  messenger: { label: "Messenger", tint: "text-primary", mark: "bg-[#0084FF] text-white" },
};

/** `label` is `""` for the "all" entry — display text comes from `t("chat.platform_all")` at render time. */
const PLATFORM_RAIL: { id: "all" | Platform; label: string }[] = [
  { id: "all", label: "" },
  ...(Object.keys(PLATFORM_META) as Platform[]).map((id) => ({
    id,
    label: PLATFORM_META[id].label,
  })),
];

const CONTACTS: Contact[] = [
  {
    id: "c1",
    name: "Hiroshi Tanaka",
    platform: "line",
    handle: "@hiroshi_t",
    lang: "ja",
    online: true,
    avatarColor: "from-destructive/40 to-warning/40",
    seed: [
      "こんにちは、新しいサンプルは今週届きますか？",
      "了解しました。金曜日までにフィードバックをお送りします。",
      "ちなみに、支払い条件について再確認できますか？",
    ],
  },
  {
    id: "c2",
    name: "María González",
    platform: "whatsapp",
    handle: "+34 611 22 88 90",
    lang: "es",
    online: true,
    avatarColor: "from-primary/40 to-accent/40",
    seed: [
      "Hola, ¿podemos adelantar la reunión al martes por la tarde?",
      "Perfecto, envíame la agenda cuando puedas.",
    ],
  },
  {
    id: "c3",
    name: "Pavel Novak",
    platform: "telegram",
    handle: "@pavel.novak",
    lang: "cs",
    online: false,
    avatarColor: "from-primary/40 to-accent/40",
    seed: [
      "Dobrý den, potřebuji upřesnit technické parametry dodávky.",
      "Můžeme si zítra zavolat kolem 10:00?",
    ],
  },
  {
    id: "c4",
    name: "Wei Lin",
    platform: "wechat",
    handle: "wxid_weilin88",
    lang: "zh",
    online: true,
    avatarColor: "from-success/40 to-primary/40",
    seed: ["你好，样品这周能到吗？", "好的，周五前把反馈发我。"],
  },
  {
    id: "c5",
    name: "Ahmed Khaled",
    platform: "signal",
    handle: "+971 55 000 1122",
    lang: "ar",
    online: false,
    avatarColor: "from-primary/40 to-accent/40",
    seed: ["مرحبا، هل يمكننا مناقشة العقد الجديد اليوم؟"],
  },
  {
    id: "c6",
    name: "Emma Chen",
    platform: "messenger",
    handle: "emma.chen.fb",
    lang: "en",
    online: true,
    avatarColor: "from-accent/40 to-primary/40",
    seed: ["Hi! Can we confirm the shipment window for next week?"],
  },
];

// ---------- Page ---------------------------------------------------------

function BridgePage() {
  const { t } = useI18n();
  const { user } = useAppStore();
  const toast = useToast();

  const [contactsList, setContactsList] = useState<Contact[]>(CONTACTS);
  const [showAddContact, setShowAddContact] = useState(false);
  const [contactNotes, setContactNotes] = useState<Record<string, string>>(() => loadContactNotes());
  const [activeId, setActiveId] = useState<string>(CONTACTS[0].id);
  const [query, setQuery] = useState("");
  const [platformTab, setPlatformTab] = useState<"all" | Platform>("all");
  const [threads, setThreads] = useState<Record<string, Bubble[]>>({});
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [myLang, setMyLang] = useState<string>("zh");
  const [autoIn, setAutoIn] = useState(true);
  const [autoOut, setAutoOut] = useState(true);
  const [showOriginals, setShowOriginals] = useState(true);
  /** Session persona for scripts + auto-reply tone (shared with /personas storage). */
  const [personaId, setPersonaId] = useState<string>(() => loadBridgePersonaId());
  /** When true, after an incoming message is delivered, send the selected script (demo). */
  const [autoReply, setAutoReply] = useState<boolean>(() => loadBridgeAutoReply());
  /** Index of the active script chip under the current persona. */
  const [scriptIdx, setScriptIdx] = useState(0);
  const [receiving, setReceiving] = useState<string | null>(null);
  const [customPersonas, setCustomPersonas] = useState<PersonaDto[]>([]);
  const [railOpen, setRailOpen] = useState(false);
  const [layoutOpen, setLayoutOpen] = useState(false);
  const [layoutHint, setLayoutHint] = useState(true);
  const [leftOpen, setLeftOpen] = useState<boolean>(() => {
    if (typeof localStorage === "undefined") return true;
    return localStorage.getItem("mgpt.bridge.leftOpen") !== "0";
  });
  const [leftW, setLeftW] = useState<number>(() => {
    if (typeof localStorage === "undefined") return 280;
    return Number(localStorage.getItem("mgpt.bridge.leftW")) || 280;
  });
  const [rightW, setRightW] = useState<number>(() => {
    if (typeof localStorage === "undefined") return 340;
    return Number(localStorage.getItem("mgpt.bridge.rightW")) || 340;
  });
  const [composerH, setComposerH] = useState<number>(readComposerH);
  const [showRules, setShowRules] = useState<boolean>(() => {
    if (typeof localStorage === "undefined") return true;
    return localStorage.getItem("mgpt.bridge.rules.hide") !== "1";
  });
  const [dividerW, setDividerW] = useState<number>(() => {
    if (typeof localStorage === "undefined") return 8;
    return clampInt(Number(localStorage.getItem("mgpt.bridge.divW")) || 8, 4, 18);
  });
  const [railPad, setRailPad] = useState<number>(() => {
    if (typeof localStorage === "undefined") return 20;
    return clampInt(Number(localStorage.getItem("mgpt.bridge.railPad")) || 20, 8, 40);
  });
  const [showShortcuts, setShowShortcuts] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewText, setPreviewText] = useState<{ src: string; translated: string } | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [targetFs, setTargetFs] = useState<number>(() => {
    if (typeof localStorage === "undefined") return 14;
    return clampInt(Number(localStorage.getItem("mgpt.bridge.targetFs")) || 14, 12, 22);
  });
  const [sourceFs, setSourceFs] = useState<number>(() => {
    if (typeof localStorage === "undefined") return 10;
    return clampInt(Number(localStorage.getItem("mgpt.bridge.sourceFs")) || 10, 10, 16);
  });
  const [density, setDensity] = useState<"compact" | "standard" | "comfortable">(() => {
    if (typeof localStorage === "undefined") return "standard";
    const v = localStorage.getItem("mgpt.bridge.density");
    return v === "compact" || v === "comfortable" ? v : "standard";
  });
  const [a11yAnnouncement, setA11yAnnouncement] = useState("");
  useEffect(() => { localStorage.setItem("mgpt.bridge.leftOpen", leftOpen ? "1" : "0"); }, [leftOpen]);
  useEffect(() => { localStorage.setItem("mgpt.bridge.leftW", String(leftW)); }, [leftW]);
  useEffect(() => { localStorage.setItem("mgpt.bridge.rightW", String(rightW)); }, [rightW]);
  useEffect(() => { localStorage.setItem("mgpt.bridge.divW", String(dividerW)); }, [dividerW]);
  useEffect(() => { localStorage.setItem("mgpt.bridge.railPad", String(railPad)); }, [railPad]);
  useEffect(() => {
    const timer = window.setTimeout(() => setLayoutHint(false), 2500);
    return () => window.clearTimeout(timer);
  }, []);
  useEffect(() => { localStorage.setItem("mgpt.bridge.composerH", String(composerH)); }, [composerH]);
  useEffect(() => { localStorage.setItem("mgpt.bridge.targetFs", String(targetFs)); }, [targetFs]);
  useEffect(() => { localStorage.setItem("mgpt.bridge.sourceFs", String(sourceFs)); }, [sourceFs]);
  useEffect(() => { localStorage.setItem("mgpt.bridge.density", density); }, [density]);

  const [accounts, setAccounts] = useState<ConnectedAccount[]>(() => loadAccounts());
  const [audit, setAudit] = useState<AuditEntry[]>(() => loadAudit());
  const [showAudit, setShowAudit] = useState(false);
  const actor = user?.email ?? user?.name ?? "unknown";

  /** 本地版：添加账号 = 打开对方官方登录页（真实），不再凭空生成假账号。 */
  const addAccount = async (platform: Platform) => {
    const meta = ACC_PLATFORM_META[platform];
    const api = (
      window as unknown as { pywebview?: { api?: Record<string, (a?: string) => Promise<unknown>> } }
    ).pywebview?.api;
    if (!api?.打开官方页) {
      toast.error("要在舒格窗口里用：网页版没有本机桥，添加不了真实账号");
      return;
    }
    const r = (await api.打开官方页(platform)) as { ok?: boolean; url?: string; error?: string };
    if (!r?.ok) {
      toast.error(r?.error || "打不开官方登录页");
      return;
    }
    toast.success(
      `已打开${meta.name}官方登录页：扫码/登录后回到这里点「接官方窗口」，读到的真实会话才会记成账号`,
    );
  };

  const disconnectAccount = (id: string) => {
    const acc = accounts.find((a) => a.id === id);
    if (!acc) return;
    const next = accounts.map((a) => a.id === id ? { ...a, status: "revoked" as const } : a);
    setAccounts(next); saveAccounts(next);
    const entry: AuditEntry = {
      id: randomId(), at: Date.now(),
      platform: acc.platform, handle: acc.handle,
      action: "disconnected", actor, reason: "User-initiated from Bridge",
    };
    appendAudit(entry); setAudit([entry, ...audit]);
    toast.success(fill(t("bridge.toast_disconnected"), { name: ACC_PLATFORM_META[acc.platform].name, handle: acc.handle }));
  };

  // 本地壳：从已登录的官方窗口（Telegram/WhatsApp）读真实消息，翻译后推到这里
  const [桥接提示, set桥接提示] = useState("");
  const [桥接开, set桥接开] = useState(false);

  useEffect(() => {
    const w = window as unknown as { 舒格桥接?: Record<string, unknown> };
    w.舒格桥接 = {
      加消息: (d: { 对方?: string; 原文?: string; 译文?: string; 平台?: string }) => {
        const 名字 = (d.对方 || "官方窗口").trim().slice(0, 40) || "官方窗口";
        const 平台 = (d.平台 as Platform) || "telegram";
        const 键 = `real-${名字}`;
        setContactsList((prev) =>
          prev.some((c) => c.id === 键)
            ? prev
            : [
                {
                  id: 键,
                  name: 名字,
                  platform: 平台,
                  handle: "",
                  lang: "auto",
                  online: true,
                  avatarColor: "bg-primary",
                  seed: [],
                },
                ...prev,
              ],
        );
        setThreads((s) => ({
          ...s,
          [键]: [
            ...(s[键] ?? []),
            {
              id: `b-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
              side: "in" as const,
              original: String(d.原文 ?? ""),
              translated: String(d.译文 ?? ""),
              origLang: "auto",
              targetLang: "zh",
              at: Date.now(),
              status: "delivered" as const,
              showOriginal: true,
            },
          ],
        }));
        setActiveId(键);
        // 真读到会话才记一个真实账号（不再是凭空生成的假账号）
        setAccounts((prev) => {
          if (prev.some((a) => a.platform === 平台 && a.handle === 名字)) return prev;
          const acc: ConnectedAccount = {
            id: `real-${平台}-${名字}`,
            platform: 平台,
            handle: 名字,
            label: "官方窗口",
            connectedAt: Date.now(),
            status: "active",
          };
          const next = [acc, ...prev];
          saveAccounts(next);
          return next;
        });
      },
    };
    return () => {
      delete w.舒格桥接;
    };
  }, []);

  const 接官方窗口 = async () => {
    const api = (
      window as unknown as { pywebview?: { api?: Record<string, (a?: string) => Promise<unknown>> } }
    ).pywebview?.api;
    if (!api?.开始桥接) {
      set桥接提示("要在舒格窗口里用（网页里没有本机桥）");
      return;
    }
    const 平台 = platformTab === "all" ? "telegram" : platformTab;
    set桥接提示("正在连接官方窗口…");
    const r = (await api.开始桥接(平台)) as { ok?: boolean; status?: string; error?: string };
    set桥接提示(r?.ok ? r.status || "已开始" : r?.error || "失败");
    set桥接开(Boolean(r?.ok));
  };

  const bubbles = threads[activeId] ?? [];
  const listRef = useRef<HTMLDivElement>(null);

  // Autoscroll on new messages
  useEffect(() => {
    const el = listRef.current;
    if (!el) return;
    el.scrollTop = el.scrollHeight;
  }, [bubbles.length, activeId]);

  // Seed initial incoming messages the first time a contact is opened.
  useEffect(() => {
    if (threads[activeId]) return;
    let cancelled = false;
    (async () => {
      const seeded: Bubble[] = [];
      for (const original of active.seed) {
        const b: Bubble = {
          id: randomId(),
          side: "in",
          original,
          translated: original,
          origLang: active.lang,
          targetLang: myLang,
          at: Date.now() - Math.floor(Math.random() * 60_000 * 30),
          status: "translating",
          showOriginal: showOriginals,
        };
        seeded.push(b);
      }
      if (cancelled) return;
      setThreads((s) => ({ ...s, [activeId]: seeded }));
      // Translate them one by one
      for (const b of seeded) {
        try {
          if (autoIn && active.lang !== myLang) {
            const res = await apiTranslate({
              text: b.original,
              source: active.lang,
              target: myLang,
            });
            if (cancelled) return;
            setThreads((s) => ({
              ...s,
              [activeId]: (s[activeId] ?? []).map((x) =>
                x.id === b.id
                  ? { ...x, translated: res.translated, status: "delivered" }
                  : x,
              ),
            }));
          } else {
            setThreads((s) => ({
              ...s,
              [activeId]: (s[activeId] ?? []).map((x) =>
                x.id === b.id ? { ...x, status: "delivered" } : x,
              ),
            }));
          }
        } catch {
          setThreads((s) => ({
            ...s,
            [activeId]: (s[activeId] ?? []).map((x) =>
              x.id === b.id ? { ...x, status: "failed" } : x,
            ),
          }));
        }
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeId]);

  // Retranslate active thread bubbles when reader's target language (myLang) changes
  useEffect(() => {
    const list = threads[activeId];
    if (!list || list.length === 0) return;
    let cancelled = false;
    (async () => {
      const updated = await Promise.all(
        list.map(async (b) => {
          if (b.side === "in" && autoIn) {
            try {
              const res = await apiTranslate({
                text: b.original,
                source: b.origLang,
                target: myLang,
              });
              return { ...b, translated: res.translated, targetLang: myLang };
            } catch {
              return { ...b, targetLang: myLang };
            }
          }
          return b;
        }),
      );
      if (!cancelled) {
        setThreads((s) => ({ ...s, [activeId]: updated }));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [myLang, autoIn, activeId]);

  // Filter contacts
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return contactsList.filter((c) => {
      if (platformTab !== "all" && c.platform !== platformTab) return false;
      if (!q) return true;
      return (
        c.name.toLowerCase().includes(q) ||
        c.handle.toLowerCase().includes(q) ||
        PLATFORM_META[c.platform].label.toLowerCase().includes(q)
      );
    });
  }, [query, contactsList, platformTab]);

  const platformStats = useMemo(() => {
    const stats: Record<string, number> = { all: contactsList.length };
    for (const c of contactsList) {
      stats[c.platform] = (stats[c.platform] ?? 0) + 1;
    }
    return stats;
  }, [contactsList]);

  const active = contactsList.find((c) => c.id === activeId) ?? contactsList[0] ?? CONTACTS[0];

  // Personas + scripts (same store as /personas)
  const personas = useMemo(
    () => loadBridgePersonas(t, customPersonas),
    [t, customPersonas],
  );
  const activePersona: BridgePersona = useMemo(() => {
    return personas.find((p) => p.id === personaId) ?? personas[0] ?? {
      id: "neutral",
      name: t("persona.neutral.name", "Neutral"),
      description: "",
      instructions: "",
      quickReplies: [],
    };
  }, [personas, personaId, t]);
  const scripts = activePersona.quickReplies;

  /** 出站翻译/润色：带上当前人设，否则换人设后语气不变 */
  const translateOutgoing = useCallback(
    async (text: string) => {
      const personaPayload = [
        activePersona.name,
        activePersona.instructions?.trim(),
      ]
        .filter(Boolean)
        .join(" — ");
      return apiTranslate({
        text,
        source: myLang,
        target: active.lang,
        persona: personaPayload || activePersona.id,
        mode: "reply",
        tone:
          activePersona.id === "diplomat" || activePersona.id === "engineer"
            ? "formal"
            : activePersona.id === "flirty"
              ? "casual"
              : "friendly",
      });
    },
    [active.lang, activePersona, myLang],
  );

  useEffect(() => {
    saveBridgePersonaId(personaId);
  }, [personaId]);
  useEffect(() => {
    saveBridgeAutoReply(autoReply);
  }, [autoReply]);

  const personaChangeBoot = useRef(true);
  useEffect(() => {
    setScriptIdx(0);
    if (personaChangeBoot.current) {
      personaChangeBoot.current = false;
      return;
    }
    const first = (activePersona.quickReplies[0] || "").trim();
    setDraft(first);
    toast.success(
      t("bridge.toast_persona_switched").replace("{name}", activePersona.name),
      first
        ? t("bridge.toast_persona_switched_scripts")
        : t("bridge.toast_persona_switched_no_scripts"),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [personaId]);

  useEffect(() => {
    let cancelled = false;
    const loadCustoms = async () => {
      try {
        const rows = await api.listPersonas();
        if (!cancelled) setCustomPersonas(rows);
      } catch {
        if (!cancelled) setCustomPersonas([]);
      }
    };
    void loadCustoms();
    const onFocus = () => void loadCustoms();
    window.addEventListener("focus", onFocus);
    window.addEventListener("persona-updated", onFocus);
    return () => {
      cancelled = true;
      window.removeEventListener("focus", onFocus);
      window.removeEventListener("persona-updated", onFocus);
    };
  }, []);

  // Latest send fn for async auto-reply (avoids stale / order issues)
  const sendMessageRef = useRef<(overrideText?: string) => Promise<void>>(async () => {});

  // Simulate an incoming message on demand
  const simulateIncoming = async () => {
    const samples: Record<string, string[]> = {
      ja: ["今、時間ありますか？", "資料を送っておきました。", "ありがとう、助かります！"],
      es: ["¿Nos vemos mañana?", "Te envío el archivo ahora.", "Muchas gracias por tu ayuda."],
      cs: ["Máte chvíli?", "Posílám vám podklady.", "Děkuji za rychlou odpověď."],
      th: ["ตอนนี้ว่างไหมครับ", "ส่งไฟล์ให้แล้วนะครับ", "ขอบคุณมากครับ"],
      ar: ["هل لديك وقت الآن؟", "أرسلت لك الملف.", "شكراً جزيلاً."],
    };
    const pool = samples[active.lang] ?? ["Hello, are you available now?"];
    const original = pool[Math.floor(Math.random() * pool.length)];
    setReceiving(active.id);
    const bubble: Bubble = {
      id: randomId(),
      side: "in",
      original,
      translated: original,
      origLang: active.lang,
      targetLang: myLang,
      at: Date.now(),
      status: "translating",
      showOriginal: showOriginals,
    };
    setThreads((s) => ({ ...s, [activeId]: [...(s[activeId] ?? []), bubble] }));
    try {
      if (autoIn && active.lang !== myLang) {
        const res = await apiTranslate({
          text: original,
          source: active.lang,
          target: myLang,
        });
        setThreads((s) => ({
          ...s,
          [activeId]: (s[activeId] ?? []).map((x) =>
            x.id === bubble.id
              ? { ...x, translated: res.translated, status: "delivered" }
              : x,
          ),
        }));
      } else {
        setThreads((s) => ({
          ...s,
          [activeId]: (s[activeId] ?? []).map((x) =>
            x.id === bubble.id ? { ...x, status: "delivered" } : x,
          ),
        }));
      }
      // Demo auto-reply: after inbound delivered, send selected script (with autoOut translate if on)
      if (autoReply) {
        const script = (scripts[scriptIdx] || scripts[0] || "").trim();
        if (!script) {
          toast.error(t("bridge.auto_reply_need_script"));
        } else {
          await new Promise((r) => setTimeout(r, 550));
          await sendMessageRef.current(script);
          toast.success(t("bridge.auto_reply_sent"));
        }
      }
    } catch {
      const retry = async () => {
        setThreads((s) => ({
          ...s,
          [activeId]: (s[activeId] ?? []).map((x) =>
            x.id === bubble.id ? { ...x, status: "translating", retry: undefined } : x,
          ),
        }));
        try {
          const res = await apiTranslate({ text: original, source: active.lang, target: myLang });
          setThreads((s) => ({
            ...s,
            [activeId]: (s[activeId] ?? []).map((x) =>
              x.id === bubble.id ? { ...x, translated: res.translated, status: "delivered" } : x,
            ),
          }));
        } catch {
          setThreads((s) => ({
            ...s,
            [activeId]: (s[activeId] ?? []).map((x) =>
              x.id === bubble.id ? { ...x, status: "failed", retry } : x,
            ),
          }));
          toast.error(t("bridge.auto_fail", "Auto-translate failed again. Check your connection."));
        }
      };
      setThreads((s) => ({
        ...s,
        [activeId]: (s[activeId] ?? []).map((x) =>
          x.id === bubble.id ? { ...x, status: "failed", retry } : x,
        ),
      }));
      toast.error(t("bridge.auto_timeout", "Auto-translate timed out. Tap retry on the bubble."));
    } finally {
      setReceiving(null);
    }
  };

  // Preview translation before sending (发送前预览)
  const previewBeforeSend = useCallback(async () => {
    const text = draft.trim();
    if (!text) return;
    setPreviewText({ src: text, translated: "" });
    setPreviewOpen(true);
    if (!(autoOut && active.lang !== myLang)) {
      setPreviewText({ src: text, translated: text });
      return;
    }
    setPreviewLoading(true);
    try {
      const res = await translateOutgoing(text);
      setPreviewText({ src: text, translated: res.translated });
    } catch {
      setPreviewText({ src: text, translated: "" });
      toast.error(t("bridge.preview_fail"));
    } finally {
      setPreviewLoading(false);
    }
  }, [draft, autoOut, active.lang, myLang, toast, t, translateOutgoing]);

  // Send outgoing message with optional auto-translate to peer language.
  // `overrideText` is used by auto-reply / script send so we don't race on draft.
  const sendMessage = async (overrideText?: string) => {
    const text = (overrideText ?? draft).trim();
    if (!text || sending) return;
    // 快捷键 Alt+Enter 也会走这里：务必关掉发送前预览
    setPreviewOpen(false);
    setPreviewText(null);
    setPreviewLoading(false);
    if (overrideText == null || overrideText.trim() === draft.trim()) {
      setDraft("");
    }
    setSending(true);

    const willTranslate = autoOut && active.lang !== myLang;
    const bubble: Bubble = {
      id: randomId(),
      side: "out",
      original: text,
      translated: text,
      origLang: myLang,
      targetLang: active.lang,
      at: Date.now(),
      status: willTranslate ? "translating" : "sending",
      showOriginal: showOriginals,
    };
    setThreads((s) => ({ ...s, [activeId]: [...(s[activeId] ?? []), bubble] }));

    try {
      if (willTranslate) {
        const res = await translateOutgoing(text);
        setThreads((s) => ({
          ...s,
          [activeId]: (s[activeId] ?? []).map((x) =>
            x.id === bubble.id
              ? { ...x, translated: res.translated, status: "sending" }
              : x,
          ),
        }));
      }
      // Simulate the platform delivery ack
      await new Promise((r) => setTimeout(r, 500));
      setThreads((s) => ({
        ...s,
        [activeId]: (s[activeId] ?? []).map((x) =>
          x.id === bubble.id ? { ...x, status: "delivered" } : x,
        ),
      }));
    } catch {
      const retry = () => {
        setDraft(text);
      };
      setThreads((s) => ({
        ...s,
        [activeId]: (s[activeId] ?? []).map((x) =>
          x.id === bubble.id ? { ...x, status: "failed", retry } : x,
        ),
      }));
      toast.error(t("bridge.send_fail", "Send failed. Message kept as draft — retry when ready."));
    } finally {
      setSending(false);
    }
  };
  sendMessageRef.current = sendMessage;

  const toggleOriginal = (id: string) => {
    setThreads((s) => ({
      ...s,
      [activeId]: (s[activeId] ?? []).map((x) =>
        x.id === id ? { ...x, showOriginal: !x.showOriginal } : x,
      ),
    }));
  };

  const composerRef = useRef<HTMLTextAreaElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const el = composerRef.current;
    if (!el) return;
    el.style.height = "auto";
    const next = clampInt(el.scrollHeight, COMPOSER_H_MIN, COMPOSER_H_MAX);
    el.style.height = `${next}px`;
    setComposerH((h) => (h === next ? h : next));
  }, [draft]);

  const pickScript = useCallback(
    (idx: number) => {
      if (!autoOut) {
        toast.error(t("bridge.scripts_need_auto_out"));
        return;
      }
      const s = scripts[idx];
      if (!s) return;
      setScriptIdx(idx);
      setDraft(s);
      composerRef.current?.focus();
    },
    [autoOut, scripts, toast, t],
  );

  // Reset bubble/session preferences to system defaults
  const resetDefaults = useCallback(() => {
    setTargetFs(14);
    setSourceFs(10);
    setDensity("standard");
    setShowOriginals(true);
    setA11yAnnouncement(t("bridge.reset_ann"));
    toast.success(t("bridge.reset_toast"));
  }, [toast, t]);

  // Accessible clipboard copy with live announcement
  const copyText = useCallback(
    async (text: string, kind: "source" | "target", bubbleId: string) => {
      const kindLabel = kind === "source" ? t("bridge.kind_source") : t("bridge.kind_target");
      if (!text) {
        setA11yAnnouncement(fill(t("bridge.copy_empty"), { kind: kindLabel }));
        return;
      }
      try {
        await navigator.clipboard.writeText(text);
        setA11yAnnouncement(
          fill(t("bridge.copy_ok"), { id: bubbleId.slice(0, 4), kind: kindLabel }),
        );
      } catch {
        setA11yAnnouncement(t("bridge.copy_fail"));
      }
    },
    [t],
  );

  // Global keyboard shortcuts (Alt-based to avoid clashing with browser)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && previewOpen) {
        e.preventDefault();
        setPreviewOpen(false);
        setPreviewText(null);
        return;
      }
      if (!e.altKey || e.metaKey || e.ctrlKey) return;
      const k = e.key.toLowerCase();
      if (k === "1") { e.preventDefault(); setLeftOpen((v) => !v); }
      else if (k === "2") { e.preventDefault(); composerRef.current?.focus(); }
      else if (k === "3") { e.preventDefault(); setRailOpen((v) => !v); }
      else if (k === "f") { e.preventDefault(); setLeftOpen(true); setTimeout(() => searchRef.current?.focus(), 50); }
      else if (k === "p") { e.preventDefault(); previewBeforeSend(); }
      else if (k === "enter") {
        e.preventDefault();
        void sendMessage();
      }
      else if (k === "i") { e.preventDefault(); simulateIncoming(); }
      else if (k === "o") { e.preventDefault(); setShowOriginals((v) => !v); }
      else if (k === "r") { e.preventDefault(); resetDefaults(); }
      else if (k === "=" || k === "+") {
        e.preventDefault();
        setTargetFs((v) => {
          const next = Math.min(22, v + 1);
          setA11yAnnouncement(fill(t("bridge.fs_target"), { n: next }));
          return next;
        });
      }
      else if (k === "-" || k === "_") {
        e.preventDefault();
        setTargetFs((v) => {
          const next = Math.max(12, v - 1);
          setA11yAnnouncement(fill(t("bridge.fs_target"), { n: next }));
          return next;
        });
      }
      else if (k === "/") { e.preventDefault(); setShowShortcuts(true); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [previewBeforeSend, draft, activeId, resetDefaults, previewOpen]);



  return (
    <AppShell
      title={t("bridge.title")}
      requireAuth
    >
      {/* A11y live region for slider / density announcements */}
      <div role="status" aria-live="polite" aria-atomic="true" className="sr-only">
        {a11yAnnouncement}
      </div>
      {showRules && (
        <div className="mx-auto max-w-[1400px] px-4 pt-2 sm:px-6">
          <ConnectionRulesBanner
            onHide={() => { setShowRules(false); localStorage.setItem("mgpt.bridge.rules.hide", "1"); }}
          />
        </div>
      )}
      <div
        className="mx-auto flex h-[calc(100vh-4rem-3.5rem)] max-w-[1400px] items-stretch border-l border-r border-border"
      >
        {/* Contact list */}
        {leftOpen && (
          <>
            <aside
              className="hidden min-h-0 shrink-0 border-r border-border bg-surface lg:flex"
              style={{ width: leftW }}
            >
              <nav
                className="flex w-14 shrink-0 flex-col items-center gap-1 border-r border-border/80 bg-surface/80 py-2"
                aria-label={t("chat.aria_platform_rail")}
              >
                {PLATFORM_RAIL.map((p) => {
                  const n = platformStats[p.id] ?? 0;
                  const activeTab = platformTab === p.id;
                  const empty = p.id !== "all" && n === 0;
                  const railLabel = p.id === "all" ? t("chat.platform_all") : p.label;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      disabled={empty}
                      onClick={() => setPlatformTab(p.id)}
                      title={t("bridge.rail_tip").replace("{name}", railLabel).replace("{n}", String(n))}
                      className={cn(
                        "relative flex h-10 w-10 items-center justify-center rounded-xl transition-colors",
                        empty && "cursor-not-allowed opacity-35",
                        activeTab
                          ? "bg-primary/15 text-primary ring-1 ring-primary/40"
                          : "text-muted-foreground hover:bg-muted hover:text-foreground",
                      )}
                    >
                      {p.id === "all" ? (
                        <span className="text-[11px] font-bold tracking-tight">{t("chat.platform_all_short")}</span>
                      ) : (
                        <span
                          className={cn(
                            "flex h-7 w-7 items-center justify-center rounded-full shadow-xs",
                            PLATFORM_META[p.id].mark,
                          )}
                        >
                          <PlatformIcon
                            platform={p.id}
                            size="sm"
                            showBg={false}
                            className="text-white [&_svg]:h-3.5 [&_svg]:w-3.5"
                          />
                        </span>
                      )}
                    </button>
                  );
                })}
              </nav>
              <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
              <div className="flex h-10 items-center justify-between gap-2 border-b border-border/80 px-3 py-1.5 bg-surface/50">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="h-2 w-2 rounded-full bg-primary shrink-0 shadow-xs" />
                  <div className="truncate text-[13px] font-bold text-foreground">
                    {t("bridge.inbox_title", "会话收件箱")}
                  </div>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    onClick={() => void 接官方窗口()}
                    className="inline-flex items-center gap-1 rounded-md border border-border bg-background/80 px-2 py-0.5 text-[11px] font-semibold text-foreground hover:border-primary/60 hover:text-primary transition-colors cursor-pointer"
                    title="从已登录的官方窗口读取当前会话，翻译后显示在左边"
                  >
                    <span>{桥接开 ? "桥接中" : "接官方窗口"}</span>
                  </button>
                  <button
                    onClick={() => setShowAddContact(true)}
                    className="inline-flex items-center gap-1 rounded-md border border-primary/30 bg-primary/10 px-2 py-0.5 text-[11px] font-semibold text-primary hover:bg-primary/20 transition-colors cursor-pointer"
                    title={t("bridge.add_contact_title", "添加新联系人 (Add Contact)")}
                  >
                    <Plus className="h-3 w-3" />
                    <span>{t("bridge.add_contact", "添加联系人")}</span>
                  </button>
                  <button
                    onClick={() => setLeftOpen(false)}
                    aria-label={t("bridge.collapse_contacts")}
                    title={`${t("bridge.collapse_contacts")} (Alt+1)`}
                    className="rounded-md border border-border bg-background/80 p-1 text-muted-foreground hover:border-primary/60 hover:text-primary transition-colors cursor-pointer"
                  >
                    <PanelLeftClose className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
              {桥接提示 ? (
                <div className="px-3 py-1 text-[11px] text-muted-foreground">{桥接提示}</div>
              ) : null}
              <div className="border-b border-border/60 bg-surface-2/30 px-2.5 py-1.5">
                <div className="relative flex items-center">
                  <Search className="pointer-events-none absolute left-2 h-3.5 w-3.5 text-muted-foreground/80" />
                  <input
                    ref={searchRef}
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder={t("bridge.search_ph", "搜索联系人 · Alt+F")}
                    className="h-7 w-full rounded-md border border-border/70 bg-background/90 py-1 pl-7 pr-7 text-[12px] placeholder:text-muted-foreground/60 transition-colors focus:border-primary focus:bg-background focus:outline-none focus:ring-1 focus:ring-primary/30"
                  />
                  {query && (
                    <button
                      type="button"
                      onClick={() => {
                        setQuery("");
                        searchRef.current?.focus();
                      }}
                      className="absolute right-1.5 inline-flex h-4 w-4 items-center justify-center rounded-full text-muted-foreground/70 hover:bg-muted hover:text-foreground transition-colors cursor-pointer"
                      title={t("chat.clear_search")}
                      aria-label={t("chat.clear_search")}
                    >
                      <X className="h-3 w-3" />
                    </button>
                  )}
                </div>
              </div>
              <div className="flex-1 overflow-y-auto">
                {filtered.map((c) => {
                  const meta = PLATFORM_META[c.platform];
                  const isActive = c.id === activeId;
                  const threadBubbles = threads[c.id] ?? [];
                  const last = threadBubbles[threadBubbles.length - 1];
                  const previewText = last
                    ? (last.side === "out" ? t("bridge.you_prefix") : "") + (last.translated || last.original)
                    : t("bridge.waiting_preview", "暂无新消息");
                  const timeText = last ? formatTime(last.at) : "";

                  return (
                    <button
                      key={c.id}
                      onClick={() => setActiveId(c.id)}
                      className={cn(
                        "group relative flex w-full items-center gap-2.5 border-b border-border/50 px-3 py-2 text-left transition-all cursor-pointer",
                        isActive
                          ? "bg-primary/10 border-l-[3px] border-l-primary shadow-2xs"
                          : "hover:bg-muted/40 border-l-[3px] border-l-transparent",
                      )}
                    >
                      {/* 头像：平台角标嵌头像，不要文字小标签 */}
                      <div className="relative shrink-0" title={meta.label}>
                        <div
                          className={cn(
                            "grid h-10 w-10 place-items-center rounded-full bg-gradient-to-br text-[12.5px] font-bold shadow-2xs",
                            c.avatarColor,
                          )}
                        >
                          {c.name.split(" ").map((s) => s[0]).slice(0, 2).join("")}
                        </div>
                        <span
                          className={cn(
                            "absolute -bottom-0.5 -left-0.5 flex h-[18px] w-[18px] items-center justify-center rounded-full shadow-sm ring-2 ring-surface",
                            meta.mark,
                          )}
                          aria-label={meta.label}
                        >
                          <PlatformIcon
                            platform={c.platform}
                            size="sm"
                            showBg={false}
                            className="text-white [&_svg]:h-2.5 [&_svg]:w-2.5"
                          />
                        </span>
                        <span
                          className={cn(
                            "absolute -top-0.5 -right-0.5 h-2.5 w-2.5 rounded-full border-2 border-surface shadow-2xs",
                            c.online ? "bg-success" : "bg-muted-foreground/40",
                          )}
                          title={c.online ? t("bridge.contact_online") : t("bridge.contact_offline")}
                        />
                      </div>

                      {/* Content: 姓名 + 预览，平台已在头像角标 */}
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-1.5">
                          <span className="truncate text-[13.5px] font-semibold text-foreground">
                            {c.name}
                          </span>
                          {timeText && (
                            <span className="shrink-0 text-[11px] tabular-nums text-muted-foreground/80">
                              {timeText}
                            </span>
                          )}
                        </div>

                        <div className="mt-0.5 flex items-center justify-between gap-2">
                          <p className="truncate text-[12px] text-muted-foreground">
                            {previewText}
                          </p>
                          {isActive && (
                            <span className="shrink-0 rounded bg-primary/20 px-1 py-0.2 text-[9px] font-bold text-primary">
                              {t("bridge.active_conv", "当前")}
                            </span>
                          )}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
              </div>
            </aside>
            <ResizeHandle
              className="hidden lg:block"
              width={dividerW}
              onDrag={(dx) => setLeftW((w) => Math.min(420, Math.max(220, w + dx)))}
              label={t("bridge.resize_contacts")}
            />
          </>
        )}


        {/* Chat pane */}
        <section className="flex min-w-0 flex-1 flex-col bg-background min-h-0">
          {/* Header：贴顶、细框；资料进台账 */}
          <div className="flex items-center justify-between gap-1 border-b border-border px-2 py-0 sm:gap-2 sm:px-3">
            <div className="flex min-w-0 flex-1 items-center gap-1.5">
              {!leftOpen && (
                <button
                  type="button"
                  onClick={() => setLeftOpen(true)}
                  aria-label={t("bridge.expand_contacts")}
                  title={`${t("bridge.expand_contacts")} (Alt+1)`}
                  className="hidden lg:inline-flex rounded border border-border bg-surface p-0.5 text-primary hover:border-primary/60 cursor-pointer"
                >
                  <PanelLeftOpen className="h-3.5 w-3.5" />
                </button>
              )}
              <Link
                to="/customer-ledger"
                search={{
                  contact: active.id,
                  platform: active.platform,
                  name: active.name,
                }}
                className="group relative shrink-0"
                title={t("bridge.contact_ledger_title")}
              >
                <div
                  className={cn(
                    "grid h-6 w-6 shrink-0 place-items-center rounded-full bg-gradient-to-br text-[10px] font-bold ring-1 ring-primary/25 sm:h-7 sm:w-7 sm:text-[11px]",
                    active.avatarColor,
                  )}
                >
                  {active.name.split(" ").map((s) => s[0]).slice(0, 2).join("")}
                </div>
                <span
                  className={cn(
                    "absolute -bottom-0.5 -right-0.5 h-1.5 w-1.5 rounded-full border border-background sm:h-2 sm:w-2",
                    active.online ? "bg-success" : "bg-muted-foreground/40",
                  )}
                />
              </Link>
              <div className="min-w-0 flex-1 leading-none">
                <div className="flex items-center gap-1">
                  <Link
                    to="/customer-ledger"
                    search={{
                      contact: active.id,
                      platform: active.platform,
                      name: active.name,
                    }}
                    className="truncate text-left text-[11px] font-semibold text-foreground hover:text-primary sm:text-[12px]"
                    title={t("bridge.contact_ledger_title")}
                  >
                    {active.name}
                  </Link>
                  <PlatformBadge platform={active.platform} />
                </div>
                <div className="mt-px flex min-w-0 items-center gap-1">
                  <span className="hidden shrink-0 text-[10px] font-semibold text-muted-foreground sm:inline">{t("bridge.note")}</span>
                  <input
                    type="text"
                    value={contactNotes[active.id] ?? ""}
                    onChange={(e) => {
                      const next = { ...contactNotes, [active.id]: e.target.value };
                      setContactNotes(next);
                      saveContactNotes(next);
                    }}
                    placeholder={t("bridge.note_ph")}
                    className="min-w-0 flex-1 border-0 bg-transparent px-0 py-0 text-[10.5px] text-foreground outline-none placeholder:text-muted-foreground/55 focus:ring-0"
                    aria-label={t("bridge.note_aria")}
                  />
                </div>
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-1">
              <Link
                to="/customer-ledger"
                search={{
                  contact: active.id,
                  platform: active.platform,
                  name: active.name,
                }}
                className="inline-flex h-5 items-center gap-0.5 rounded border border-primary/30 bg-primary/10 px-1.5 text-[10px] font-semibold text-primary hover:bg-primary/15 sm:h-6 sm:px-2 sm:text-[11px]"
                title={t("bridge.contact_ledger_detail_title")}
              >
                <ClipboardList className="h-3 w-3" />
                <span className="hidden md:inline">{t("bridge.contact_ledger_short")}</span>
              </Link>
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setRailOpen(!railOpen)}
                  className={cn(
                    "flex h-5 items-center gap-0.5 rounded border px-1.5 text-[10px] font-semibold cursor-pointer sm:h-6 sm:px-2 sm:text-[11px]",
                    railOpen
                      ? "border-primary/30 bg-primary/10 text-primary"
                      : "border-border bg-surface text-muted-foreground hover:bg-muted hover:text-foreground",
                  )}
                  title={t("bridge.settings_title", "设置控制台")}
                >
                  <Settings2 className="h-3 w-3" />
                  <span className="hidden sm:inline">{t("bridge.settings")}</span>
                </button>
                {layoutHint && (
                  <div
                    role="status"
                    className="pointer-events-none absolute right-0 top-full z-40 mt-1.5 whitespace-nowrap rounded-full border border-primary/35 bg-primary px-2.5 py-1 text-[11px] font-semibold text-primary-foreground shadow-lg"
                  >
                    {t("bridge.layout_hint")}
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* 状态条：手机单行优先 + 短标签；桌面保持完整 */}
          <div className="flex flex-nowrap items-center gap-x-1.5 overflow-x-auto border-b border-border bg-surface/60 px-2 py-0 text-[10px] sm:flex-wrap sm:gap-x-2 sm:overflow-visible sm:px-3 sm:text-[11px] [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            <div className="flex shrink-0 items-center gap-0.5 sm:gap-1">
              <Wifi className="h-3 w-3 text-success" />
              <span className="hidden text-muted-foreground sm:inline">{t("bridge.status")}</span>
              <span className="font-bold text-success">{t("bridge.live")}</span>
            </div>
            <div className="hidden h-3 w-px shrink-0 bg-border sm:block" />
            <label className="flex shrink-0 items-center gap-0.5 sm:gap-1">
              <UserSquare2 className="hidden h-3 w-3 text-primary sm:inline" />
              <span className="hidden text-muted-foreground sm:inline">{t("bridge.persona")}</span>
              <select
                value={activePersona.id}
                onChange={(e) => setPersonaId(e.target.value)}
                className="h-5 max-w-[6.5rem] rounded border border-border bg-background px-1 py-0 text-[10px] font-semibold text-foreground sm:h-6 sm:max-w-[9.5rem] sm:text-[11px]"
                title={t("bridge.persona_hint")}
              >
                {personas.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
              <Link
                to="/personas"
                className="hidden whitespace-nowrap text-[11px] font-semibold text-primary hover:underline sm:inline"
              >
                {t("bridge.manage_personas")}
              </Link>
              <button
                type="button"
                onClick={() => {
                  void (async () => {
                    try {
                      const rows = await api.listPersonas();
                      setCustomPersonas(rows);
                      const next = loadBridgePersonas(t, rows);
                      const p = next.find((x) => x.id === personaId) ?? next[0];
                      const first = (p?.quickReplies?.[0] || "").trim();
                      setScriptIdx(0);
                      setDraft(first);
                      toast.success(
                        t("bridge.toast_persona_refreshed_title"),
                        p
                          ? t("bridge.toast_persona_refreshed_desc").replace("{name}", p.name)
                          : t("bridge.toast_persona_synced_desc"),
                      );
                    } catch {
                      toast.push({ kind: "error", title: t("bridge.toast_persona_refresh_fail") });
                    }
                  })();
                }}
                title={t("bridge.refresh_personas_title")}
                className="inline-flex items-center gap-0.5 rounded px-1 py-0.5 text-[10px] font-semibold text-muted-foreground transition-colors hover:bg-muted hover:text-primary sm:text-[11px]"
              >
                <RefreshCcw className="h-3 w-3" />
                <span className="hidden sm:inline">{t("bridge.refresh_short")}</span>
              </button>
            </label>
            <div className="hidden h-3 w-px shrink-0 bg-border sm:block" />
            <label className="flex shrink-0 items-center gap-0.5 sm:gap-1" title={`${t("bridge.auto_inc_arrow")} ${languageLabel(myLang)}`}>
              <input
                type="checkbox"
                checked={autoIn}
                onChange={(e) => setAutoIn(e.target.checked)}
                className="h-3 w-3 accent-current"
              />
              <span className="text-muted-foreground sm:hidden">
                {t("bridge.recv_arrow_short")}<b className="text-foreground">{languageLabel(myLang)}</b>
              </span>
              <span className="hidden text-muted-foreground sm:inline">
                {t("bridge.auto_inc_arrow")}{" "}
                <b className="text-foreground">{languageLabel(myLang)}</b>
              </span>
            </label>
            <label className="flex shrink-0 items-center gap-0.5 sm:gap-1" title={`${t("bridge.auto_out_label")} ${languageLabel(active.lang)}`}>
              <input
                type="checkbox"
                checked={autoOut}
                onChange={(e) => setAutoOut(e.target.checked)}
                className="h-3 w-3 accent-current"
              />
              <span className="text-muted-foreground sm:hidden">
                {t("bridge.send_arrow_short")}<b className="text-foreground">{languageLabel(active.lang)}</b>
              </span>
              <span className="hidden text-muted-foreground sm:inline">
                {t("bridge.auto_out_label")}{" "}
                <b className="text-foreground">{languageLabel(active.lang)}</b>
              </span>
            </label>
            <label className="flex shrink-0 items-center gap-0.5 sm:gap-1" title={t("bridge.auto_reply_hint")}>
              <input
                type="checkbox"
                checked={autoReply}
                onChange={(e) => setAutoReply(e.target.checked)}
                className="h-3 w-3 accent-current"
              />
              <Bot className="h-3 w-3 text-primary" />
              <span className="font-semibold text-foreground sm:hidden">{t("bridge.auto_reply_short")}</span>
              <span className="hidden font-semibold text-foreground sm:inline">{t("bridge.auto_reply")}</span>
            </label>
          </div>


          {/* Bubbles */}
          <div ref={listRef} className="flex-1 overflow-y-auto px-3 py-3 sm:px-5 sm:py-6">
            {bubbles.length >= 10 && (
              <div className="mb-3 rounded-lg border border-amber-500/40 bg-amber-500/10 p-2.5 text-[12px] text-foreground flex items-center justify-between gap-2 shadow-xs">
                <div className="flex items-center gap-2">
                  <span className="text-base">⚡</span>
                  <div>
                    <span className="font-bold text-amber-600 dark:text-amber-400">{t("chat.context_warn_label")}</span>
                    <span className="text-muted-foreground">
                      {t("bridge.context_warn_before").replace("{count}", String(bubbles.length))}
                      <span className="font-bold text-primary">{t("chat.context_warn_locked")}</span>
                      {t("bridge.context_warn_after")}
                    </span>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      toast.success(t("chat.toast_compress_title"), t("bridge.toast_compress_desc"));
                    }}
                    className="rounded bg-amber-500/20 border border-amber-500/50 px-2 py-1 text-[11px] font-bold text-amber-700 dark:text-amber-300 hover:bg-amber-500/30 transition-colors"
                  >
                    📦 {t("chat.btn_compress")}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setThreads((s) => ({ ...s, [activeId]: [] }));
                      toast.info(t("chat.toast_restart_title"), t("bridge.toast_restart_desc"));
                    }}
                    className="rounded bg-background border border-border px-2 py-1 text-[11px] font-bold text-muted-foreground hover:text-foreground transition-colors"
                  >
                    🔄 {t("chat.btn_restart")}
                  </button>
                </div>
              </div>
            )}
            {bubbles.length === 0 ? (
              <div className="grid h-full place-items-center text-center">
                <div>
                  <div className="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-primary/15 text-primary">
                    <Sparkles className="h-5 w-5" />
                  </div>
                  <div className="mt-3 text-sm font-semibold">{t("bridge.waiting")}</div>
                  <div className="mt-1 text-[12px] text-muted-foreground">
                    {fill(t("bridge.waiting_hint"), { name: active.name, lang: languageLabel(myLang) })}
                  </div>
                </div>
              </div>
            ) : (
              <div className={cn("flex flex-col", density === "compact" ? "gap-1.5" : density === "comfortable" ? "gap-5" : "gap-3")} role="log" aria-live="polite" aria-label={t("bridge.chat_log_aria")}>
                {bubbles.map((b) => (
                  <BubbleView
                    key={b.id}
                    bubble={b}
                    peerName={active.name}
                    showOriginals={showOriginals}
                    onToggleOriginal={() => toggleOriginal(b.id)}
                    onCopy={copyText}
                    onReplyThis={(txt) => {
                      setDraft(t("chat.quote_draft_template").replace("{msg}", txt));
                      toast.info(t("chat.toast_quoted_title"), t("bridge.toast_quoted_desc"));
                    }}
                    targetFs={targetFs}
                    sourceFs={sourceFs}
                    density={density}
                  />
                ))}
              </div>
            )}
          </div>




          {/* Composer — resizable, with Preview + Send side-by-side */}

          <VerticalResizeHandle
            height={dividerW}
            onDrag={(dy) => setComposerH((h) => clampInt(h - dy, COMPOSER_H_MIN, COMPOSER_H_MAX))}
            label={t("bridge.resize_composer")}
          />
          <div className="border-t border-border bg-surface px-3 py-2 sm:px-5">
            {/* 话术标签与话术胶囊同一行 · 与人设徽章同量级 */}
            <div className="mb-1.5 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-[11px]">
              <MessageSquareQuote className="h-3 w-3 shrink-0 text-primary" />
              <span className="shrink-0 text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                {t("bridge.scripts")}
              </span>
              <span className="shrink-0 rounded-full bg-primary/10 px-1.5 py-0.5 text-[10px] font-bold text-primary">
                {activePersona.name}
              </span>
              {!autoOut && (
                <span className="shrink-0 text-[10px] text-muted-foreground">{t("bridge.scripts_need_auto_out")}</span>
              )}
              {scripts.length === 0 ? (
                <span className="rounded-md border border-dashed border-border px-1.5 py-0.5 text-[10px] text-muted-foreground">
                  {t("bridge.scripts_empty")}
                </span>
              ) : (
                scripts.map((s, i) => {
                  const firstLine = s.trim().split("\n")[0].replace(/^#/g, "").trim().slice(0, 8);
                  const labelText = firstLine ? `#${i + 1} ${firstLine}` : `#${i + 1}`;
                  return (
                    <button
                      key={`${activePersona.id}-${i}`}
                      type="button"
                      onClick={() => {
                        setScriptIdx(i);
                        setDraft(s);
                        toast.success(
                          t("bridge.toast_script_applied_title").replace("{n}", String(i + 1)),
                          t("bridge.toast_script_applied_desc"),
                        );
                      }}
                      title={t("bridge.script_tip").replace("{n}", String(i + 1)).replace("{preview}", s.slice(0, 180))}
                      className={cn(
                        "inline-flex max-w-[9.5rem] items-center rounded-full border px-1.5 py-0.5 text-[10px] font-bold transition cursor-pointer",
                        scriptIdx === i
                          ? "border-primary bg-primary text-primary-foreground"
                          : "border-primary/40 bg-primary/10 text-primary hover:bg-primary/20",
                      )}
                    >
                      <span className="truncate">{labelText}</span>
                    </button>
                  );
                })
              )}
            </div>
            <div className="flex items-end gap-1.5">
              <textarea
                ref={composerRef}
                rows={1}
                value={draft}
                onChange={(e) => {
                  setDraft(e.target.value);
                  const el = e.target;
                  el.style.height = "auto";
                  const next = clampInt(el.scrollHeight, COMPOSER_H_MIN, COMPOSER_H_MAX);
                  el.style.height = `${next}px`;
                  setComposerH(next);
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && e.shiftKey) return;
                  if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
                    e.preventDefault();
                    void sendMessage();
                  }
                }}
                placeholder={fill(t("bridge.input_placeholder"), {
                  my: languageLabel(myLang),
                  peer: languageLabel(active.lang),
                  platform: PLATFORM_META[active.platform].label,
                })}
                style={{ height: composerH }}
                className="min-h-9 flex-1 resize-none overflow-y-auto rounded-md border border-border bg-background px-2.5 py-1.5 text-[14px] leading-[20px] text-foreground placeholder:text-foreground/45 focus:border-primary focus:outline-none"
              />
              <div className="flex shrink-0 flex-col items-stretch justify-end gap-1 self-end">
                <button
                  type="button"
                  onClick={previewBeforeSend}
                  disabled={!draft.trim() || previewLoading}
                  className="inline-flex h-6 items-center justify-center gap-0.5 rounded-full border border-primary/50 bg-primary/10 px-2 text-[10px] font-bold text-primary hover:bg-primary/15 disabled:opacity-50"
                  title={`${t("bridge.preview_send")} · Alt+P`}
                >
                  {previewLoading ? <Loader2 className="h-3 w-3 animate-spin" /> : <FileSearch className="h-3 w-3" />}
                  <span>{t("chat.btn_preview")}</span>
                </button>
                <button
                  type="button"
                  onClick={() => void sendMessage()}
                  disabled={!draft.trim() || sending}
                  className="inline-flex h-6 items-center justify-center gap-0.5 rounded-full bg-primary px-2.5 text-[10px] font-bold text-primary-foreground hover:brightness-110 disabled:opacity-60"
                  title={`${t("bridge.send")} · Alt+Enter`}
                >
                  {sending ? <Loader2 className="h-3 w-3 animate-spin" /> : <Send className="h-3 w-3" />}
                  {t("bridge.send")}
                </button>
              </div>
            </div>
            {/* 手机挤：快捷键/历史说明收到 title；桌面保留一行 */}
            <div className="mt-1 hidden flex-wrap items-center gap-x-3 gap-y-1 text-[10.5px] text-muted-foreground sm:flex">
              <span>{t("bridge.composer_keys")}</span>
              {autoOut && active.lang !== myLang && (
                <span>
                  {fill(t("bridge.history_note"), {
                    my: languageLabel(myLang),
                    peer: languageLabel(active.lang),
                  })}
                </span>
              )}
            </div>
          </div>
        </section>

        {railOpen && (
          <DraggablePanel
            title={t("bridge.settings_title", "设置控制台")}
            onClose={() => setRailOpen(false)}
            width={rightW}
          >
            <div
              className="flex flex-col gap-5 p-[var(--rail-pad)]"
              style={{ ["--rail-pad" as any]: `${railPad}px` }}
            >
              <div className="flex flex-col gap-3">
                <div className="mt-1 text-[15px] font-bold">{t("bridge.scope_conv")}</div>
              </div>

            <ConnectedAccountsCard
              accounts={accounts}
              onAdd={addAccount}
              onDisconnect={disconnectAccount}
              onOpenAudit={() => setShowAudit(true)}
              auditCount={audit.length}
            />
            <FieldSelect
              label={t("bridge.my_reading_lang")}
              hint={t("bridge.my_reading_hint")}
              value={myLang}
              onChange={setMyLang}
            />
            <FieldSelect
              label={fill(t("bridge.peer_lang"), { name: active.name })}
              hint={t("bridge.peer_lang_hint")}
              value={active.lang}
              disabled
            />

            <div>
              <div className="text-eyebrow">{t("bridge.persona")}</div>
              <p className="mt-1 text-[11px] text-muted-foreground">
                {t("bridge.persona_hint")} ·{" "}
                {fill(t("bridge.persona_now"), { name: activePersona.name })}
              </p>
              {activePersona.description && (
                <p className="mt-1.5 text-[11.5px] text-muted-foreground">{activePersona.description}</p>
              )}
              <Link
                to="/personas"
                className="mt-2 inline-flex text-[11.5px] font-semibold text-primary hover:underline"
              >
                {t("bridge.manage_personas")} →
              </Link>
            </div>

            <div>
              <div className="text-eyebrow">{t("bridge.delivery", "Delivery")}</div>
              <div className="mt-2 space-y-2 text-[12.5px]">
                <ToggleRow
                  label={t("bridge.auto_inc")}
                  checked={autoIn}
                  onChange={setAutoIn}
                />
                <ToggleRow
                  label={t("bridge.auto_out_label")}
                  checked={autoOut}
                  onChange={setAutoOut}
                />
                <ToggleRow
                  label={t("bridge.auto_reply")}
                  checked={autoReply}
                  onChange={setAutoReply}
                />
                <p className="text-[11px] leading-relaxed text-muted-foreground">
                  {t("bridge.auto_reply_hint")}
                </p>
                <ToggleRow
                  label={t("bridge.show_orig_bubbles")}
                  checked={showOriginals}
                  onChange={setShowOriginals}
                />
              </div>
            </div>

            <div className="rounded-xl border border-border bg-background p-3 space-y-3 text-[12.5px]">
              <div className="flex items-center justify-between">
                <div className="text-eyebrow">{t("bridge.display")}</div>
                <button
                  type="button"
                  onClick={resetDefaults}
                  className="text-[11px] font-semibold text-muted-foreground hover:text-primary"
                >
                  {t("bridge.reset_def")}
                </button>
              </div>
              <SliderRow
                label={t("bridge.fs_dst")}
                value={targetFs}
                min={12}
                max={22}
                suffix="px"
                onChange={(v) => setTargetFs(clampInt(v, 12, 22))}
              />
              <SliderRow
                label={t("bridge.fs_src")}
                value={sourceFs}
                min={10}
                max={16}
                suffix="px"
                onChange={(v) => setSourceFs(clampInt(v, 10, 16))}
              />
              <div>
                <div className="mb-1 text-muted-foreground">{t("bridge.density")}</div>
                <div className="flex gap-1" role="group" aria-label={t("bridge.density")}>
                  {([
                    ["compact", "bridge.density_compact"],
                    ["standard", "bridge.density_standard"],
                    ["comfortable", "bridge.density_comfortable"],
                  ] as const).map(([d, key]) => (
                    <button
                      key={d}
                      type="button"
                      onClick={() => setDensity(d)}
                      aria-pressed={density === d}
                      className={cn(
                        "flex-1 rounded-md border px-2 py-1 text-[11px] font-semibold",
                        density === d
                          ? "border-primary/60 bg-primary/10 text-foreground"
                          : "border-border text-muted-foreground hover:text-foreground",
                      )}
                    >
                      {t(key)}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div>
              <div className="text-eyebrow">{t("bridge.scripts")}</div>
              {!autoOut ? (
                <p className="mt-2 text-[11.5px] text-muted-foreground">
                  {t("bridge.scripts_need_auto_out")}
                </p>
              ) : scripts.length === 0 ? (
                <p className="mt-2 text-[11.5px] text-muted-foreground">{t("bridge.scripts_empty")}</p>
              ) : (
                <ul className="mt-2 space-y-1.5">
                  {scripts.map((s, i) => (
                    <li key={i}>
                      <button
                        type="button"
                        onClick={() => pickScript(i)}
                        className={cn(
                          "w-full rounded-lg border px-2.5 py-2 text-left text-[12px] leading-snug",
                          scriptIdx === i
                            ? "border-primary bg-primary/10 font-semibold text-primary"
                            : "border-border bg-background hover:border-primary/40",
                        )}
                      >
                        {s}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="rounded-xl border border-border bg-background p-3">
              <button
                type="button"
                onClick={() => setLayoutOpen((v) => !v)}
                className="flex w-full items-center justify-between gap-2 text-left"
              >
                <div>
                  <div className="text-eyebrow">{t("bridge.layout")}</div>
                  <div className="mt-1 text-[13px] font-bold">{t("bridge.dividers")}</div>
                </div>
                <ChevronDown
                  className={cn(
                    "h-4 w-4 shrink-0 text-muted-foreground transition-transform",
                    layoutOpen && "rotate-180",
                  )}
                />
              </button>
              {layoutOpen && (
                <div className="mt-3 space-y-3 text-[12px]">
                  <SliderRow
                    label={t("bridge.div_thickness")}
                    value={dividerW}
                    min={2}
                    max={14}
                    suffix="px"
                    onChange={(v) => setDividerW(clampInt(v, 2, 14))}
                  />
                  <SliderRow
                    label={t("bridge.rail_pad")}
                    value={railPad}
                    min={8}
                    max={40}
                    suffix="px"
                    onChange={(v) => setRailPad(clampInt(v, 8, 40))}
                  />
                  <SliderRow
                    label={t("bridge.contacts_w")}
                    value={leftW}
                    min={220}
                    max={420}
                    suffix="px"
                    onChange={(v) => setLeftW(clampInt(v, 220, 420))}
                  />
                  <SliderRow
                    label={t("bridge.settings_w")}
                    value={rightW}
                    min={260}
                    max={560}
                    suffix="px"
                    onChange={(v) => setRightW(clampInt(v, 260, 560))}
                  />
                  <button
                    type="button"
                    onClick={() => { setLeftW(280); setRightW(340); setDividerW(6); setRailPad(20); }}
                    className="mt-1 w-full rounded-md border border-border bg-surface px-2 py-1.5 text-[12px] font-semibold text-muted-foreground hover:text-foreground"
                  >
                    {t("bridge.reset_def")}
                  </button>
                </div>
              )}
            </div>

            <div className="rounded-xl border border-border bg-background/50 p-4">
              <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-wider text-primary">
                <ShieldCheck className="h-3.5 w-3.5" /> {t("bridge.security_chip", "Security")}
              </div>
              <ul className="mt-2 space-y-1.5 text-[12px] text-muted-foreground">
                <li>· {t("bridge.sec_1", "We never store platform passwords or session tokens.")}</li>
                <li>· {t("bridge.sec_2", "Original + translated text stay in your local history.")}</li>
              </ul>
            </div>

            {user && (
              <div className="text-[11px] text-muted-foreground">
                {fill(t("bridge.signed_in"), {
                  name: user.name,
                  tier: user.tier.toUpperCase(),
                })}
              </div>
            )}
          </div>
        </DraggablePanel>
      )}
    </div>
      {showAudit && (
        <AuditDrawer entries={audit} onClose={() => setShowAudit(false)} />
      )}
      {showShortcuts && (
        <ShortcutsDialog onClose={() => setShowShortcuts(false)} />
      )}
      {previewOpen && previewText && (
        <PreviewDialog
          src={previewText.src}
          translated={previewText.translated}
          loading={previewLoading}
          srcLang={languageLabel(myLang)}
          dstLang={languageLabel(active.lang)}
          srcLangCode={myLang}
          dstLangCode={active.lang}
          onClose={() => setPreviewOpen(false)}
          onConfirm={() => { setPreviewOpen(false); sendMessage(); }}
        />
      )}
      {showAddContact && (
        <AddContactDialog
          onClose={() => setShowAddContact(false)}
          onAdd={(c) => {
            setContactsList((prev) => [c, ...prev]);
            setActiveId(c.id);
            toast.success(
              t("bridge.toast_contact_added").replace("{name}", c.name).replace("{platform}", PLATFORM_META[c.platform].label),
            );
          }}
        />
      )}
    </AppShell>
  );
}

function AddContactDialog({
  onClose,
  onAdd,
}: {
  onClose: () => void;
  onAdd: (contact: Contact) => void;
}) {
  const { t } = useI18n();
  const [name, setName] = useState("");
  const [platform, setPlatform] = useState<Platform>("whatsapp");
  const [handle, setHandle] = useState("");
  const [lang, setLang] = useState("ja");

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !handle.trim()) return;
    const colors = [
      "from-primary/40 to-accent/40",
      "from-success/40 to-primary/40",
      "from-warning/40 to-destructive/40",
      "from-accent/40 to-success/40",
    ];
    const newContact: Contact = {
      id: "c_" + Math.random().toString(36).slice(2, 9),
      name: name.trim(),
      platform,
      handle: handle.trim(),
      lang,
      online: true,
      avatarColor: colors[Math.floor(Math.random() * colors.length)],
      seed: [
        `Hello! Nice to connect with you via ${PLATFORM_META[platform].label}.`,
      ],
    };
    onAdd(newContact);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-[2000] flex items-center justify-center p-4">
      <div className="fixed inset-0 bg-background/80 backdrop-blur-sm" onClick={onClose} />
      <div className="relative z-10 w-full max-w-md rounded-2xl border border-border bg-popover p-6 shadow-2xl">
        <div className="flex items-center justify-between border-b border-border pb-3">
          <div>
            <div className="text-eyebrow">{t("bridge.add_contact_eyebrow")}</div>
            <div className="mt-1 text-base font-bold">{t("bridge.add_contact_dialog_title")}</div>
          </div>
          <button onClick={onClose} className="rounded p-1 text-muted-foreground hover:bg-surface hover:text-foreground">
            <X className="h-4 w-4" />
          </button>
        </div>
        <form onSubmit={handleSubmit} className="mt-4 space-y-4 text-xs">
          <div>
            <label className="mb-1 block font-bold text-foreground">{t("bridge.field_contact_name")}</label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={t("bridge.field_contact_name_ph")}
              className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground focus:border-primary focus:outline-none"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block font-bold text-foreground">{t("bridge.field_platform")}</label>
              <select
                value={platform}
                onChange={(e) => setPlatform(e.target.value as Platform)}
                className="w-full rounded-lg border border-border bg-background px-3 py-2 text-xs font-semibold text-foreground focus:border-primary focus:outline-none"
              >
                <option value="whatsapp">WhatsApp</option>
                <option value="telegram">Telegram</option>
                <option value="line">LINE</option>
                <option value="wechat">WeChat</option>
                <option value="signal">Signal</option>
                <option value="discord">Discord</option>
                <option value="messenger">Messenger</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block font-bold text-foreground">{t("bridge.field_peer_lang")}</label>
              <LanguagePicker value={lang} onChange={setLang} tier="pro" />
            </div>
          </div>
          <div>
            <label className="mb-1 block font-bold text-foreground">{t("bridge.field_handle")}</label>
            <input
              type="text"
              required
              value={handle}
              onChange={(e) => setHandle(e.target.value)}
              placeholder={t("bridge.field_handle_ph")}
              className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm font-mono text-foreground focus:border-primary focus:outline-none"
            />
          </div>
          <div className="mt-6 flex items-center justify-end gap-2 pt-2 border-t border-border">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-border bg-surface px-4 py-2 font-semibold text-muted-foreground hover:text-foreground"
            >
              {t("bridge.cancel")}
            </button>
            <button
              type="submit"
              className="rounded-lg bg-primary px-5 py-2 font-bold text-primary-foreground hover:bg-primary/90 shadow-soft"
            >
              {t("bridge.confirm_add_contact")}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

// ---------- Sub components ------------------------------------------------

function BubbleView({
  bubble,
  peerName,
  showOriginals,
  onToggleOriginal,
  onCopy,
  onReplyThis,
  targetFs,
  sourceFs,
  density,
}: {
  bubble: Bubble;
  peerName: string;
  /** Global master switch from DisplayControls / rail / Alt+O */
  showOriginals: boolean;
  onToggleOriginal: () => void;
  onCopy: (text: string, kind: "source" | "target", bubbleId: string) => void;
  onReplyThis?: (text: string) => void;
  targetFs: number;
  sourceFs: number;
  density: "compact" | "standard" | "comfortable";
}) {
  const { t } = useI18n();
  const isOut = bubble.side === "out";
  const translating = bubble.status === "translating";
  const failed = bubble.status === "failed";
  const primaryText = bubble.translated;
  const secondaryText = bubble.original;
  const secondaryLabel = isOut
    ? fill(t("bridge.you_wrote"), { lang: languageLabel(bubble.origLang) })
    : fill(t("bridge.peer_sent"), { name: peerName, lang: languageLabel(bubble.origLang) });

  // Streaming char reveal for the translated text (only on first delivery)
  const [reveal, setReveal] = useState(0);
  const streamedRef = useRef<string>("");
  useEffect(() => {
    if (translating) return;
    if (streamedRef.current === primaryText) {
      setReveal(primaryText.length);
      return;
    }
    streamedRef.current = primaryText;
    setReveal(0);
    if (!primaryText) return;
    const totalMs = Math.min(900, Math.max(180, primaryText.length * 18));
    const stepMs = 20;
    const step = Math.max(1, Math.ceil(primaryText.length / (totalMs / stepMs)));
    const id = window.setInterval(() => {
      setReveal((r) => {
        const next = r + step;
        if (next >= primaryText.length) {
          window.clearInterval(id);
          return primaryText.length;
        }
        return next;
      });
    }, stepMs);
    return () => window.clearInterval(id);
  }, [primaryText, translating]);
  const streamed = primaryText.slice(0, reveal);
  const isStreaming = !translating && reveal < primaryText.length;

  const [copied, setCopied] = useState<"source" | "target" | null>(null);
  const handleCopy = (kind: "source" | "target") => {
    const text = kind === "source" ? secondaryText : primaryText;
    onCopy(text, kind, bubble.id);
    setCopied(kind);
    window.setTimeout(() => setCopied((c) => (c === kind ? null : c)), 1200);
  };

  const bubblePad =
    density === "compact" ? "px-3.5 py-2" : density === "comfortable" ? "px-5 py-3.5" : "px-4 py-2.5";
  const bubbleLh =
    density === "compact" ? "leading-[1.45]" : density === "comfortable" ? "leading-[1.7]" : "leading-[1.55]";

  // Global showOriginals is master (toggle must hide all existing bubbles);
  // per-bubble showOriginal still allows hiding one line when global is on.
  const hasSecondary =
    !translating &&
    !!secondaryText &&
    secondaryText !== primaryText &&
    showOriginals &&
    bubble.showOriginal;

  return (
    <div className={cn("group flex", isOut ? "justify-end" : "justify-start")}>
      <div className={cn("chat-bubble-adaptive flex flex-col gap-1", isOut ? "items-end" : "items-start")}>
        <div
          className={cn(
            "relative rounded-2xl shadow-sm max-w-full",
            bubblePad,
            "[font-variant-east-asian:chws] [text-wrap:pretty] break-words",
            isOut
              ? "chat-bubble-outgoing bg-primary text-primary-foreground rounded-br-sm"
              : "bg-surface-2 text-foreground rounded-bl-sm border border-border",
            failed && "opacity-70 ring-1 ring-destructive/60",
          )}
        >
          {translating ? (
            <div className="min-w-[180px] space-y-1.5">
              <div className="inline-flex items-center gap-2 text-[12.5px] font-normal opacity-80">
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                {isOut
                  ? fill(t("bridge.translating_to"), { lang: languageLabel(bubble.targetLang) })
                  : t("bridge.auto_translating")}
              </div>
              <div className="h-1 w-full overflow-hidden rounded-full bg-foreground/10 dark:bg-foreground/10">
                <div className="h-full w-1/3 animate-[bridge-stream_1.3s_ease-in-out_infinite] rounded-full bg-primary/80" />
              </div>
              <div className="text-[10.5px] opacity-70">{t("bridge.encrypted_stream")}</div>
            </div>
          ) : (
            <>
              {/* Target — the prominent line */}
              <div
                style={{ fontSize: `${targetFs}px` }}
                className={cn(
                  "whitespace-pre-wrap font-medium tracking-[-0.005em]",
                  bubbleLh,
                )}
              >
                {streamed}
                {isStreaming && (
                  <span className="ml-0.5 inline-block h-[1em] w-[2px] -mb-[2px] align-text-bottom bg-current/70 animate-pulse" />
                )}
              </div>

              {/* Source — muted line, inline within same bubble */}
              {hasSecondary && (
                <div
                  style={{ fontSize: `${sourceFs}px` }}
                  className={cn(
                    "mt-1.5 border-t whitespace-pre-wrap leading-[1.45]",
                    isOut
                      ? "border-primary-foreground/20 pt-1.5 text-primary-foreground/70"
                      : "border-border/60 pt-1.5 text-muted-foreground",
                  )}
                  aria-label={secondaryLabel}
                >
                  {secondaryText}
                </div>
              )}

              {/* Inline meta row (time + lang chip) inside the bubble, bottom-right */}
              <div
                className={cn(
                  "mt-1 flex items-center justify-end gap-1.5 text-[10.5px] tabular-nums",
                  isOut ? "text-primary-foreground/70" : "text-muted-foreground",
                )}
              >
                <span className="inline-flex items-center gap-0.5">
                  <Languages className="h-3 w-3" />
                  {bubble.origLang.toUpperCase()} → {bubble.targetLang.toUpperCase()}
                </span>
                <span className="opacity-60">·</span>
                <span>{formatTime(bubble.at)}</span>
              </div>
            </>
          )}
        </div>

        {/* Outside toolbar — status + copy actions, revealed on hover */}
        <div
          className={cn(
            "flex items-center gap-2 text-[10.5px] text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100",
            isOut ? "justify-end" : "justify-start",
          )}
        >
          {bubble.status === "delivered" && (
            <span className="text-success">
              {isOut ? t("bridge.delivered") : t("bridge.translated")}
            </span>
          )}
          {failed && (
            <button
              onClick={bubble.retry}
              className="inline-flex items-center gap-1 text-destructive hover:underline"
            >
              <RefreshCcw className="h-3 w-3" /> {t("bridge.retry")}
            </button>
          )}
          {!translating && (
            <>
              {onReplyThis && !isOut && (
                <button
                  type="button"
                  onClick={() => onReplyThis(secondaryText || primaryText)}
                  title={t("bridge.reply_segment_title")}
                  className="inline-flex items-center gap-1 rounded bg-primary/10 px-1.5 py-0.5 text-primary font-bold hover:bg-primary/20 transition-colors"
                >
                  <MessageSquareQuote className="h-3 w-3" />
                  {t("chat.btn_reply_segment")}
                </button>
              )}
              <button
                type="button"
                onClick={() => handleCopy("target")}
                aria-label={t("bridge.copy_target")}
                title={t("bridge.copy_target")}
                className="inline-flex items-center gap-0.5 rounded px-1 py-0.5 hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                {copied === "target" ? (
                  <Check className="h-3 w-3 text-success" />
                ) : (
                  <Copy className="h-3 w-3" />
                )}
                {t("bridge.copy_target")}
              </button>
              {secondaryText !== primaryText && (
                <button
                  type="button"
                  onClick={() => handleCopy("source")}
                  aria-label={t("bridge.copy_source")}
                  title={t("bridge.copy_source")}
                  className="inline-flex items-center gap-0.5 rounded px-1 py-0.5 hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  {copied === "source" ? (
                    <Check className="h-3 w-3 text-success" />
                  ) : (
                    <Copy className="h-3 w-3" />
                  )}
                  {t("bridge.copy_source")}
                </button>
              )}
            </>
          )}
          <button
            onClick={onToggleOriginal}
            className="rounded p-0.5 text-muted-foreground/70 hover:text-foreground"
            title={t("bridge.toggle_orig")}
            aria-label={t("bridge.toggle_orig")}
          >
            <MoreHorizontal className="h-3 w-3" />
          </button>
        </div>
      </div>
    </div>
  );
}


function FieldSelect({
  label,
  hint,
  value,
  onChange,
  disabled,
}: {
  label: string;
  hint?: string;
  value: string;
  onChange?: (v: string) => void;
  disabled?: boolean;
}) {
  const { t, locale } = useI18n();
  const zhUi = locale.toLowerCase().startsWith("zh");
  return (
    <div className="space-y-1">
      <div className="text-eyebrow text-[13px] font-bold tracking-[0.14em] text-foreground">{label}</div>
      <select
        value={value}
        disabled={disabled}
        onChange={(e) => onChange?.(e.target.value)}
        className="w-full rounded-md border border-border bg-background px-2 py-1 text-[15px] leading-tight disabled:opacity-70"
      >
        {(() => {
          const popularCodes = ["zh", "en", "ja", "ko", "es"];
          const popular = popularCodes.map(c => LANGUAGES.find(l => l.code === c)).filter(Boolean) as typeof LANGUAGES;
          const others = LANGUAGES.filter(l => !popularCodes.includes(l.code));
          const optLabel = (l: (typeof LANGUAGES)[number]) =>
            zhUi ? `${l.native} · ${l.name}` : `${l.name} · ${l.native}`;
          return (
            <>
              <optgroup label={t("bridge.lang_popular")}>
                {popular.map((l) => (
                  <option key={l.code} value={l.code}>
                    {optLabel(l)}
                  </option>
                ))}
              </optgroup>
              <optgroup label={t("bridge.lang_all")}>
                {others.map((l) => (
                  <option key={l.code} value={l.code}>
                    {optLabel(l)}
                  </option>
                ))}
              </optgroup>
            </>
          );
        })()}
      </select>
      {hint && <div className="mt-0.5 text-[11px] text-muted-foreground">{hint}</div>}
    </div>
  );
}

function ToggleRow({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <label className="flex items-center justify-between gap-3 rounded-md border border-border bg-background/60 px-2.5 py-2">
      <span>{label}</span>
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="h-4 w-4 accent-current"
      />
    </label>
  );
}

// ---------- Helpers ------------------------------------------------------

function languageLabel(code: string) {
  const l = LANGUAGES.find((x) => x.code === code);
  return l ? l.native : code.toUpperCase();
}

function formatTime(t: number) {
  const d = new Date(t);
  return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

// ---------- Resizer & connection-rules banner -----------------------------

function clampInt(n: number, min: number, max: number) {
  if (!Number.isFinite(n)) return min;
  return Math.min(max, Math.max(min, Math.round(n)));
}

function ResizeHandle({
  onDrag,
  className,
  label,
  width = 6,
}: {
  onDrag: (dx: number) => void;
  className?: string;
  label: string;
  width?: number;
}) {
  const startX = useRef<number | null>(null);
  const onPointerDown = (e: React.PointerEvent) => {
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
    startX.current = e.clientX;
  };
  const onPointerMove = (e: React.PointerEvent) => {
    if (startX.current === null) return;
    const dx = e.clientX - startX.current;
    if (Math.abs(dx) < 1) return;
    startX.current = e.clientX;
    onDrag(dx);
  };
  const onPointerUp = (e: React.PointerEvent) => {
    startX.current = null;
    (e.target as HTMLElement).releasePointerCapture(e.pointerId);
  };
  return (
    <div
      role="separator"
      aria-orientation="vertical"
      aria-label={label}
      title={label}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      style={{ width }}
      className={cn(
        "group relative shrink-0 cursor-col-resize bg-border/70 transition-colors hover:bg-primary/60",
        className,
      )}
    >
      <div className="pointer-events-none absolute inset-y-0 left-1/2 -translate-x-1/2 flex items-center">
        <div className="grid h-14 w-[6px] place-items-center rounded-full bg-muted-foreground/60 group-hover:bg-primary">
          <GripVertical className="h-3.5 w-3.5 -ml-[3px] text-background/90 group-hover:text-primary-foreground" />
        </div>
      </div>
    </div>
  );
}

function ConnectionRulesBanner({ onHide }: { onHide: () => void }) {
  const { t } = useI18n();
  return (
    <div className="mb-3 rounded-xl border border-primary/25 bg-primary/5 p-4">
      <div className="flex flex-wrap items-start gap-3">
        <div className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-primary/15 text-primary">
          <ShieldCheck className="h-4.5 w-4.5" />
        </div>
        <div className="min-w-0 flex-1 text-[12.5px] leading-relaxed text-muted-foreground">
          <div className="text-[13px] font-bold text-foreground">{t("bridge.rules_title")}</div>
          <ol className="mt-1.5 list-decimal space-y-0.5 pl-4">
            <li>{t("bridge.rules_1")}</li>
            <li>{t("bridge.rules_2")}</li>
            <li>{t("bridge.rules_3")}</li>
            <li>{t("bridge.rules_4")}</li>
          </ol>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <a
              href="/apps"
              className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-1.5 text-[12px] font-bold text-primary-foreground hover:opacity-90"
            >
              {t("bridge.rules_go_apps")}
            </a>
            <a
              href="/settings"
              className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-surface px-3 py-1.5 text-[12px] font-semibold hover:bg-surface-2"
            >
              {t("nav.settings")}
            </a>
          </div>
        </div>
        <button
          type="button"
          onClick={onHide}
          className="rounded-md border border-border bg-surface px-2 py-1 text-[11px] font-semibold text-muted-foreground hover:text-foreground"
        >
          {t("bridge.rules_dismiss")}
        </button>
      </div>
    </div>
  );
}

function SliderRow({
  label, value, min, max, suffix, onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  suffix?: string;
  onChange: (v: number) => void;
}) {
  return (
    <label className="block">
      <div className="mb-1 flex items-center justify-between text-muted-foreground">
        <span>{label}</span>
        <span className="tabular-nums font-mono text-foreground">{value}{suffix ?? ""}</span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="w-full accent-[hsl(var(--primary))]"
      />
    </label>
  );
}

// ---------- Connected accounts + audit -----------------------------------

function ConnectedAccountsCard({
  accounts, onAdd, onDisconnect, onOpenAudit, auditCount,
}: {
  accounts: ConnectedAccount[];
  onAdd: (p: Platform) => void;
  onDisconnect: (id: string) => void;
  onOpenAudit: () => void;
  auditCount: number;
}) {
  const { t } = useI18n();
  const [pickerOpen, setPickerOpen] = useState(false);
  const active = accounts.filter((a) => a.status === "active");
  const revoked = accounts.filter((a) => a.status === "revoked");
  const platforms = Object.keys(ACC_PLATFORM_META) as Platform[];

  return (
    <div className="rounded-xl border border-border bg-background p-3">
      <div className="flex items-center justify-between">
        <div>
          <div className="text-eyebrow">{t("bridge.conn_acc")}</div>
          <div className="mt-1 text-[13px] font-bold">
            {fill(t("bridge.accounts_active"), { n: active.length, m: revoked.length })}
          </div>
        </div>
        <button
          type="button"
          onClick={onOpenAudit}
          className="inline-flex items-center gap-1 rounded-md border border-border bg-surface px-2 py-1 text-[11px] font-semibold text-muted-foreground hover:text-foreground"
          title={t("bridge.audit")}
        >
          <HistoryIcon className="h-3.5 w-3.5" /> {t("bridge.audit")} · {auditCount}
        </button>
      </div>

      <ul className="mt-3 space-y-1.5">
        {active.length === 0 && (
          <li className="rounded-md border border-dashed border-border bg-surface/50 px-2.5 py-2 text-[12px] text-muted-foreground">
            {t("bridge.accounts_empty")}
          </li>
        )}
        {active.map((a) => {
          const meta = ACC_PLATFORM_META[a.platform];
          return (
            <li
              key={a.id}
              className="flex items-center justify-between gap-2 rounded-md border border-border bg-surface px-2.5 py-1.5"
            >
              <div className="min-w-0">
                <div className="truncate text-[12.5px] font-semibold text-foreground">
                  {meta.name}
                  <span className="ml-1.5 text-muted-foreground">{a.handle}</span>
                </div>
                <div className="text-[11px] text-muted-foreground">
                  {fill(t("bridge.accounts_connected"), {
                    date: new Date(a.connectedAt).toLocaleDateString(),
                  })}
                </div>
              </div>
              <button
                type="button"
                onClick={() => onDisconnect(a.id)}
                className="inline-flex items-center gap-1 rounded-md border border-border bg-background px-2 py-1 text-[11px] font-semibold text-muted-foreground hover:border-destructive/60 hover:text-destructive"
                title={t("bridge.accounts_disconnect")}
              >
                <Unplug className="h-3.5 w-3.5" /> {t("bridge.accounts_disconnect")}
              </button>
            </li>
          );
        })}
      </ul>

      <div className="mt-3">
        <button
          type="button"
          onClick={() => setPickerOpen((v) => !v)}
          className="inline-flex w-full items-center justify-center gap-1.5 rounded-md border border-primary/40 bg-primary/10 px-2 py-1.5 text-[12px] font-bold text-primary hover:bg-primary/15"
        >
          <Plus className="h-3.5 w-3.5" />
          {t("bridge.accounts_add")}
        </button>
        {pickerOpen && (
          <div className="mt-2 grid grid-cols-2 gap-1.5">
            {platforms.map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => { onAdd(p); setPickerOpen(false); }}
                className="rounded-md border border-border bg-surface px-2 py-1.5 text-[11.5px] font-semibold text-foreground hover:border-primary/60 hover:text-primary"
              >
                + {ACC_PLATFORM_META[p].name}
              </button>
            ))}
          </div>
        )}
        <p className="mt-2 text-[11px] leading-relaxed text-muted-foreground">
          {t("bridge.accounts_hint")}
        </p>
      </div>

      {revoked.length > 0 && (
        <details className="mt-3">
          <summary className="cursor-pointer text-[11.5px] font-semibold text-muted-foreground hover:text-foreground">
            {fill(t("bridge.accounts_revoked"), { n: revoked.length })}
          </summary>
          <ul className="mt-1.5 space-y-1">
            {revoked.map((a) => (
              <li key={a.id} className="flex items-center justify-between rounded-md bg-surface/60 px-2 py-1 text-[11.5px] text-muted-foreground">
                <span className="truncate">
                  {ACC_PLATFORM_META[a.platform].name} · {a.handle}
                </span>
                <span className="tabular-nums">{new Date(a.connectedAt).toLocaleDateString()}</span>
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}

function AuditDrawer({
  entries, onClose,
}: {
  entries: AuditEntry[];
  onClose: () => void;
}) {
  const { t } = useI18n();
  return (
    <div className="fixed inset-0 z-50 flex">
      <button
        aria-label={t("bridge.audit_close")}
        onClick={onClose}
        className="flex-1 bg-foreground/40 backdrop-blur-sm"
      />
      <aside className="flex h-full w-full max-w-md flex-col border-l border-border bg-background shadow-xl">
        <header className="flex items-center justify-between border-b border-border px-5 py-4">
          <div>
            <div className="text-eyebrow">{t("bridge.audit")}</div>
            <div className="mt-1 text-[15px] font-bold">{t("bridge.audit_title")}</div>
          </div>
          <button
            onClick={onClose}
            aria-label={t("bridge.close")}
            className="rounded-md border border-border bg-surface p-1.5 text-muted-foreground hover:text-foreground"
          >
            <X className="h-4 w-4" />
          </button>
        </header>
        <div className="flex-1 overflow-y-auto p-5">
          {entries.length === 0 ? (
            <p className="rounded-md border border-dashed border-border bg-surface/50 p-4 text-[12.5px] text-muted-foreground">
              {t("bridge.audit_empty")}
            </p>
          ) : (
            <ol className="space-y-2">
              {entries.map((e) => (
                <li key={e.id} className="rounded-md border border-border bg-surface px-3 py-2">
                  <div className="flex items-center justify-between text-[12.5px]">
                    <span className={cn(
                      "inline-flex items-center gap-1 font-bold",
                      e.action === "connected" ? "text-primary" : "text-destructive",
                    )}>
                      {e.action === "connected" ? <Plus className="h-3.5 w-3.5" /> : <Unplug className="h-3.5 w-3.5" />}
                      {e.action}
                    </span>
                    <span className="tabular-nums text-[11px] text-muted-foreground">
                      {new Date(e.at).toLocaleString()}
                    </span>
                  </div>
                  <div className="mt-1 text-[12.5px] font-semibold text-foreground">
                    {ACC_PLATFORM_META[e.platform].name} · {e.handle}
                  </div>
                  <div className="mt-0.5 text-[11.5px] text-muted-foreground">
                    {t("bridge.audit_actor")}: <span className="font-mono">{e.actor}</span>
                    {e.reason ? <> · {e.reason}</> : null}
                  </div>
                </li>
              ))}
            </ol>
          )}
        </div>
        <footer className="border-t border-border px-5 py-3 text-[11px] text-muted-foreground">
          {t("bridge.audit_footer")}
        </footer>
      </aside>
    </div>
  );
}

// ---------- Vertical resize + dialogs -----------------------------------

function VerticalResizeHandle({
  onDrag,
  height = 8,
  label,
}: {
  onDrag: (dy: number) => void;
  height?: number;
  label: string;
}) {
  const startY = useRef<number | null>(null);
  const onPointerDown = (e: React.PointerEvent) => {
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
    startY.current = e.clientY;
  };
  const onPointerMove = (e: React.PointerEvent) => {
    if (startY.current === null) return;
    const dy = e.clientY - startY.current;
    if (Math.abs(dy) < 1) return;
    startY.current = e.clientY;
    onDrag(dy);
  };
  const onPointerUp = (e: React.PointerEvent) => {
    startY.current = null;
    (e.target as HTMLElement).releasePointerCapture(e.pointerId);
  };
  return (
    <div
      role="separator"
      aria-orientation="horizontal"
      aria-label={label}
      title={label}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      style={{ height }}
      className="group relative shrink-0 cursor-row-resize bg-border/60 transition-colors hover:bg-primary/50"
    >
      <div className="pointer-events-none absolute inset-x-0 top-1/2 -translate-y-1/2 flex items-center justify-center">
        <div className="h-[3px] w-10 rounded-full bg-muted-foreground/50 group-hover:bg-primary" />
      </div>
    </div>
  );
}

function ShortcutsDialog({ onClose }: { onClose: () => void }) {
  const { t } = useI18n();
  const rows: Array<[string, string]> = [
    ["Alt + 1", t("bridge.kb.1")],
    ["Alt + 2", t("bridge.kb.2")],
    ["Alt + 3", t("bridge.kb.3")],
    ["Alt + F", t("bridge.kb.f")],
    ["Alt + P", t("bridge.kb.p")],
    ["Alt + Enter", t("bridge.kb.enter")],
    ["Alt + I", t("bridge.kb.i")],
    ["Alt + O", t("bridge.kb.o")],
    ["Alt + =", t("bridge.kb.plus")],
    ["Alt + -", t("bridge.kb.minus")],
    ["Alt + R", t("bridge.kb.r")],
    ["Alt + /", t("bridge.kb.slash")],
    ["Shift + Enter", t("bridge.kb.shift_enter")],
  ];
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-foreground/50 p-4 backdrop-blur-sm">
      <div className="w-full max-w-md rounded-2xl border border-border bg-background shadow-2xl">
        <div className="flex items-center justify-between border-b border-border px-5 py-3">
          <div className="flex items-center gap-2">
            <Keyboard className="h-4 w-4 text-primary" />
            <div className="text-[14px] font-bold">{t("bridge.kb_title")}</div>
          </div>
          <button
            onClick={onClose}
            aria-label={t("bridge.close")}
            className="rounded-md border border-border bg-surface p-1.5 text-muted-foreground hover:text-foreground"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <ul className="max-h-[60vh] divide-y divide-border overflow-y-auto">
          {rows.map(([k, v]) => (
            <li key={k} className="flex items-center justify-between gap-3 px-5 py-2.5 text-[12.5px]">
              <span className="text-muted-foreground">{v}</span>
              <kbd className="rounded-md border border-border bg-surface px-2 py-1 font-mono text-[11px] font-bold text-foreground">
                {k}
              </kbd>
            </li>
          ))}
        </ul>
        <div className="border-t border-border px-5 py-3 text-[11px] text-muted-foreground">
          {t("bridge.kb_footer")}
        </div>
      </div>
    </div>
  );
}

function PreviewDialog({
  src, translated, loading, srcLang, dstLang, srcLangCode, dstLangCode, onClose, onConfirm,
}: {
  src: string;
  translated: string;
  loading: boolean;
  srcLang: string;
  dstLang: string;
  srcLangCode: string;
  dstLangCode: string;
  onClose: () => void;
  onConfirm: () => void;
}) {
  const { t } = useI18n();
  const toast = useToast();
  const [backText, setBackText] = useState("");
  const [backLoading, setBackLoading] = useState(false);
  const [backError, setBackError] = useState(false);
  const canBack = Boolean(translated.trim()) && !loading && srcLangCode !== dstLangCode;

  useEffect(() => {
    setBackText("");
    setBackError(false);
    setBackLoading(false);
  }, [translated, src]);

  const runBackTranslate = async () => {
    const text = translated.trim();
    if (!text || backLoading) return;
    setBackLoading(true);
    setBackError(false);
    try {
      const res = await apiTranslate({
        text,
        source: dstLangCode,
        target: srcLangCode,
        tone: "natural",
        mode: "translate",
      });
      setBackText(res.translated || "");
      if (!res.translated) setBackError(true);
    } catch {
      setBackText("");
      setBackError(true);
      toast.error(t("bridge.preview_back_fail"));
    } finally {
      setBackLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-foreground/50 p-4 backdrop-blur-sm">
      <div className="flex max-h-[92vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-border bg-background shadow-2xl">
        <div className="flex shrink-0 items-center justify-between border-b border-border px-5 py-3">
          <div className="flex items-center gap-2">
            <FileSearch className="h-4 w-4 text-primary" />
            <div className="text-[14px] font-bold">
              {fill(t("bridge.preview_title"), { src: srcLang, dst: dstLang })}
            </div>
          </div>
          <button
            onClick={onClose}
            aria-label={t("bridge.close")}
            className="rounded-md border border-border bg-surface p-1.5 text-muted-foreground hover:text-foreground"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto">
          <div className="grid gap-4 p-5 sm:grid-cols-2 sm:items-stretch">
            <div className="flex min-h-0 flex-col">
              <div className="text-eyebrow mb-1.5">{fill(t("bridge.preview_src"), { lang: srcLang })}</div>
              <div className="max-h-[36vh] min-h-[7rem] overflow-y-auto overflow-x-hidden break-words whitespace-pre-wrap rounded-lg border border-border bg-surface/60 p-3 text-[14px] leading-relaxed sm:h-64 sm:max-h-none sm:min-h-0">
                {src}
              </div>
            </div>
            <div className="flex min-h-0 flex-col">
              <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
                <div className="text-eyebrow">{fill(t("bridge.preview_dst"), { lang: dstLang })}</div>
                <button
                  type="button"
                  onClick={runBackTranslate}
                  disabled={!canBack || backLoading}
                  title={t("bridge.preview_back_title")}
                  className="inline-flex items-center gap-1 rounded-md border border-border bg-surface px-2 py-0.5 text-[11px] font-semibold text-foreground hover:border-primary/50 hover:text-primary disabled:opacity-40"
                >
                  {backLoading ? <Loader2 className="h-3 w-3 animate-spin" /> : <Languages className="h-3 w-3" />}
                  {t("bridge.preview_back")}
                </button>
              </div>
              <div className="max-h-[36vh] min-h-[7rem] overflow-y-auto overflow-x-hidden break-words whitespace-pre-wrap rounded-lg border border-primary/40 bg-primary/5 p-3 text-[16px] font-medium leading-relaxed sm:h-64 sm:max-h-none sm:min-h-0">
                {loading ? (
                  <span className="inline-flex items-center gap-2 text-muted-foreground">
                    <Loader2 className="h-4 w-4 animate-spin" /> {t("bridge.preview_loading")}
                  </span>
                ) : translated || <span className="text-muted-foreground">{t("bridge.preview_empty")}</span>}
              </div>
              {(backLoading || backText || backError) && (
                <div className="mt-2 rounded-lg border border-dashed border-border bg-surface/40 p-2.5">
                  <div className="mb-1 text-[11px] font-semibold text-muted-foreground">
                    {fill(t("bridge.preview_back_label"), { lang: srcLang })}
                  </div>
                  <div className="max-h-28 overflow-y-auto overflow-x-hidden break-words whitespace-pre-wrap text-[13px] leading-relaxed text-foreground">
                    {backLoading ? (
                      <span className="inline-flex items-center gap-1.5 text-muted-foreground">
                        <Loader2 className="h-3.5 w-3.5 animate-spin" /> {t("bridge.preview_back_loading")}
                      </span>
                    ) : backError ? (
                      <span className="text-muted-foreground">{t("bridge.preview_back_fail")}</span>
                    ) : (
                      backText
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
          <div className="border-t border-border/60 px-5 pb-3 text-[11px] leading-relaxed text-muted-foreground">
            {t("bridge.preview_chars_brief")}{" "}
            <Link to="/plans" hash="chars-billing" className="font-semibold text-primary underline-offset-2 hover:underline">
              {t("bridge.preview_chars_link")}
            </Link>
          </div>
        </div>
        <div className="flex shrink-0 flex-col gap-2 border-t border-border bg-surface/50 px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:gap-3 sm:px-5">
          <div className="text-[11.5px] text-muted-foreground sm:min-w-0 sm:flex-1">
            {t("bridge.preview_hint")}
          </div>
          <div className="flex w-full flex-col gap-1.5 sm:w-auto sm:flex-row sm:gap-2">
            <button
              onClick={onClose}
              className="w-full rounded-md border border-border bg-background px-3 py-2 text-center text-[12.5px] font-semibold hover:border-primary/60 sm:w-auto sm:py-1.5"
            >
              {t("bridge.preview_edit")}
            </button>
            <button
              onClick={onConfirm}
              disabled={loading || !translated}
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-md bg-primary px-3 py-2 text-[12.5px] font-bold text-primary-foreground hover:brightness-110 disabled:opacity-50 sm:w-auto sm:py-1.5"
            >
              <Send className="h-3.5 w-3.5 shrink-0" /> {t("bridge.preview_confirm")}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
