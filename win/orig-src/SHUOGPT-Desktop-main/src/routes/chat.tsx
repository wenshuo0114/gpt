import { createFileRoute } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  GripVertical,
  Loader2,
  PanelRightClose,
  PanelRightOpen,
  Send,
  Sparkles,
  User2,
  Languages,
  MessageSquare,
  Copy,
  Check,
  FileSearch,
  Search,
  X,
} from "lucide-react";
import { AppShell } from "@/components/app-shell";
import { LanguagePicker } from "@/components/language-picker";
import { type Density } from "@/components/display-controls";
import { useI18n } from "@/lib/i18n";
import { useAppStore } from "@/lib/app-store";
import { api, type PersonaDto } from "@/lib/api-client";
import { apiTranslate } from "@/lib/mock-api";
import { useToast } from "@/components/toast";
import { PlatformIcon, PlatformBadge } from "@/components/platform-icon";
import { TONE_PRESETS, MAX_TONE_LENGTH } from "@/lib/tone";
import { workbenchUrl } from "@/lib/site-config";
import { cn } from "@/lib/utils";

type WorkMode = "translate" | "reply";

/** Emotion instruction sent to the AI persona engine — value stays Chinese (model instruction); label is i18n'd. */
const EMOTION_PRESETS: { value: string; key: string }[] = [
  { value: "共情真诚", key: "empathetic" },
  { value: "热情积极", key: "enthusiastic" },
  { value: "克制礼貌", key: "reserved" },
  { value: "轻松幽默", key: "humorous" },
  { value: "安抚安慰", key: "comforting" },
];
const EMOTION_DEFAULT = EMOTION_PRESETS[0].value;
const EMOJI_OPTIONS: { id: "none" | "light" | "rich" }[] = [
  { id: "none" },
  { id: "light" },
  { id: "rich" },
];

export const Route = createFileRoute("/chat")({
    component: ChatPage,
  head: () => ({
    meta: [
      { title: "Simulated Chat · SHUOGPT" },
      { name: "robots", content: "noindex,nofollow" },
      { name: "description", content: "Chat across languages with persona routing, resizable panels and global shortcuts." },
      { property: "og:title", content: "Multilingual Chat · SHUOGPT" },
      { property: "og:description", content: "Chat across languages with persona routing, resizable panels and global shortcuts." },
      { property: "og:url", content: workbenchUrl("/chat") },
      { property: "og:type", content: "website" },
    ],
    links: [{ rel: "canonical", href: workbenchUrl("/chat") }],
  }),
});

export type DeviceType = "mobile" | "desktop" | "web";

interface Contact {
  id: string;
  name: string;
  handle: string;
  lang: string;
  color: string;
  status: string;
  platform: "whatsapp" | "telegram" | "wechat" | "line" | "signal" | "messenger";
  device: DeviceType;
  deviceModel: string;
  /** 演示未读提醒条数（真连后由会话同步） */
  unread?: number;
}

export const DEVICE_META: Record<DeviceType, { labelKey: string; icon: string; badgeClass: string }> = {
  mobile: { labelKey: "chat.device.mobile", icon: "📱", badgeClass: "bg-emerald-500/15 text-emerald-600 border-emerald-500/30" },
  desktop: { labelKey: "chat.device.desktop", icon: "💻", badgeClass: "bg-blue-500/15 text-blue-600 border-blue-500/30" },
  web: { labelKey: "chat.device.web", icon: "🌐", badgeClass: "bg-purple-500/15 text-purple-600 border-purple-500/30" },
};

/** `label` is `""` for the "all" entry — display text comes from `t("chat.platform_all")` at render time. */
const PLATFORM_RAIL: {
  id: "all" | Contact["platform"];
  label: string;
  mark?: string;
}[] = [
  { id: "all", label: "" },
  { id: "whatsapp", label: "WhatsApp", mark: "bg-[#25D366] text-white" },
  { id: "telegram", label: "Telegram", mark: "bg-[#229ED9] text-white" },
  { id: "wechat", label: "WeChat", mark: "bg-[#07C160] text-white" },
  { id: "line", label: "LINE", mark: "bg-[#00B900] text-white" },
  { id: "signal", label: "Signal", mark: "bg-[#3A76F0] text-white" },
  { id: "messenger", label: "Messenger", mark: "bg-[#0084FF] text-white" },
];

const CONTACTS: Contact[] = [
  { id: "c1", name: "Yuki Tanaka", handle: "@yuki_t", lang: "ja", color: "from-emerald-500/30 to-teal-500/30", status: "Osaka · Sales", platform: "whatsapp", device: "mobile", deviceModel: "iPhone 15 Pro (App)", unread: 3 },
  { id: "c2", name: "Somchai P.", handle: "somchai88", lang: "th", color: "from-sky-500/30 to-blue-500/30", status: "Bangkok · Ops", platform: "telegram", device: "desktop", deviceModel: "Windows Client v4.8", unread: 1 },
  { id: "c3", name: "Elena Rossi", handle: "@e.rossi", lang: "it", color: "from-green-600/30 to-emerald-600/30", status: "Milan · Design", platform: "wechat", device: "web", deviceModel: "macOS Chrome (Web)", unread: 0 },
  { id: "c4", name: "Ahmad Faisal", handle: "afaisal", lang: "ar", color: "from-blue-600/30 to-indigo-600/30", status: "Dubai · BD", platform: "messenger", device: "mobile", deviceModel: "Android Galaxy S24", unread: 5 },
  { id: "c5", name: "Kim Ji-woo", handle: "@jiwoo.k", lang: "ko", color: "from-emerald-400/30 to-green-500/30", status: "Seoul · PM", platform: "line", device: "desktop", deviceModel: "macOS Client", unread: 2 },
  { id: "c6", name: "Noah Berg", handle: "+49 170 0001122", lang: "de", color: "from-indigo-500/30 to-blue-500/30", status: "Berlin · Legal", platform: "signal", device: "mobile", deviceModel: "Pixel 8", unread: 0 },
];

interface Msg {
  id: string;
  from: "me" | "them";
  text: string;
  translated?: string;
  time: string;
}

const LS_KEY = "shuogpt.chat.layout.v1";

function ChatPage() {
  const { t } = useI18n();
  const { user } = useAppStore();
  const tier = user?.tier ?? "free";
  const [platformTab, setPlatformTab] = useState<string>("all");
  const [query, setQuery] = useState("");
  const filteredContacts = useMemo(() => {
    const q = query.trim().toLowerCase();
    return CONTACTS.filter((c) => {
      if (platformTab !== "all" && c.platform !== platformTab) return false;
      if (!q) return true;
      return (
        c.name.toLowerCase().includes(q) ||
        c.handle.toLowerCase().includes(q) ||
        c.platform.toLowerCase().includes(q)
      );
    });
  }, [platformTab, query]);

  const platformStats = useMemo(() => {
    const stats: Record<string, { people: number; unread: number }> = {
      all: { people: CONTACTS.length, unread: 0 },
    };
    for (const c of CONTACTS) {
      const u = c.unread ?? 0;
      stats.all.unread += u;
      if (!stats[c.platform]) stats[c.platform] = { people: 0, unread: 0 };
      stats[c.platform].people += 1;
      stats[c.platform].unread += u;
    }
    return stats;
  }, []);

  const [customPersonas, setCustomPersonas] = useState<PersonaDto[]>([]);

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
    const onRefresh = () => void loadCustoms();
    window.addEventListener("focus", onRefresh);
    window.addEventListener("persona-updated", onRefresh);
    return () => {
      cancelled = true;
      window.removeEventListener("focus", onRefresh);
      window.removeEventListener("persona-updated", onRefresh);
    };
  }, []);

  const personaOptions = useMemo(() => {
    const builtins = [
      { id: "support", zh: t("chat.persona_preset.support") },
      { id: "sales", zh: t("chat.persona_preset.sales") },
      { id: "neutral", zh: t("chat.persona_preset.neutral") },
    ];
    const customs = customPersonas.map((c) => ({
      id: c.id,
      zh: `${c.name} (${t("chat.persona_preset.custom_suffix")})`,
    }));
    return [...builtins, ...customs];
  }, [customPersonas, t]);

  const [activeId, setActiveId] = useState(CONTACTS[0].id);
  const contact = useMemo(() => CONTACTS.find((c) => c.id === activeId) ?? CONTACTS[0], [activeId]);

  useEffect(() => {
    if (filteredContacts.length === 0) return;
    if (!filteredContacts.some((c) => c.id === activeId)) {
      setActiveId(filteredContacts[0].id);
    }
  }, [platformTab, filteredContacts, activeId]);

  /** 我输入草稿用的语言 */
  const [sendLang, setSendLang] = useState("zh");
  /** 按联系人记忆「对方看到的语言」——不再每次点联系人就强行改回日语 */
  const [recvLangByContact, setRecvLangByContact] = useState<Record<string, string>>({});
  const recvLang = recvLangByContact[activeId] ?? contact.lang;
  const setRecvLang = useCallback(
    (code: string) => {
      setRecvLangByContact((prev) => ({ ...prev, [activeId]: code }));
    },
    [activeId],
  );
  const [persona, setPersona] = useState("support");
  const [memory, setMemory] = useState(true);
  const [draft, setDraft] = useState("");
  const [preview, setPreview] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  /** translate = 把我输入的话译成对方语言；reply = 粘贴客户话 → 生成对答草稿 */
  const [mode, setMode] = useState<WorkMode>("translate");
  const [toneMode, setToneMode] = useState<string>("friendly");
  const [customTone, setCustomTone] = useState("");
  const tone = toneMode === "custom" ? customTone : toneMode;
  const [emotion, setEmotion] = useState("共情真诚");
  const [emoji, setEmoji] = useState<"none" | "light" | "rich">("light");
  const [copiedPreview, setCopiedPreview] = useState(false);

  // Layout state
  const initial = (() => {
    try {
      return JSON.parse(localStorage.getItem(LS_KEY) || "{}");
    } catch {
      return {};
    }
  })();
  const [leftW, setLeftW] = useState<number>(initial.leftW ?? 280);
  const [rightW, setRightW] = useState<number>(initial.rightW ?? 320);
  const [rightOpen, setRightOpen] = useState<boolean>(initial.rightOpen ?? true);
  const [composerH, setComposerH] = useState<number>(() => {
    const raw = Number(initial.composerH);
    // 旧版把整栏高度存成 160–200；现与桥接一样只记输入框高度
    if (!Number.isFinite(raw) || raw >= 160) return 42;
    return Math.max(40, Math.min(220, raw));
  });

  useEffect(() => {
    localStorage.setItem(LS_KEY, JSON.stringify({ leftW, rightW, rightOpen, composerH }));
  }, [leftW, rightW, rightOpen, composerH]);

  // Display prefs (shared shape with Live Bridge)
  const toast = useToast();
  const clampInt = (v: number, lo: number, hi: number) =>
    Math.max(lo, Math.min(hi, Math.round(v)));
  const [targetFs, setTargetFs] = useState<number>(() => {
    if (typeof localStorage === "undefined") return 15;
    return clampInt(Number(localStorage.getItem("mgpt.chat.targetFs")) || 15, 12, 22);
  });
  const [sourceFs, setSourceFs] = useState<number>(() => {
    if (typeof localStorage === "undefined") return 11;
    return clampInt(Number(localStorage.getItem("mgpt.chat.sourceFs")) || 11, 10, 16);
  });
  const [density, setDensity] = useState<Density>(() => {
    if (typeof localStorage === "undefined") return "standard";
    const v = localStorage.getItem("mgpt.chat.density");
    return v === "compact" || v === "comfortable" ? (v as Density) : "standard";
  });
  const [showOriginals, setShowOriginals] = useState<boolean>(() => {
    if (typeof localStorage === "undefined") return true;
    return localStorage.getItem("mgpt.chat.showOrig") !== "0";
  });
  useEffect(() => { localStorage.setItem("mgpt.chat.targetFs", String(targetFs)); }, [targetFs]);
  useEffect(() => { localStorage.setItem("mgpt.chat.sourceFs", String(sourceFs)); }, [sourceFs]);
  useEffect(() => { localStorage.setItem("mgpt.chat.density", density); }, [density]);
  useEffect(() => { localStorage.setItem("mgpt.chat.showOrig", showOriginals ? "1" : "0"); }, [showOriginals]);
  const resetDisplay = () => {
    setTargetFs(15);
    setSourceFs(11);
    setDensity("standard");
    setShowOriginals(true);
    toast.success(t("chat.toast_display_reset"));
  };

  const [msgs, setMsgs] = useState<Msg[]>([
    { id: "m1", from: "them", text: "こんにちは！サンプル契約書を確認しました。", translated: "Hello! I've reviewed the sample contract.", time: "10:41" },
    { id: "m2", from: "me", text: "Great — let's schedule a call tomorrow.", translated: "了解！明日ミーティングを設定しましょう。", time: "10:42" },
  ]);

  const runAi = async (text: string) => {
    if (mode === "reply") {
      // 对话回复：客户原文 → 对答草稿，必须用「对方看到的语言」
      return apiTranslate({
        text,
        source: "auto",
        target: recvLang,
        persona,
        tone,
        mode: "reply",
        emotion,
        emoji,
      });
    }
    // 直接翻译：
    // source = 我写的语言(sendLang)
    // target = 对方看到的语言(recvLang) —— 选中文则必须出中文
    return apiTranslate({
      text,
      source: sendLang || "auto",
      target: recvLang,
      persona,
      tone,
      mode: "translate",
    });
  };

  const [previewZh, setPreviewZh] = useState<string | null>(null);
  const [translatingZh, setTranslatingZh] = useState(false);
  const [showZh, setShowZh] = useState(true);

  const fetchPreviewZhInternal = async (foreignText: string, fromLang: string) => {
    if (!foreignText || fromLang === "zh") {
      setPreviewZh(null);
      return;
    }
    setTranslatingZh(true);
    setShowZh(true);
    try {
      const res = await apiTranslate({
        text: foreignText,
        source: fromLang,
        target: "zh",
        mode: "translate",
      });
      setPreviewZh(res.translated);
    } catch {
      setPreviewZh(null);
    } finally {
      setTranslatingZh(false);
    }
  };

  const generatePreview = async () => {
    if (!draft.trim()) return;
    setLoading(true);
    setPreviewZh(null);
    try {
      const res = await runAi(draft);
      setPreview(res.translated);
      if (recvLang !== "zh") {
        void fetchPreviewZhInternal(res.translated, recvLang);
      }
    } catch (e) {
      const msg = e instanceof Error ? e.message : t("tr.error_generic");
      setPreview(msg);
    } finally {
      setLoading(false);
    }
  };

  /** 用会话里最后一条客户消息生成回复草稿 */
  const replyToLastCustomer = async () => {
    const lastThem = [...msgs].reverse().find((m) => m.from === "them");
    if (!lastThem) {
      toast.error(t("chat.toast_no_customer_title"), t("chat.toast_no_customer_desc"));
      return;
    }
    setMode("reply");
    setDraft(lastThem.text);
    setLoading(true);
    setPreview(null);
    setPreviewZh(null);
    try {
      const res = await apiTranslate({
        text: lastThem.text,
        source: "auto",
        target: recvLang,
        persona,
        tone,
        mode: "reply",
        emotion,
        emoji,
      });
      setPreview(res.translated);
      if (recvLang !== "zh") {
        void fetchPreviewZhInternal(res.translated, recvLang);
      }
    } catch (e) {
      toast.error(t("chat.toast_generate_fail_title"), e instanceof Error ? e.message : t("tr.error_generic"));
    } finally {
      setLoading(false);
    }
  };

  const copyPreview = async () => {
    if (!preview) return;
    try {
      await navigator.clipboard.writeText(preview);
      setCopiedPreview(true);
      setTimeout(() => setCopiedPreview(false), 1500);
    } catch {
      toast.error(t("chat.toast_copy_fail_title"), t("chat.toast_copy_fail_desc"));
    }
  };

  const send = async () => {
    if (!draft.trim() && !preview?.trim()) return;
    let translated = preview;
    if (!translated && draft.trim()) {
      setLoading(true);
      try {
        const res = await runAi(draft);
        translated = res.translated;
      } catch (e) {
        translated = e instanceof Error ? e.message : "(translation failed)";
      } finally {
        setLoading(false);
      }
    }
    const t1 = new Date();
    if (mode === "reply") {
      // 对答模式：气泡主文 = 生成的回复（发出去的内容）
      setMsgs((m) => [
        ...m,
        {
          id: "m" + Math.random().toString(36).slice(2, 6),
          from: "me",
          text: draft.trim() || t("chat.customer_original_fallback"),
          translated: translated ?? undefined,
          time: `${t1.getHours()}:${String(t1.getMinutes()).padStart(2, "0")}`,
        },
      ]);
    } else {
      setMsgs((m) => [
        ...m,
        {
          id: "m" + Math.random().toString(36).slice(2, 6),
          from: "me",
          text: draft,
          translated: translated ?? undefined,
          time: `${t1.getHours()}:${String(t1.getMinutes()).padStart(2, "0")}`,
        },
      ]);
    }
    setDraft("");
    setPreview(null);
  };

  return (
    <AppShell title={t("nav.chat")} subtitle={`${contact.name} · ${recvLang.toUpperCase()}`}>
      <div className="flex h-[calc(100vh-4rem-3.5rem)] min-h-0 w-full">
        {/* Contacts：左侧软件轨 + 会话列表（不再用下拉） */}
        <aside
          className="hidden shrink-0 lg:flex min-h-0 border-r border-border bg-surface-2/40"
          style={{ width: leftW }}
        >
          <nav
            className="flex w-14 shrink-0 flex-col items-center gap-1 border-r border-border/80 bg-surface/80 py-2"
            aria-label={t("chat.aria_platform_rail")}
          >
            {PLATFORM_RAIL.map((p) => {
              const st = platformStats[p.id] ?? { people: 0, unread: 0 };
              const active = platformTab === p.id;
              const empty = p.id !== "all" && st.people === 0;
              const railLabel = p.id === "all" ? t("chat.platform_all") : p.label;
              return (
                <button
                  key={p.id}
                  type="button"
                  disabled={empty}
                  onClick={() => setPlatformTab(p.id)}
                  title={t("chat.platform_tip")
                    .replace("{name}", railLabel)
                    .replace("{sessions}", String(st.people))
                    .replace("{unread}", String(st.unread))}
                  className={cn(
                    "relative flex h-10 w-10 items-center justify-center rounded-xl transition-colors",
                    empty && "opacity-35 cursor-not-allowed",
                    active
                      ? "bg-primary/15 ring-1 ring-primary/40 text-primary"
                      : "text-muted-foreground hover:bg-muted hover:text-foreground",
                  )}
                >
                  {p.id === "all" ? (
                    <span className="text-[11px] font-bold tracking-tight">{t("chat.platform_all_short")}</span>
                  ) : (
                    <span
                      className={cn(
                        "flex h-7 w-7 items-center justify-center rounded-full shadow-xs",
                        p.mark,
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
                  {st.unread > 0 && (
                    <span className="absolute -right-0.5 -top-0.5 min-w-[16px] rounded-full bg-destructive px-1 text-center text-[9px] font-bold leading-[14px] text-destructive-foreground shadow-xs">
                      {st.unread > 99 ? "99+" : st.unread}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
            <div className="flex items-center gap-1.5 px-2.5 pt-2 pb-1">
              <span className="shrink-0 text-[12px] font-bold text-foreground">
                {t("chat.contacts")}
              </span>
              <span className="min-w-0 truncate text-[10.5px] font-semibold text-muted-foreground">
                {platformTab === "all"
                  ? t("chat.people_count").replace("{name}", t("chat.platform_all")).replace("{n}", String(platformStats.all.people))
                  : t("chat.people_count")
                      .replace("{name}", PLATFORM_RAIL.find((x) => x.id === platformTab)?.label ?? platformTab)
                      .replace("{n}", String(platformStats[platformTab]?.people ?? 0))}
                {(platformStats[platformTab]?.unread ?? 0) > 0 && (
                  <span className="text-destructive">
                    {" "}
                    · {t("chat.unread_n").replace("{n}", String(platformStats[platformTab].unread))}
                  </span>
                )}
              </span>
            </div>
            <div className="border-b border-border/60 bg-surface-2/30 px-2 py-1.5">
              <div className="relative flex items-center">
                <Search className="pointer-events-none absolute left-2 h-3.5 w-3.5 text-muted-foreground/80" />
                <input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder={t("chat.search_contacts_ph")}
                  className="h-7 w-full rounded-md border border-border/70 bg-background/90 py-1 pl-7 pr-7 text-[12px] placeholder:text-muted-foreground/60 focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary/30"
                />
                {query && (
                  <button
                    type="button"
                    onClick={() => setQuery("")}
                    className="absolute right-1.5 inline-flex h-4 w-4 items-center justify-center rounded-full text-muted-foreground/70 hover:bg-muted"
                    title={t("chat.clear_search")}
                  >
                    <X className="h-3 w-3" />
                  </button>
                )}
              </div>
            </div>
            <div className="flex-1 space-y-1 overflow-y-auto px-2 pb-2">
              {filteredContacts.length === 0 ? (
                <div className="p-4 text-center text-xs text-muted-foreground italic">
                  {query.trim() ? t("chat.no_matching_contacts") : t("chat.no_chats_channel")}
                </div>
              ) : (
                filteredContacts.map((c) => {
                  const unread = c.unread ?? 0;
                  return (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => setActiveId(c.id)}
                      className={cn(
                        "flex w-full items-center gap-2.5 rounded-lg p-2 text-left transition-colors",
                        c.id === activeId
                          ? "bg-primary/10 border border-primary/30"
                          : "hover:bg-muted border border-transparent",
                      )}
                    >
                      <div className="relative shrink-0">
                        <div
                          className={cn(
                            "grid h-9 w-9 place-items-center rounded-full bg-gradient-to-br text-xs font-bold text-primary-foreground shadow-xs",
                            c.color,
                          )}
                        >
                          {c.name.split(" ").map((s) => s[0]).slice(0, 2).join("")}
                        </div>
                        <span
                          className={cn(
                            "absolute -bottom-0.5 -left-0.5 flex h-4 w-4 items-center justify-center rounded-full ring-2 ring-background shadow-xs",
                            PLATFORM_RAIL.find((x) => x.id === c.platform)?.mark,
                          )}
                          title={c.platform}
                        >
                          <PlatformIcon
                            platform={c.platform}
                            size="sm"
                            showBg={false}
                            className="text-white [&_svg]:h-2.5 [&_svg]:w-2.5"
                          />
                        </span>
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-1">
                          <span className="truncate text-[13px] font-bold">{c.name}</span>
                          {unread > 0 ? (
                            <span className="shrink-0 rounded-full bg-destructive px-1.5 text-[10px] font-bold text-destructive-foreground">
                              {unread}
                            </span>
                          ) : (
                            <span className="font-mono text-[10px] uppercase text-muted-foreground">
                              {c.lang}
                            </span>
                          )}
                        </div>
                        <div className="mt-0.5 flex items-center justify-between gap-2">
                          <span className="truncate text-[11px] text-muted-foreground">{c.status}</span>
                          <span
                            className="shrink-0 text-[10px] font-semibold text-muted-foreground"
                            title={c.deviceModel}
                          >
                            {DEVICE_META[c.device]?.icon}
                          </span>
                        </div>
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </div>
        </aside>

        <ResizeHandle
          className="hidden lg:block"
          label={t("chat.resize_contacts_label")}
          onDrag={(dx) => setLeftW((w) => Math.max(260, Math.min(480, w + dx)))}
        />

        {/* Thread */}
        <section className="flex min-w-0 flex-1 flex-col">
          <div className="flex items-center gap-3 border-b border-border px-6 py-3">
            <div className={cn("grid h-10 w-10 place-items-center rounded-full bg-gradient-to-br text-sm font-bold text-primary-foreground shadow-xs", contact.color)}>
              {contact.name.split(" ").map((s) => s[0]).slice(0, 2).join("")}
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="truncate text-[14.5px] font-bold">{contact.name}</span>
                <PlatformBadge platform={contact.platform} />
                <span
                  className={cn(
                    "inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-bold shadow-2xs",
                    DEVICE_META[contact.device]?.badgeClass
                  )}
                  title={t("chat.device_model_title").replace("{model}", contact.deviceModel)}
                >
                  <span>{DEVICE_META[contact.device]?.icon}</span>
                  <span>{contact.deviceModel}</span>
                </span>
              </div>
              <div className="truncate text-[12px] text-muted-foreground">{contact.status}</div>
            </div>
            <button
              onClick={() => setRightOpen((v) => !v)}
              className="hidden items-center gap-1.5 rounded-lg border border-border bg-surface px-2.5 py-1.5 text-[12px] hover:border-border-strong lg:inline-flex"
              title={rightOpen ? t("chat.collapse_right_title") : t("chat.expand_right_title")}
            >
              {rightOpen ? <PanelRightClose className="h-4 w-4" /> : <PanelRightOpen className="h-4 w-4" />}
              {rightOpen ? t("chat.collapse_short") : t("chat.settings_short")}
            </button>
          </div>

          <div
            className={cn(
              "flex-1 overflow-y-auto p-6",
              density === "compact" ? "space-y-2" : density === "comfortable" ? "space-y-5" : "space-y-4",
            )}
          >
            {msgs.length >= 10 && (
              <div className="mb-4 rounded-lg border border-amber-500/40 bg-amber-500/10 p-2.5 text-[12px] text-foreground flex items-center justify-between gap-2 shadow-xs">
                <div className="flex items-center gap-2">
                  <span className="text-base">⚡</span>
                  <div>
                    <span className="font-bold text-amber-600 dark:text-amber-400">{t("chat.context_warn_label")}</span>
                    <span className="text-muted-foreground">
                      {t("chat.context_warn_before").replace("{count}", String(msgs.length))}
                      <span className="font-bold text-primary">{t("chat.context_warn_locked")}</span>
                      {t("chat.context_warn_after")}
                    </span>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      toast.success(t("chat.toast_compress_title"), t("chat.toast_compress_desc"));
                    }}
                    className="rounded bg-amber-500/20 border border-amber-500/50 px-2 py-1 text-[11px] font-bold text-amber-700 dark:text-amber-300 hover:bg-amber-500/30 transition-colors"
                  >
                    📦 {t("chat.btn_compress")}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMsgs([]);
                      toast.info(t("chat.toast_restart_title"), t("chat.toast_restart_desc"));
                    }}
                    className="rounded bg-background border border-border px-2 py-1 text-[11px] font-bold text-muted-foreground hover:text-foreground transition-colors"
                  >
                    🔄 {t("chat.btn_restart")}
                  </button>
                </div>
              </div>
            )}
            {msgs.map((m) => {
              // 我发出的：大字 = 对方看到的语言（译文）；小字 = 我输入的原文
              // 对方发来的：大字 = 我阅读用的译文；小字 = 对方原文
              const bigLine =
                m.from === "me"
                  ? m.translated || m.text
                  : m.translated || m.text;
              const smallLine =
                showOriginals && m.translated && m.translated !== m.text ? m.text : null;
              const padY = density === "compact" ? "py-2" : density === "comfortable" ? "py-3.5" : "py-3";
              return (
                <div key={m.id} className={cn("flex", m.from === "me" ? "justify-end" : "justify-start")}>
                  <div className={cn("max-w-[78%] rounded-2xl px-4", padY, m.from === "me" ? "bg-primary text-primary-foreground" : "bg-surface-2 border border-border")}>
                    <div className="font-medium leading-snug tracking-tight" style={{ fontSize: `${targetFs}px` }}>{bigLine}</div>
                    {smallLine && (
                      <div
                        className={cn("mt-1.5 border-t pt-1.5 leading-relaxed", m.from === "me" ? "border-primary-foreground/25 text-primary-foreground/75" : "border-border text-muted-foreground")}
                        style={{ fontSize: `${sourceFs}px` }}
                      >
                        {t("chat.original")}{smallLine}
                      </div>
                    )}
                    <div className={cn("mt-1 flex items-center justify-between gap-2 text-[10px]", m.from === "me" ? "text-primary-foreground/70" : "text-muted-foreground")}>
                      {m.from !== "me" ? (
                        <button
                          type="button"
                          onClick={() => {
                            setDraft(t("chat.quote_draft_template").replace("{msg}", bigLine));
                            toast.info(t("chat.toast_quoted_title"), t("chat.toast_quoted_desc"));
                          }}
                          className="inline-flex items-center gap-1 rounded bg-primary/10 px-1.5 py-0.5 font-bold text-primary hover:bg-primary/20 transition-colors"
                          title={t("chat.reply_segment_title")}
                        >
                          💬 {t("chat.btn_reply_segment")}
                        </button>
                      ) : (
                        <span />
                      )}
                      <span>
                        {m.time}
                        {m.from === "me" && m.translated ? ` · →${recvLang}` : ""}
                      </span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>


          <VerticalResizeHandle
            label={t("chat.resize_composer_label")}
            onDrag={(dy) => setComposerH((h) => Math.max(40, Math.min(220, h - dy)))}
          />

          <div className="border-t border-border bg-surface px-3 py-2 sm:px-5">
            <div className="mb-1.5 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-[11px]">
              <div className="inline-flex rounded-md border border-border bg-background p-0.5">
                <button
                  type="button"
                  onClick={() => setMode("translate")}
                  className={cn(
                    "inline-flex items-center gap-0.5 rounded px-1.5 py-0.5 text-[10px] font-bold",
                    mode === "translate"
                      ? "bg-primary text-primary-foreground"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                  data-testid="chat-mode-translate"
                >
                  <Languages className="h-3 w-3" />
                  {t("chat.mode_translate")}
                </button>
                <button
                  type="button"
                  onClick={() => setMode("reply")}
                  className={cn(
                    "inline-flex items-center gap-0.5 rounded px-1.5 py-0.5 text-[10px] font-bold",
                    mode === "reply"
                      ? "bg-primary text-primary-foreground"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                  data-testid="chat-mode-reply"
                >
                  <MessageSquare className="h-3 w-3" />
                  {t("chat.mode_reply")}
                </button>
              </div>
              <button
                type="button"
                onClick={() => void replyToLastCustomer()}
                disabled={loading}
                className="rounded-full border border-border bg-background px-1.5 py-0.5 text-[10px] font-bold text-muted-foreground hover:border-primary hover:text-primary disabled:opacity-50"
                title={t("chat.reply_last_title")}
              >
                {t("chat.reply_last")}
              </button>
              {mode === "reply" && (
                <span className="rounded-full bg-primary/10 px-1.5 py-0.5 text-[10px] font-bold text-primary">
                  {personaOptions.find((p) => p.id === persona)?.zh || persona}
                </span>
              )}
            </div>

            {preview && (
              <div className="mb-2 max-h-36 shrink-0 overflow-y-auto rounded-lg border border-primary/40 bg-primary/5 p-2.5 text-[13.5px]">
                <div className="text-eyebrow mb-1 flex items-center gap-1.5">
                  <Sparkles className="h-3.5 w-3.5 text-primary" />
                  {mode === "reply" ? t("chat.reply_draft_label") : t("chat.preview")} ({recvLang.toUpperCase()})
                  <div className="ml-auto flex items-center gap-2">
                    {recvLang !== "zh" && (
                      <button
                        type="button"
                        onClick={async () => {
                          if (previewZh) {
                            setShowZh(!showZh);
                            return;
                          }
                          setTranslatingZh(true);
                          setShowZh(true);
                          try {
                            const res = await apiTranslate({
                              text: preview,
                              source: recvLang,
                              target: "zh",
                              mode: "translate",
                            });
                            setPreviewZh(res.translated);
                          } catch {
                            setPreviewZh(null);
                          } finally {
                            setTranslatingZh(false);
                          }
                        }}
                        className="inline-flex items-center gap-1 rounded bg-primary/10 px-2 py-0.5 text-[11px] font-bold text-primary hover:bg-primary/20 transition-colors"
                      >
                        <Languages className="h-3 w-3" />
                        {showZh && previewZh ? t("chat.hide_zh_meaning") : `🌐 ${t("chat.show_zh_meaning")}`}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => void copyPreview()}
                      className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-medium text-primary hover:bg-primary/10"
                    >
                      {copiedPreview ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                      {copiedPreview ? t("tr.copied") : t("tr.copy")}
                    </button>
                  </div>
                </div>
                <div className="font-medium text-foreground leading-relaxed">
                  {preview}
                </div>
                {showZh && (
                  <div className="mt-2.5 border-t border-primary/20 pt-2 text-[12.5px]">
                    <div className="flex items-center gap-1 font-bold text-primary text-[11.5px] mb-1">
                      <span>💡 {t("chat.zh_meaning_label")}</span>
                    </div>
                    {translatingZh ? (
                      <div className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
                        <Loader2 className="h-3.5 w-3.5 animate-spin text-primary" />
                        <span>{t("chat.zh_meaning_loading")}</span>
                      </div>
                    ) : previewZh ? (
                      <div className="rounded-md border border-primary/20 bg-background/80 p-2 font-semibold text-foreground leading-relaxed shadow-xs">
                        {previewZh}
                      </div>
                    ) : (
                      <span className="text-xs text-muted-foreground italic">{t("chat.zh_meaning_hint")}</span>
                    )}
                  </div>
                )}
              </div>
            )}
            <div className="flex items-end gap-1.5">
              <textarea
                rows={1}
                value={draft}
                onChange={(e) => {
                  setDraft(e.target.value);
                  setPreview(null);
                  const el = e.target;
                  el.style.height = "auto";
                  const next = Math.max(40, Math.min(220, el.scrollHeight));
                  el.style.height = `${next}px`;
                  setComposerH(next);
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && e.shiftKey) return;
                  if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
                    e.preventDefault();
                    void send();
                  }
                }}
                placeholder={
                  mode === "reply"
                    ? t("chat.placeholder_reply")
                    : t("chat.placeholder")
                }
                style={{ height: composerH }}
                className="min-h-9 flex-1 resize-none overflow-y-auto rounded-md border border-border bg-background px-2.5 py-1.5 text-[14px] leading-[20px] text-foreground placeholder:text-foreground/45 focus:border-primary focus:outline-none"
              />
              <div className="flex shrink-0 flex-col items-stretch justify-end gap-1 self-end">
                <button
                  type="button"
                  onClick={() => void generatePreview()}
                  disabled={loading || !draft.trim()}
                  className="inline-flex h-6 items-center justify-center gap-0.5 rounded-full border border-primary/50 bg-primary/10 px-2 text-[10px] font-bold text-primary hover:bg-primary/15 disabled:opacity-50"
                  title={mode === "reply" ? t("chat.title_generate") : t("chat.title_preview")}
                >
                  {loading ? <Loader2 className="h-3 w-3 animate-spin" /> : <FileSearch className="h-3 w-3" />}
                  <span>{mode === "reply" ? t("chat.btn_generate") : t("chat.btn_preview")}</span>
                </button>
                <button
                  type="button"
                  onClick={() => void send()}
                  disabled={loading || (!draft.trim() && !preview?.trim())}
                  className="inline-flex h-6 items-center justify-center gap-0.5 rounded-full bg-primary px-2.5 text-[10px] font-bold text-primary-foreground hover:brightness-110 disabled:opacity-60"
                >
                  {loading ? <Loader2 className="h-3 w-3 animate-spin" /> : <Send className="h-3 w-3" />}
                  {mode === "reply" ? t("chat.adopt") : t("chat.send")}
                </button>
              </div>
            </div>
            <div className="mt-1 hidden text-[10px] text-muted-foreground/45 sm:block">
              {mode === "reply" ? t("chat.hint_reply") : t("chat.hint_translate")}
            </div>
          </div>
        </section>

        {rightOpen && (
          <ResizeHandle
            className="hidden lg:block"
            label={t("chat.resize_settings_label")}
            onDrag={(dx) => setRightW((w) => Math.max(240, Math.min(480, w - dx)))}
          />
        )}

        {/* Settings drawer */}
        {rightOpen && (
          <aside
            className="hidden shrink-0 overflow-y-auto border-l border-border bg-surface-2/40 lg:block"
            style={{ width: rightW }}
          >
            <div className="flex items-center justify-between px-5 pt-4">
              <div className="text-eyebrow">{t("chat.seats")}</div>
              <button
                onClick={() => setRightOpen(false)}
                className="rounded-md border border-border bg-surface p-1 hover:border-border-strong"
                title={t("chat.collapse_short")}
              >
                <PanelRightClose className="h-3.5 w-3.5" />
              </button>
            </div>
            <div className="space-y-6 p-5 pt-3">
              <div>
                <div className="rounded-lg border border-border bg-surface p-3 text-[12.5px]">
                  <div className="flex items-center gap-2">
                    <User2 className="h-4 w-4 text-primary" />
                    <span className="font-semibold">{user?.name}</span>
                    <span className="ml-auto rounded-full bg-primary/15 px-2 py-0.5 text-[10px] font-bold uppercase text-primary">
                      {tier}
                    </span>
                  </div>
                  <div className="mt-1 text-muted-foreground">{user?.email}</div>
                </div>
              </div>

              <div>
                <div className="text-eyebrow mb-1.5">{t("chat.recv_lang_section")}</div>
                <LanguagePicker value={recvLang} onChange={setRecvLang} tier={tier} />
                <p className="mt-1 text-[11px] text-muted-foreground">
                  {t("chat.recv_target_note")}<b className="font-mono text-foreground">{recvLang}</b>
                  {t("chat.recv_target_hint")}
                </p>
              </div>
              <div>
                <div className="text-eyebrow mb-1.5">{t("chat.send_lang_label")}</div>
                <LanguagePicker value={sendLang} onChange={setSendLang} tier={tier} />
              </div>

              <div className="rounded-lg border border-border bg-surface p-3 space-y-3 text-[12.5px]">
                <div className="flex items-center justify-between">
                  <div className="text-eyebrow">{t("chat.display_settings_label")}</div>
                  <button
                    type="button"
                    onClick={resetDisplay}
                    className="text-[11px] font-semibold text-muted-foreground hover:text-primary"
                  >
                    {t("chat.reset_display_btn")}
                  </button>
                </div>
                <label className="flex items-center gap-2">
                  <span className="w-8 shrink-0 text-muted-foreground">{t("chat.label_translated_short")}</span>
                  <input
                    type="range"
                    min={12}
                    max={22}
                    step={1}
                    value={targetFs}
                    onChange={(e) => setTargetFs(Number(e.target.value))}
                    className="h-1 flex-1 rounded accent-primary"
                    aria-label={t("chat.aria_translated_fontsize")}
                  />
                  <span className="w-8 text-right tabular-nums">{targetFs}</span>
                </label>
                <label className="flex items-center gap-2">
                  <span className="w-8 shrink-0 text-muted-foreground">{t("chat.label_original_short")}</span>
                  <input
                    type="range"
                    min={10}
                    max={16}
                    step={1}
                    value={sourceFs}
                    onChange={(e) => setSourceFs(Number(e.target.value))}
                    className="h-1 flex-1 rounded accent-muted-foreground"
                    aria-label={t("chat.aria_original_fontsize")}
                  />
                  <span className="w-8 text-right tabular-nums">{sourceFs}</span>
                </label>
                <div className="flex items-center gap-2">
                  <span className="w-8 shrink-0 text-muted-foreground">{t("chat.density_label")}</span>
                  <div className="flex flex-1 gap-1" role="group" aria-label={t("chat.aria_bubble_density")}>
                    {([
                      ["compact", t("chat.density_compact")],
                      ["standard", t("chat.density_standard")],
                      ["comfortable", t("chat.density_comfortable")],
                    ] as const).map(([d, label]) => (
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
                        {label}
                      </button>
                    ))}
                  </div>
                </div>
                <label className="flex items-center justify-between gap-2">
                  <span className="text-muted-foreground">{t("chat.show_original_toggle")}</span>
                  <input
                    type="checkbox"
                    checked={showOriginals}
                    onChange={(e) => setShowOriginals(e.target.checked)}
                    className="h-4 w-4 accent-primary"
                  />
                </label>
              </div>

              <div className="rounded-lg border border-primary/30 bg-primary/5 p-3 text-[12px] leading-relaxed text-muted-foreground">
                <div className="font-semibold text-foreground">{t("chat.dual_mode_title")}</div>
                <p className="mt-1">
                  {t("chat.dual_mode_intro")}<b className="text-foreground">{t("chat.mode_translate")}</b>{t("chat.dual_mode_translate_desc")}
                  <b className="text-foreground">{t("chat.mode_reply")}</b>{t("chat.dual_mode_reply_desc")}
                </p>
              </div>

              <div>
                <div className="text-eyebrow mb-1.5">{t("chat.persona")}</div>
                <select
                  value={persona}
                  onChange={(e) => setPersona(e.target.value)}
                  className="w-full rounded-lg border border-border bg-surface px-3 py-2 text-[13px] hover:border-border-strong focus:border-primary focus:outline-none"
                >
                  {personaOptions.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.zh}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <div className="text-eyebrow mb-1.5">{t("tr.tone")}</div>
                <select
                  value={toneMode}
                  onChange={(e) => setToneMode(e.target.value)}
                  className="w-full rounded-lg border border-border bg-surface px-3 py-2 text-[13px]"
                >
                  {TONE_PRESETS.map((tn) => (
                    <option key={tn} value={tn}>
                      {tn}
                    </option>
                  ))}
                  <option value="custom">{t("chat.tone_custom_option")}</option>
                </select>
                {toneMode === "custom" && (
                  <input
                    value={customTone}
                    onChange={(e) => setCustomTone(e.target.value.slice(0, MAX_TONE_LENGTH))}
                    placeholder={t("chat.tone_custom_ph")}
                    className="mt-1.5 w-full rounded-lg border border-border bg-surface px-3 py-2 text-[13px]"
                  />
                )}
              </div>

              <div>
                <div className="text-eyebrow mb-1.5">{t("chat.emotion_label")}</div>
                <select
                  value={
                    EMOTION_PRESETS.some((p) => p.value === emotion)
                      ? emotion
                      : EMOTION_DEFAULT
                  }
                  onChange={(e) => setEmotion(e.target.value)}
                  className="w-full rounded-lg border border-border bg-surface px-3 py-2 text-[13px]"
                >
                  {EMOTION_PRESETS.map((p) => (
                    <option key={p.value} value={p.value}>
                      {t(`chat.emotion_preset.${p.key}`)}
                    </option>
                  ))}
                </select>
                <input
                  value={emotion}
                  onChange={(e) => setEmotion(e.target.value)}
                  placeholder={t("chat.emotion_free_ph")}
                  className="mt-1.5 w-full rounded-lg border border-border bg-surface px-3 py-2 text-[12.5px]"
                />
              </div>

              <div>
                <div className="text-eyebrow mb-1.5">{t("chat.emoji_label")}</div>
                <div className="flex flex-wrap gap-1.5">
                  {EMOJI_OPTIONS.map((e) => (
                    <button
                      key={e.id}
                      type="button"
                      onClick={() => setEmoji(e.id)}
                      className={cn(
                        "rounded-md border px-2.5 py-1 text-[12px] font-medium",
                        emoji === e.id
                          ? "border-primary bg-primary/10 text-primary"
                          : "border-border bg-surface text-muted-foreground",
                      )}
                    >
                      {t(`chat.emoji_preset.${e.id}`)}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2 rounded-lg border border-border bg-surface p-3 text-[12.5px]">
                <label className="flex items-center justify-between gap-3">
                  <span>{t("chat.memory")}</span>
                  <input type="checkbox" checked={memory} onChange={(e) => setMemory(e.target.checked)} className="h-4 w-4 accent-primary" />
                </label>
              </div>
            </div>
          </aside>
        )}
      </div>
    </AppShell>
  );
}

function ResizeHandle({
  onDrag,
  className,
  label,
}: {
  onDrag: (dx: number) => void;
  className?: string;
  label: string;
}) {
  const startX = useRef<number | null>(null);
  return (
    <div
      role="separator"
      aria-orientation="vertical"
      aria-label={label}
      title={label}
      onPointerDown={(e) => {
        (e.target as HTMLElement).setPointerCapture(e.pointerId);
        startX.current = e.clientX;
      }}
      onPointerMove={(e) => {
        if (startX.current === null) return;
        const dx = e.clientX - startX.current;
        if (Math.abs(dx) < 1) return;
        startX.current = e.clientX;
        onDrag(dx);
      }}
      onPointerUp={(e) => {
        startX.current = null;
        (e.target as HTMLElement).releasePointerCapture(e.pointerId);
      }}
      className={cn(
        "group relative w-1.5 shrink-0 cursor-col-resize bg-border/60 transition-colors hover:bg-primary/60",
        className,
      )}
    >
      <div className="pointer-events-none absolute inset-y-0 left-1/2 flex -translate-x-1/2 items-center">
        <div className="grid h-14 w-[6px] place-items-center rounded-full bg-muted-foreground/60 group-hover:bg-primary">
          <GripVertical className="-ml-[3px] h-3.5 w-3.5 text-background/90 group-hover:text-primary-foreground" />
        </div>
      </div>
    </div>
  );
}

function VerticalResizeHandle({ onDrag, label }: { onDrag: (dy: number) => void; label: string }) {
  const startY = useRef<number | null>(null);
  return (
    <div
      role="separator"
      aria-orientation="horizontal"
      aria-label={label}
      title={label}
      onPointerDown={(e) => {
        (e.target as HTMLElement).setPointerCapture(e.pointerId);
        startY.current = e.clientY;
      }}
      onPointerMove={(e) => {
        if (startY.current === null) return;
        const dy = e.clientY - startY.current;
        if (Math.abs(dy) < 1) return;
        startY.current = e.clientY;
        onDrag(dy);
      }}
      onPointerUp={(e) => {
        startY.current = null;
        (e.target as HTMLElement).releasePointerCapture(e.pointerId);
      }}
      className="group relative h-1.5 shrink-0 cursor-row-resize bg-border/60 transition-colors hover:bg-primary/60"
    >
      <div className="pointer-events-none absolute inset-x-0 top-1/2 flex -translate-y-1/2 justify-center">
        <div className="h-[6px] w-14 rounded-full bg-muted-foreground/60 group-hover:bg-primary" />
      </div>
    </div>
  );
}
