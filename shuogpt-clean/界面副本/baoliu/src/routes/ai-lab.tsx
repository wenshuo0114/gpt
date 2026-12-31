import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { AppShell } from "@/components/app-shell";
import { ShuogptLogo } from "@/components/shuogpt-logo";
import { AI_CATALOG, BYOK_PRESETS, MODALITY_META, type AIModelCard, type AIModality, type AIModalityIcon } from "@/lib/ai-catalog";
import { useToast } from "@/components/toast";
import { useAppStore } from "@/lib/app-store";
import {
  Send, Bot, User2, Cpu, Zap, Trash2, KeyRound, Server,
  Loader2, Copy, Check, AlertTriangle, ShieldCheck, ChevronRight, Activity, XCircle, Lock,
  Brain, Image as ImageIcon, Clapperboard, Mic, Code2, Languages, Search,
  Mail, BarChart3, Sparkles, type LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";
import {
  AI_DAILY_LIMIT,
  AI_HOURLY_LIMIT,
  consumeAiRate,
  formatRetryAfter,
  peekAiRate,
} from "@/lib/ai-rate-limit";
import { workbenchUrl } from "@/lib/site-config";
import { randomId } from "@/lib/id";
import { useI18n } from "@/lib/i18n";
import {
  coerceModelForEndpoint,
  isDeepseekApiUrl,
  normalizeUpstreamModelId,
} from "@/lib/chat-upstream";
import { getToken } from "@/lib/api-client";

const MODALITY_ICONS: Record<AIModalityIcon, LucideIcon> = {
  chat: Brain,
  image: ImageIcon,
  video: Clapperboard,
  voice: Mic,
  code: Code2,
  translate: Languages,
  search: Search,
};

function ModalityGlyph({
  icon,
  className,
}: {
  icon: AIModalityIcon;
  className?: string;
}) {
  const Icon = MODALITY_ICONS[icon];
  return <Icon className={cn("h-3.5 w-3.5 shrink-0", className)} aria-hidden />;
}

export const Route = createFileRoute("/ai-lab")({
    component: AILabPage,
  head: () => ({
    meta: [
      { title: "AI Lab · SHUOGPT" },
      { name: "robots", content: "noindex,nofollow" },
      { name: "description", content: "BYOK AI lab — bring your own OpenAI-compatible API key. Character billing; platform models locked until approved." },
      { property: "og:title", content: "AI Lab · SHUOGPT" },
      { property: "og:description", content: "BYOK AI lab — bring your own OpenAI-compatible API key. Character billing; platform models locked until approved." },
      { property: "og:url", content: workbenchUrl("/ai-lab") },
      { property: "og:type", content: "website" },
    ],
    links: [{ rel: "canonical", href: workbenchUrl("/ai-lab") }],
  }),
});

interface ChatMsg { id: string; role: "user" | "assistant" | "system"; content: string; model?: string; latencyMs?: number; error?: boolean }

interface ByokConfig {
  enabled: boolean;
  presetId: string;
  baseUrl: string;
  apiKey: string;
  model: string;
}
const BYOK_KEY = "mgpt.ailab.byok.v1";
const HISTORY_KEY = "mgpt.ailab.history.v1";

// Step-by-step tutorials for obtaining API keys per provider.
interface GuideStep { title: string; detail: string }
interface Guide {
  brand: string;
  homepage: string;
  console: string;
  pricing?: string;
  steps: GuideStep[];
  notes?: string[];
}
const BYOK_GUIDES: Record<string, Guide> = {
  // 表面只开 DeepSeek（本人已有原厂 Key）；其他厂商教程先不写，开闸后再补。
  deepseek: {
    brand: "DeepSeek",
    homepage: "https://www.deepseek.com",
    console: "https://platform.deepseek.com/api_keys",
    pricing: "https://api-docs.deepseek.com/quick_start/pricing",
    // title/detail/notes below are i18n keys, resolved with t() at render time.
    steps: [
      { title: "ailab.guide_deepseek_step1_title", detail: "ailab.guide_deepseek_step1_body" },
      { title: "ailab.guide_deepseek_step2_title", detail: "ailab.guide_deepseek_step2_body" },
      { title: "ailab.guide_deepseek_step3_title", detail: "ailab.guide_deepseek_step3_body" },
      { title: "ailab.guide_deepseek_step4_title", detail: "ailab.guide_deepseek_step4_body" },
      { title: "ailab.guide_deepseek_step5_title", detail: "ailab.guide_deepseek_step5_body" },
    ],
    notes: ["ailab.guide_deepseek_note1", "ailab.guide_deepseek_note2", "ailab.guide_deepseek_note3"],
  },
};

function loadByok(): ByokConfig {
  // API Key 只保留在内存中,永不写入 localStorage;其他偏好(baseUrl/model/preset/enabled)可持久化。
  // 默认：DeepSeek 原厂（当前唯一解锁的 BYOK 预设）。
  const deepseek = BYOK_PRESETS.find((p) => p.id === "deepseek");
  const defaults: ByokConfig = {
    enabled: false,
    presetId: "deepseek",
    baseUrl: deepseek?.baseUrl ?? "https://api.deepseek.com/v1",
    apiKey: "",
    model: deepseek?.exampleModel ?? "deepseek-v4-flash",
  };
  if (typeof localStorage === "undefined") return { ...defaults };
  try {
    const raw = JSON.parse(localStorage.getItem(BYOK_KEY) || "{}");
    const { apiKey: _drop, ...rest } = raw ?? {};
    const merged = { ...defaults, ...rest, apiKey: "" };
    const unlockedIds = new Set(BYOK_PRESETS.map((p) => p.id));
    // Migrate retired platform / middleman / locked presets → DeepSeek.
    if (
      !unlockedIds.has(merged.presetId) ||
      merged.presetId === "messiahgpt" ||
      merged.presetId === "nghimmo" ||
      /god-c4/i.test(merged.model || "") ||
      /gfqwqlrmtlkcgyzzhvio|api-v1-chat|api\.nghimmo\.com/i.test(merged.baseUrl || "")
    ) {
      merged.presetId = defaults.presetId;
      merged.baseUrl = defaults.baseUrl;
      merged.model = defaults.model;
      merged.enabled = false;
    } else if (merged.model) {
      merged.model = normalizeUpstreamModelId(merged.model);
      if (/^deepseek-chat$/i.test(merged.model) || merged.model === "deepseek-chat") {
        merged.model = "deepseek-v4-flash";
      }
    }
    // If model still looks like legacy deepseek-chat after normalize, force flash.
    if (/deepseek-chat/i.test(merged.model || "")) {
      merged.model = "deepseek-v4-flash";
    }
    return merged;
  } catch {
    return { ...defaults };
  }
}

type ChatStyle = "casual" | "formal" | "concise";
const STYLE_KEY = "mgpt.ai.chatStyle.v1";
// label/hint are i18n keys, resolved with t() at render time.
const STYLE_META: Record<ChatStyle, { label: string; hint: string }> = {
  casual: { label: "ailab.style_casual", hint: "ailab.style_casual_hint" },
  formal: { label: "ailab.style_formal", hint: "ailab.style_formal_hint" },
  concise: { label: "ailab.style_concise", hint: "ailab.style_concise_hint" },
};

const BASE_PROMPT = "你是 SHUOGPT AI Studio 助手。始终使用用户的语言回复,默认中文。回答请使用纯文本,不要使用 Markdown 语法(**加粗**、##标题、`代码`、---、> 引用、表格),不要在句末堆砌 !!!、???、。。。 等标点。注重隐私,推荐模型时给出具体选择和取舍。";

const STYLE_PROMPT: Record<ChatStyle, string> = {
  casual: "对话风格:自然口语化,像朋友聊天一样,句子放松不生硬。",
  formal: "对话风格:正式、书面、专业,句式完整,措辞严谨。",
  concise: "对话风格:极致简洁,直给要点,一句话说清一件事,避免长段落。",
};

type EmojiLevel = "off" | "light" | "standard" | "rich";
const EMOJI_KEY = "mgpt.ai.emojiLevel.v1";
// label/hint are i18n keys, resolved with t() at render time.
const EMOJI_META: Record<EmojiLevel, { label: string; hint: string }> = {
  off:      { label: "ailab.emoji_off",      hint: "ailab.emoji_off_hint" },
  light:    { label: "ailab.emoji_light",    hint: "ailab.emoji_light_hint" },
  standard: { label: "ailab.emoji_standard", hint: "ailab.emoji_standard_hint" },
  rich:     { label: "ailab.emoji_rich",     hint: "ailab.emoji_rich_hint" },
};
const EMOJI_PROMPT: Record<EmojiLevel, string> = {
  off:      "Emoji 策略:严格禁止使用任何 emoji 或表情符号(包括 ✅ ⚡ 💡 🌐 ✨ 等),也不要用颜文字。",
  light:    "Emoji 策略:整段回复最多 1 个 emoji,仅在关键处点缀,不要堆叠。",
  standard: "Emoji 策略:适度使用 emoji(✅ ⚡ 💡 🌐 ✨ 等),每段 1-2 个,避免连排。",
  rich:     "Emoji 策略:可以自由使用 emoji 让语气更生动,允许在句中和句尾多次穿插,但仍要保持可读性,不要变成纯表情。",
};

function buildSystemPrompt(style: ChatStyle, emoji: EmojiLevel) {
  return `${BASE_PROMPT} ${STYLE_PROMPT[style]} ${EMOJI_PROMPT[emoji]}`;
}



function AILabPage() {
  const { t } = useI18n();
  const { push, success, error, info } = useToast();
  const { user } = useAppStore();


  const [byok, setByok] = useState<ByokConfig>(loadByok);

  // One-shot: rewrite retired DeepSeek model ids in memory + localStorage prefs.
  useEffect(() => {
    setByok((prev) => {
      if (!prev.model && !prev.baseUrl) return prev;
      const nextModel = isDeepseekApiUrl(prev.baseUrl)
        ? coerceModelForEndpoint(prev.baseUrl, prev.model || "deepseek-v4-flash")
        : normalizeUpstreamModelId(prev.model);
      if (nextModel === prev.model) return prev;
      const next = { ...prev, model: nextModel };
      try {
        const { apiKey: _k, ...safe } = next;
        localStorage.setItem(BYOK_KEY, JSON.stringify(safe));
      } catch {
        /* ignore */
      }
      return next;
    });
  }, []);
  const [showApiKey, setShowApiKey] = useState(false);
  const [messages, setMessages] = useState<ChatMsg[]>(() => {
    if (typeof localStorage === "undefined") return [];
    try { return JSON.parse(localStorage.getItem(HISTORY_KEY) || "[]"); } catch { return []; }
  });
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [filter, setFilter] = useState<AIModality | "all">("all");
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [testing, setTesting] = useState(false);
  const [healthResult, setHealthResult] = useState<null | {
    ok: boolean; status: string; latencyMs: number; reason: string; suggestion: string; checkedAt: string;
  }>(null);
  const [chatStyle, setChatStyle] = useState<ChatStyle>(() => {
    if (typeof localStorage === "undefined") return "casual";
    const v = localStorage.getItem(STYLE_KEY) as ChatStyle | null;
    return v && STYLE_META[v] ? v : "casual";
  });
  const [emojiLevel, setEmojiLevel] = useState<EmojiLevel>(() => {
    if (typeof localStorage === "undefined") return "standard";
    const v = localStorage.getItem(EMOJI_KEY) as EmojiLevel | null;
    return v && EMOJI_META[v] ? v : "standard";
  });
  const abortRef = useRef<AbortController | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    try { localStorage.setItem(STYLE_KEY, chatStyle); } catch {}
  }, [chatStyle]);
  useEffect(() => {
    try { localStorage.setItem(EMOJI_KEY, emojiLevel); } catch {}
  }, [emojiLevel]);
  useEffect(() => {
    try { const { apiKey: _k, ...safe } = byok; localStorage.setItem(BYOK_KEY, JSON.stringify(safe)); } catch {}
  }, [byok]);
  useEffect(() => {
    try { localStorage.setItem(HISTORY_KEY, JSON.stringify(messages.slice(-30))); } catch {}
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
  }, [messages]);

  const catalog = useMemo(
    () => (filter === "all" ? AI_CATALOG : AI_CATALOG.filter((m) => m.modality === filter)),
    [filter],
  );

  const send = async () => {
    const text = input.trim();
    if (!text || busy) return;
    const usingByok = byok.enabled && !!byok.apiKey && !!byok.baseUrl && !!byok.model;
    if (!usingByok) {
      error(t("ailab.gateway_warn_title"), t("ailab.gateway_warn_body"));
      return;
    }
    const isFree = (user?.tier ?? "free") === "free";
    if (isFree) {
      const rate = peekAiRate();
      if (!rate.allowed) {
        const hint =
          rate.reason === "hourly"
            ? t("ailab.free_quota_hourly").replace("{n}", String(AI_HOURLY_LIMIT))
            : t("ailab.free_quota_daily").replace("{n}", String(AI_DAILY_LIMIT));
        error(
          t("ailab.free_quota_title"),
          t("ailab.free_quota_desc")
            .replace("{hint}", hint)
            .replace("{retry}", formatRetryAfter(rate.retryAfterMs)),
        );
        return;
      }
    }
    const userMsg: ChatMsg = { id: randomId(), role: "user", content: text };
    const history = messages.filter((m) => !m.error);
    setMessages((prev) => [...prev, userMsg]);
    setInput("");
    setBusy(true);
    const controller = new AbortController();
    abortRef.current = controller;

    const wireMessages = [
      { role: "system" as const, content: buildSystemPrompt(chatStyle, emojiLevel) },
      ...history.map((m) => ({ role: m.role, content: m.content })),
      { role: "user" as const, content: text },
    ];

    let fixedModel = coerceModelForEndpoint(byok.baseUrl, byok.model);
    fixedModel = normalizeUpstreamModelId(fixedModel);
    if (/deepseek-chat/i.test(fixedModel)) fixedModel = "deepseek-v4-flash";
    if (fixedModel !== byok.model) {
      setByok((p) => ({ ...p, model: fixedModel }));
      info(
        t("ailab.model_autofix_title"),
        t("ailab.model_autofix_desc").replace("{from}", byok.model).replace("{to}", fixedModel),
      );
    }
    const body: Record<string, unknown> = {
      messages: wireMessages,
      model: fixedModel,
      provider: {
        baseUrl: byok.baseUrl,
        apiKey: byok.apiKey,
        model: fixedModel,
      },
    };

    // retry x2 with backoff on 429/5xx
    const attempt = async (n: number): Promise<Response> => {
      const token = getToken();
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify(body),
        signal: controller.signal,
      });
      if ((res.status === 429 || res.status >= 500) && n < 2) {
        await new Promise((r) => setTimeout(r, 600 * (n + 1)));
        return attempt(n + 1);
      }
      return res;
    };

    try {
      const res = await attempt(0);
      const data = (await res.json()) as { content?: string; error?: string; model?: string; latencyMs?: number };
      if (!res.ok || data.error) {
        const errMsg = data.error || `HTTP ${res.status}`;
        setMessages((prev) => [...prev, { id: randomId(), role: "assistant", content: `⚠️ ${errMsg}`, error: true }]);
        error(t("ailab.call_fail_title"), errMsg);
      } else {
        if (isFree) consumeAiRate();
        setMessages((prev) => [
          ...prev,
          { id: randomId(), role: "assistant", content: data.content || t("ailab.empty_reply"), model: data.model, latencyMs: data.latencyMs },
        ]);
      }
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Network error";
      if (msg !== "The user aborted a request.") {
        setMessages((prev) => [...prev, { id: randomId(), role: "assistant", content: `⚠️ ${msg}`, error: true }]);
      }
    } finally {
      setBusy(false);
      abortRef.current = null;
    }
  };

  const stop = () => abortRef.current?.abort();
  const clear = () => setMessages([]);
  const copy = async (id: string, content: string) => {
    try { await navigator.clipboard.writeText(content); setCopiedId(id); setTimeout(() => setCopiedId(null), 1200); } catch {}
  };
  const applyPreset = (id: string) => {
    const p = BYOK_PRESETS.find((x) => x.id === id);
    if (!p) return;
    setByok((prev) => ({
      ...prev,
      presetId: id,
      baseUrl: p.baseUrl,
      // Force known-good defaults when switching major providers (avoid stale deepseek-chat).
      model: id === "deepseek" ? p.exampleModel : prev.model || p.exampleModel,
    }));
  };
  const useModelInChat = (m: AIModelCard) => {
    if (m.docs) {
      info(`${m.name}`, t("ailab.model_open_desc").replace("{docs}", m.docs));
      return;
    }
    info(`${m.name}${t("ailab.model_need_key_suffix")}`, t("ailab.model_need_key_desc"));
  };

  const activePresetGuide = BYOK_GUIDES[byok.presetId] ?? BYOK_GUIDES.deepseek;

  const usingByokUi = byok.enabled && !!byok.apiKey;
  const showGatewayWarn = !usingByokUi;

  return (
    <AppShell title={t("ailab.title")} subtitle={t("ailab.subtitle")}>
      <div className="ailab-root mx-auto grid max-w-[1360px] gap-6 px-4 py-8 text-sm sm:px-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)] lg:px-10">
        {showGatewayWarn && (
          <div className="panel col-span-full flex items-start gap-3 border-amber-500/40 bg-amber-500/10 p-4 text-sm text-amber-950 dark:text-amber-100 lg:col-span-2">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
            <div className="min-w-0 space-y-1">
              <div className="font-semibold">{t("ailab.gateway_warn_title")}</div>
              <div className="text-xs leading-relaxed opacity-90 sm:text-sm">
                {t("ailab.gateway_warn_body")}
              </div>
            </div>
          </div>
        )}
        {/* Chat */}
        <section className="panel flex h-[calc(100vh-180px)] min-h-[560px] flex-col">
          <header className="flex flex-wrap items-center gap-2 border-b border-border px-4 py-3">
            <ShuogptLogo className="h-8 w-8 text-primary" title="SHUOGPT" />
            <div className="min-w-0">
              <div className="text-sm font-semibold">{t("ailab.chat_title")}</div>
              <div className="text-xs text-muted-foreground">
                {usingByokUi ? (
                  <><Server className="mr-1 inline h-3 w-3" />{t("ailab.mode_byok").replace("{model}", byok.model || "custom")}</>
                ) : (
                  <><Lock className="mr-1 inline h-3 w-3" />{t("ailab.mode_need_byok")}</>
                )}
              </div>
            </div>
            <div className="ml-auto flex flex-wrap items-center gap-2">
              <div
                role="tablist"
                aria-label={t("ailab.style")}
                title={`${t("ailab.style")} · ${t(STYLE_META[chatStyle].hint)}`}
                className="inline-flex overflow-hidden rounded-md border border-border bg-surface text-xs"
              >
                {(Object.keys(STYLE_META) as ChatStyle[]).map((s) => (
                  <button
                    key={s}
                    role="tab"
                    aria-selected={chatStyle === s}
                    onClick={() => setChatStyle(s)}
                    className={
                      "px-2 py-1 transition-colors " +
                      (chatStyle === s
                        ? "bg-primary text-primary-foreground font-semibold"
                        : "text-muted-foreground hover:text-foreground")
                    }
                  >
                    {t(STYLE_META[s].label)}
                  </button>
                ))}
              </div>
              <div
                role="tablist"
                aria-label={t("ailab.emoji")}
                title={`${t("ailab.emoji")} · ${t(EMOJI_META[emojiLevel].hint)}`}
                className="inline-flex overflow-hidden rounded-md border border-border bg-surface text-xs"
              >
                {(Object.keys(EMOJI_META) as EmojiLevel[]).map((s) => (
                  <button
                    key={s}
                    role="tab"
                    aria-selected={emojiLevel === s}
                    onClick={() => setEmojiLevel(s)}
                    className={
                      "px-2 py-1 transition-colors " +
                      (emojiLevel === s
                        ? "bg-primary text-primary-foreground font-semibold"
                        : "text-muted-foreground hover:text-foreground")
                    }
                  >
                    {t(EMOJI_META[s].label)}
                  </button>
                ))}
              </div>
              <select
                value={byok.enabled && byok.apiKey ? "__byok" : ""}
                onChange={(e) => {
                  const v = e.target.value;
                  if (v === "__byok") setByok((p) => ({ ...p, enabled: true }));
                }}
                className="rounded-md border border-border bg-surface px-2 py-1 text-xs"
              >
                {!byok.apiKey && (
                  <option value="" disabled>
                    {t("ailab.model_pick_byok")}
                  </option>
                )}
                {byok.apiKey && byok.model && (
                  <optgroup label={t("ailab.optgroup_byok")}>
                    <option value="__byok">{byok.model}</option>
                  </optgroup>
                )}
                <optgroup label={t("ailab.optgroup_platform")}>
                  <option value="__locked" disabled>
                    {t("ailab.platform_models_locked")}
                  </option>
                </optgroup>
              </select>
              <button onClick={clear} title={t("ailab.clear_chat_title")} className="rounded-md border border-border bg-surface p-1.5 text-muted-foreground hover:text-foreground">
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          </header>

          <div ref={scrollRef} className="flex-1 space-y-4 overflow-y-auto px-4 py-4">
            {messages.length === 0 && (
              <div className="flex h-full flex-col justify-center">
                <div className="mx-auto w-full max-w-3xl space-y-4">
                  <div className="text-center">
                    <ShuogptLogo className="mx-auto h-12 w-12 text-primary" title="SHUOGPT" />
                    <div className="mt-3 text-base font-semibold">{t("ailab.start_title")}</div>
                    <div className="mt-1 text-[12px] text-muted-foreground">
                      {t("ailab.start_hint")}
                    </div>
                  </div>

                  <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                    {([
                      { tag: t("ailab.prompt1_tag"), Icon: Languages, title: t("ailab.prompt1_title"), desc: t("ailab.prompt1_desc") },
                      { tag: t("ailab.prompt2_tag"), Icon: Mail, title: t("ailab.prompt2_title"), desc: t("ailab.prompt2_desc") },
                      { tag: t("ailab.prompt3_tag"), Icon: ImageIcon, title: t("ailab.prompt3_title"), desc: t("ailab.prompt3_desc") },
                      { tag: t("ailab.prompt4_tag"), Icon: BarChart3, title: t("ailab.prompt4_title"), desc: t("ailab.prompt4_desc") },
                      { tag: t("ailab.prompt5_tag"), Icon: Code2, title: t("ailab.prompt5_title"), desc: t("ailab.prompt5_desc") },
                      { tag: t("ailab.prompt6_tag"), Icon: Sparkles, title: t("ailab.prompt6_title"), desc: t("ailab.prompt6_desc") },
                    ]).map((s) => (
                      <button
                        key={s.title}
                        onClick={() => setInput(s.desc)}
                        className="group flex items-start gap-2 rounded-lg border border-border bg-surface/60 p-2.5 text-left transition hover:border-primary/50 hover:bg-surface"
                      >
                        <div className="grid h-7 w-7 shrink-0 place-items-center rounded-md border border-border/80 bg-background text-primary">
                          <s.Icon className="h-3.5 w-3.5" aria-hidden />
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5">
                            <span className="truncate text-[12px] font-semibold">{s.title}</span>
                            <span className="rounded-full border border-border px-1 py-[1px] text-[9px] text-muted-foreground">{s.tag}</span>
                          </div>
                          <div className="mt-0.5 line-clamp-2 text-[11px] text-muted-foreground group-hover:text-foreground/80">{s.desc}</div>
                        </div>
                      </button>
                    ))}
                  </div>

                  <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-[10.5px] text-muted-foreground">
                    <span className="font-semibold text-foreground/70">{t("ailab.shortcuts_title")}</span>
                    <span><kbd className="rounded border border-border bg-muted px-1 py-0.5 text-[9.5px]">Enter</kbd> {t("ailab.kbd_send")}</span>
                    <span><kbd className="rounded border border-border bg-muted px-1 py-0.5 text-[9.5px]">Shift+Enter</kbd> {t("ailab.kbd_newline")}</span>
                    <span><kbd className="rounded border border-border bg-muted px-1 py-0.5 text-[9.5px]">Ctrl+/</kbd> {t("ailab.kbd_help")}</span>
                  </div>
                </div>
              </div>
            )}

            {messages.map((m) => (
              <div key={m.id} className={cn("flex gap-3", m.role === "user" && "flex-row-reverse")}>
                <div className={cn(
                  "grid h-8 w-8 shrink-0 place-items-center rounded-lg",
                  m.role === "user" ? "bg-primary text-primary-foreground" : m.error ? "bg-destructive/15 text-destructive" : "bg-muted text-foreground",
                )}>
                  {m.role === "user" ? <User2 className="h-4 w-4" /> : m.error ? <AlertTriangle className="h-4 w-4" /> : <Bot className="h-4 w-4" />}
                </div>
                <div className={cn("group relative min-w-0 max-w-[85%] rounded-2xl px-4 py-2.5 text-sm leading-relaxed",
                  m.role === "user" ? "bg-primary text-primary-foreground" : m.error ? "border border-destructive/40 bg-destructive/10" : "bg-surface border border-border")}
                >
                  <div className="whitespace-pre-wrap break-words">{m.content}</div>
                  {m.role === "assistant" && !m.error && (
                    <div className="mt-1 flex items-center gap-2 text-[10.5px] text-muted-foreground">
                      {m.model && <><Cpu className="h-3 w-3" />{m.model}</>}
                      {m.latencyMs != null && <span>· {m.latencyMs}ms</span>}
                      <button onClick={() => copy(m.id, m.content)} className="ml-auto inline-flex items-center gap-1 hover:text-foreground">
                        {copiedId === m.id ? <><Check className="h-3 w-3" />{t("ailab.copied")}</> : <><Copy className="h-3 w-3" />{t("ailab.copy")}</>}
                      </button>
                    </div>
                  )}
                </div>
              </div>
            ))}

            {busy && (
              <div className="flex gap-3">
                <div className="grid h-8 w-8 place-items-center rounded-lg bg-muted"><Bot className="h-4 w-4" /></div>
                <div className="rounded-2xl border border-border bg-surface px-4 py-2.5">
                  <Loader2 className="h-4 w-4 animate-spin text-primary" />
                </div>
              </div>
            )}
          </div>

          <div className="border-t border-border p-3">
            {(() => {
              const isFree = (user?.tier ?? "free") === "free";
              const usingByok = byok.enabled && !!byok.apiKey && !!byok.baseUrl && !!byok.model;
              if (!isFree || usingByok) return null;
              const rate = peekAiRate();
              return (
                <div className="mb-2 flex items-center gap-2 rounded-md border border-warning/30 bg-warning/5 px-2.5 py-1.5 text-[11.5px] text-warning dark:text-warning">
                  <Lock className="h-3 w-3" />
                  <span>
                    {t("ailab.quota_free")} · {t("ailab.quota_hour_left")} <b className="tabular-nums">{rate.hourlyRemaining}</b>/{AI_HOURLY_LIMIT}
                    {" · "}{t("ailab.quota_day_left")} <b className="tabular-nums">{rate.dailyRemaining}</b>/{AI_DAILY_LIMIT}
                    {" · "}{t("ailab.quota_lift")}
                  </span>
                  <a href="/plans" className="ml-auto font-bold hover:underline">{t("ailab.upgrade")}</a>
                </div>
              );
            })()}
            <div className="flex items-end gap-2">
              <textarea
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(); } }}
                placeholder={t("ailab.input_placeholder")}
                rows={1}
                className="max-h-32 flex-1 resize-none rounded-lg border border-border bg-surface px-3 py-2 text-[13.5px] focus:border-primary focus:outline-none"
              />
              {busy ? (
                <button onClick={stop} className="rounded-lg bg-destructive px-3 py-2 text-sm font-semibold text-destructive-foreground">{t("ailab.stop")}</button>
              ) : (
                <button onClick={send} disabled={!input.trim()} className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-2 text-[13px] font-semibold text-primary-foreground disabled:opacity-40">
                  <Send className="h-3.5 w-3.5" />{t("ailab.send")}
                </button>
              )}
            </div>
          </div>
        </section>

        {/* Sidebar: model catalog */}
        <aside className="flex h-[calc(100vh-180px)] min-h-[560px] flex-col">
          <section className="panel flex min-h-0 flex-1 flex-col p-5">
            <div className="mb-3 flex items-center gap-2">
              <Zap className="h-4 w-4 text-primary" />
              <div className="min-w-0">
                <div className="text-sm font-semibold">{t("ailab.catalog_title")}</div>
                <div className="text-[10.5px] text-muted-foreground">{t("ailab.catalog_hint")}</div>
              </div>
              <span className="ml-auto shrink-0 text-[10.5px] text-muted-foreground">{t("ailab.model_count").replace("{n}", String(AI_CATALOG.length))}</span>
            </div>

            <div className="mb-3 flex flex-wrap gap-1">
              <button
                onClick={() => setFilter("all")}
                className={cn(
                  "rounded-full border px-2 py-0.5 text-[11.5px] font-semibold",
                  filter === "all" ? "border-primary/60 bg-primary/15 text-primary" : "border-border bg-surface",
                )}
              >
                {t("ailab.filter_all")}
              </button>
              {Object.entries(MODALITY_META).map(([k, v]) => (
                <button
                  key={k}
                  onClick={() => setFilter(k as AIModality)}
                  className={cn(
                    "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11.5px] font-semibold",
                    filter === k ? "border-primary/60 bg-primary/15 text-primary" : "border-border bg-surface hover:border-border-strong",
                  )}
                >
                  <ModalityGlyph icon={v.icon} className={filter === k ? "text-primary" : "text-muted-foreground"} />
                  {t(v.label)}
                </button>
              ))}
            </div>

            <div className="min-h-0 flex-1 space-y-2 overflow-y-auto pr-1">
              {catalog.map((m) => (
                <button
                  key={m.id}
                  onClick={() => useModelInChat(m)}
                  className="block w-full rounded-lg border border-border bg-surface p-3 text-left transition-colors hover:border-primary/50"
                >
                  <div className="flex items-center gap-2">
                    <span className="grid h-7 w-7 shrink-0 place-items-center rounded-md border border-border/70 bg-background text-primary">
                      <ModalityGlyph icon={MODALITY_META[m.modality].icon} className="h-3.5 w-3.5" />
                    </span>
                    <span className="text-[13px] font-bold">{m.name}</span>
                    <span className="text-[11px] text-muted-foreground">· {m.vendor}</span>
                    {m.badge && (
                      <span className={cn(
                        "ml-auto rounded-full px-1.5 py-0.5 text-[9.5px] font-bold uppercase tracking-wider",
                        m.badge === "flagship" && "bg-primary/20 text-primary",
                        m.badge === "fast" && "bg-primary/15 text-primary",
                        m.badge === "cheap" && "bg-success/15 text-success",
                        m.badge === "new" && "bg-accent/15 text-accent",
                        m.badge === "byok" && "bg-muted text-muted-foreground",
                      )}>
                        {m.badge === "byok" ? "BYOK" : m.badge}
                      </span>
                    )}
                  </div>
                  <div className="mt-1 text-[12px] leading-snug text-muted-foreground">{t(m.tagline)}</div>
                  <div className="mt-1.5 flex flex-wrap items-center gap-1">
                    {m.strengths.map((s) => (
                      <span key={s} className="rounded bg-background px-1.5 py-0.5 text-[10.5px] text-muted-foreground">{t(s)}</span>
                    ))}
                    <span className="ml-auto inline-flex items-center gap-0.5 text-[10.5px] text-primary">
                      {t("ailab.fill_key")}
                      <ChevronRight className="h-3 w-3" />
                    </span>
                  </div>
                </button>
              ))}
            </div>
          </section>
        </aside>

        {/* Bottom: BYOK config + per-provider tutorial (full-width, spans both grid columns) */}
        <section className="panel p-6 lg:col-span-2">
          <div className="mb-4 flex flex-wrap items-center gap-2">
            <KeyRound className="h-4 w-4 text-primary" />
            <div className="text-base font-semibold">{t("ailab.byok_title")}</div>
            <span className="rounded-full border border-border bg-surface px-2 py-0.5 text-[10.5px] font-semibold text-muted-foreground">
              {t("ailab.openai_compatible_badge")}
            </span>
            <label className="ml-auto flex items-center gap-2 text-[12.5px]">
              <input
                type="checkbox"
                checked={byok.enabled}
                onChange={(e) => setByok((p) => ({ ...p, enabled: e.target.checked }))}
                className="h-4 w-4 accent-primary"
              />
              <span className="font-semibold">{t("ailab.byok_enable")}</span>
              <span className="text-[11px] text-muted-foreground">{t("ailab.byok_default_hint")}</span>
            </label>
          </div>

          <div className="mb-4">
            <div className="text-eyebrow mb-1.5">{t("ailab.unlocked_vendors_hint")}</div>
            <div className="flex flex-wrap gap-1.5">
              {BYOK_PRESETS.map((p) => (
                <button
                  key={p.id}
                  onClick={() => applyPreset(p.id)}
                  className={cn(
                    "rounded-full border px-3 py-1 text-[12px] font-semibold transition-colors",
                    byok.presetId === p.id
                      ? "border-primary/60 bg-primary/15 text-primary"
                      : "border-border bg-surface hover:border-border-strong",
                  )}
                >
                  {p.name}
                </button>
              ))}
            </div>
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            {/* Left: form */}
            <div className="space-y-3">
              <div>
                <div className="text-eyebrow mb-1">Base URL</div>
                <input
                  value={byok.baseUrl}
                  onChange={(e) => setByok((p) => ({ ...p, baseUrl: e.target.value }))}
                  placeholder="https://api.openai.com/v1"
                  className="w-full rounded-lg border border-border bg-surface px-3 py-2 text-[13px] focus:border-primary focus:outline-none"
                />
              </div>
              <div>
                <div className="mb-1 flex items-center justify-between">
                  <div className="text-eyebrow">API Key</div>
                  {byok.apiKey && (
                    <div className="font-mono text-[11px] text-muted-foreground">
                      {t("ailab.current_key_prefix")}{byok.apiKey.slice(0, 3)}{"•".repeat(Math.max(4, Math.min(12, byok.apiKey.length - 7)))}{byok.apiKey.slice(-4)}
                    </div>
                  )}
                </div>
                <div className="relative">
                  <input
                    type={showApiKey ? "text" : "password"}
                    value={byok.apiKey}
                    onChange={(e) => setByok((p) => ({ ...p, apiKey: e.target.value }))}
                    placeholder="sk-..."
                    className="w-full rounded-lg border border-border bg-surface px-3 py-2 pr-16 text-[13px] focus:border-primary focus:outline-none"
                  />
                  <button
                    onClick={() => setShowApiKey((v) => !v)}
                    className="absolute right-2 top-1/2 -translate-y-1/2 rounded-md border border-border bg-background px-2 py-0.5 text-[11px] text-muted-foreground hover:text-foreground"
                  >
                    {showApiKey ? t("ailab.hide") : t("ailab.show")}
                  </button>
                </div>
              </div>
              <div>
                <div className="text-eyebrow mb-1">{t("ailab.model_id_label")}</div>
                <input
                  value={byok.model}
                  onChange={(e) =>
                    setByok((p) => ({
                      ...p,
                      model: isDeepseekApiUrl(p.baseUrl)
                        ? coerceModelForEndpoint(p.baseUrl, e.target.value)
                        : normalizeUpstreamModelId(e.target.value),
                    }))
                  }
                  placeholder={t("ailab.model_id_placeholder")}
                  className="w-full rounded-lg border border-border bg-surface px-3 py-2 text-[13px] focus:border-primary focus:outline-none"
                />
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <button
                  onClick={async () => {
                    if (testing) return;
                    setTesting(true);
                    setHealthResult(null);
                    const ctrl = new AbortController();
                    const timer = setTimeout(() => ctrl.abort(), 8000);
                    try {
                      const res = await fetch("/api/ai/health", {
                        method: "POST",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({
                          baseUrl: byok.baseUrl,
                          apiKey: byok.apiKey,
                          model: coerceModelForEndpoint(byok.baseUrl, byok.model),
                        }),
                        signal: ctrl.signal,
                      });
                      const data = await res.json();
                      setHealthResult(data);
                      if (data.ok && data.status === "healthy") success(t("ailab.health_ok_title"), `${data.reason} · ${data.latencyMs}ms`);
                      else if (data.ok) info(t("ailab.health_ok_degraded_title"), data.reason);
                      else error(t("ailab.health_fail_title"), data.reason);
                    } catch (e: any) {
                      const timedOut = e?.name === "AbortError";
                      setHealthResult({
                        ok: false,
                        status: timedOut ? "unreachable" : "invalid",
                        latencyMs: 8000,
                        reason: timedOut ? t("ailab.health_timeout_reason") : t("ailab.health_network_reason"),
                        suggestion: timedOut
                          ? t("ailab.health_timeout_suggestion")
                          : t("ailab.health_network_suggestion"),
                        checkedAt: new Date().toISOString(),
                      });
                      error(t("ailab.health_fail_title"), timedOut ? t("ailab.health_timeout_short") : t("ailab.health_network_short"));
                    } finally {
                      clearTimeout(timer);
                      setTesting(false);
                    }
                  }}
                  disabled={testing}
                  className="inline-flex items-center gap-1.5 rounded-md border border-primary/50 bg-primary/10 px-3 py-1.5 text-[12px] font-bold text-primary hover:bg-primary/15 disabled:opacity-60"
                >
                  {testing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Activity className="h-3.5 w-3.5" />}
                  {testing ? t("ailab.testing") : t("ailab.test_connection")}
                </button>
                <button
                  onClick={() => {
                    try { localStorage.removeItem(BYOK_KEY); } catch {}
                    setByok({ enabled: false, presetId: byok.presetId, baseUrl: "", apiKey: "", model: "" });
                    setShowApiKey(false);
                    setHealthResult(null);
                    success(t("ailab.clear_cache_toast_title"), t("ailab.clear_cache_toast_desc"));
                  }}
                  className="rounded-md border border-border bg-surface px-2.5 py-1.5 text-[11.5px] font-semibold text-muted-foreground hover:border-destructive/50 hover:text-destructive"
                >
                  {t("ailab.clear_cache")}
                </button>
              </div>
              {healthResult && (
                <div
                  className={cn(
                    "rounded-lg border p-3 text-[12px]",
                    healthResult.ok && healthResult.status === "healthy" && "border-success/50 bg-success/10",
                    healthResult.ok && healthResult.status !== "healthy" && "border-warning/50 bg-warning/10",
                    !healthResult.ok && "border-destructive/50 bg-destructive/10",
                  )}
                >
                  <div className="flex items-center gap-2">
                    {healthResult.ok && healthResult.status === "healthy" ? (
                      <Check className="h-4 w-4 text-success" />
                    ) : healthResult.ok ? (
                      <AlertTriangle className="h-4 w-4 text-warning" />
                    ) : (
                      <XCircle className="h-4 w-4 text-destructive" />
                    )}
                    <div className="text-[13px] font-bold">
                      {healthResult.ok && healthResult.status === "healthy" && t("ailab.health_status_ok")}
                      {healthResult.ok && healthResult.status !== "healthy" && t("ailab.health_status_degraded")}
                      {!healthResult.ok && t("ailab.health_status_fail")}
                    </div>
                    <div className="ml-auto font-mono text-[11px] text-muted-foreground">
                      {healthResult.latencyMs}ms · {new Date(healthResult.checkedAt).toLocaleTimeString()}
                    </div>
                  </div>
                  <div className="mt-1.5 text-foreground">{healthResult.reason}</div>
                  <div className="mt-1 flex gap-1.5 text-muted-foreground">
                    <ChevronRight className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary" />
                    <span>{t("ailab.health_suggestion_prefix")}{healthResult.suggestion}</span>
                  </div>
                </div>
              )}
              <div className="flex items-start gap-2 rounded-lg border border-border bg-surface p-3 text-[11.5px] text-muted-foreground">
                <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-success" />
                <div>
                  <div className="font-semibold text-foreground">{t("ailab.key_privacy_title")}</div>
                  <div className="mt-0.5">{t("ailab.key_privacy_body")}</div>
                </div>
              </div>
            </div>

            {/* Right: per-provider tutorial */}
            <div className="rounded-xl border border-primary/30 bg-primary/[0.04] p-4">
              <div className="mb-3 flex flex-wrap items-center gap-2">
                <span className="rounded-md bg-primary/15 px-2 py-0.5 text-[11px] font-bold uppercase tracking-wider text-primary">
                  {t("ailab.tutorial_badge")}
                </span>
                <div className="text-[14px] font-bold">{t("ailab.tutorial_title").replace("{brand}", activePresetGuide.brand)}</div>
                <div className="ml-auto flex flex-wrap gap-1.5 text-[11px]">
                  {activePresetGuide.homepage && (
                    <a href={activePresetGuide.homepage} target="_blank" rel="noreferrer"
                      className="rounded-md border border-border bg-background px-2 py-0.5 hover:border-primary/60 hover:text-primary">
                      {t("ailab.link_homepage")}
                    </a>
                  )}
                  {activePresetGuide.console && (
                    <a href={activePresetGuide.console} target="_blank" rel="noreferrer"
                      className="rounded-md border border-border bg-background px-2 py-0.5 hover:border-primary/60 hover:text-primary">
                      {t("ailab.link_console")}
                    </a>
                  )}
                  {activePresetGuide.pricing && (
                    <a href={activePresetGuide.pricing} target="_blank" rel="noreferrer"
                      className="rounded-md border border-border bg-background px-2 py-0.5 hover:border-primary/60 hover:text-primary">
                      {t("ailab.link_pricing")}
                    </a>
                  )}
                </div>
              </div>
              {byok.presetId === "custom" && (
                <div className="mb-3 rounded-lg border border-primary/30 bg-primary/[0.06] px-3 py-2 text-[11.5px] leading-relaxed text-foreground">
                  {t("ailab.byok_custom_hint")}
                </div>
              )}
              <ol className="space-y-2.5">
                {activePresetGuide.steps.map((s, i) => (
                  <li key={i} className="flex gap-3">
                    <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-primary text-[11px] font-bold text-primary-foreground">
                      {i + 1}
                    </span>
                    <div className="min-w-0">
                      <div className="text-[13px] font-bold">{t(s.title)}</div>
                      <div className="mt-0.5 text-[12px] leading-relaxed text-muted-foreground">{t(s.detail)}</div>
                    </div>
                  </li>
                ))}
              </ol>
              {activePresetGuide.notes && activePresetGuide.notes.length > 0 && (
                <ul className="mt-3 space-y-1 border-t border-border pt-3">
                  {activePresetGuide.notes.map((n, i) => (
                    <li key={i} className="flex gap-2 text-[11.5px] text-muted-foreground">
                      <span className="text-primary">•</span>
                      <span>{t(n)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </section>
      </div>
    </AppShell>
  );
}
