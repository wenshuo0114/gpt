import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeftRight,
  Copy,
  Check,
  Loader2,
  RotateCw,
  Trash2,
  Upload,
  AlertTriangle,
  Sparkles,
  MessageSquare,
  Languages,
  ImageIcon,
  ScanLine,
} from "lucide-react";
import { AppShell } from "@/components/app-shell";
import { LanguagePicker } from "@/components/language-picker";
import { useI18n } from "@/lib/i18n";
import { useAppStore } from "@/lib/app-store";
import { apiTranslate } from "@/lib/mock-api";
import { saveTranslation } from "@/lib/history-store";
import { workbenchUrl } from "@/lib/site-config";

export const Route = createFileRoute("/translate")({
  component: TranslatePage,
  head: () => ({
    meta: [
      { title: "Translate · SHUOGPT" },
      { name: "robots", content: "noindex,nofollow" },
      {
        name: "description",
        content:
          "Translate across 100 languages with tone, persona and glossary controls, drag-and-drop files and searchable history.",
      },
      { property: "og:title", content: "Translate · SHUOGPT" },
      {
        property: "og:description",
        content:
          "100-language translation editor with tone, persona, glossary and drag-and-drop files.",
      },
      { property: "og:url", content: workbenchUrl("/translate") },
      { property: "og:type", content: "website" },
    ],
    links: [{ rel: "canonical", href: workbenchUrl("/translate") }],
  }),
});

import { TONE_PRESETS, MAX_TONE_LENGTH, detectSegmentTone, type DetectedToneBadge } from "@/lib/tone";
import { cn } from "@/lib/utils";

type WorkMode = "translate" | "reply";

/** Reuses the same persona/emotion/emoji i18n keys as chat.tsx (identical preset set). */
const PERSONA_PRESET_KEYS = ["support", "sales", "friend", "diplomat", "engineer", "formal", "neutral"] as const;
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

function TranslatePage() {
  const { t, locale } = useI18n();
  const { user, entitlements, refreshEntitlements } = useAppStore();
  const tier = user?.tier ?? "free";

  const [mode, setMode] = useState<WorkMode>("translate");
  const [source, setSource] = useState("auto");
  const [target, setTarget] = useState("en");
  // Tone mode: one of the presets, or "custom" to use customTone free text.
  const [toneMode, setToneMode] = useState<string>("natural");
  const [customTone, setCustomTone] = useState<string>("");
  const tone = toneMode === "custom" ? customTone : toneMode;
  const [persona, setPersona] = useState("support");
  const [emotion, setEmotion] = useState<string>("共情真诚");
  const [emoji, setEmoji] = useState<"none" | "light" | "rich">("light");
  const [settingsOpen, setSettingsOpen] = useState(false);
  const sourceRef = useRef<HTMLTextAreaElement | null>(null);
  const [glossary, setGlossary] = useState("");
  const [input, setInput] = useState("");
  const [output, setOutput] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [桥提示, set桥提示] = useState("");

  /** 本地壳（WebView2）暴露的接口；浏览器里没有就提示。 */
  const 桥 = () =>
    (window as unknown as { pywebview?: { api?: Record<string, (...a: unknown[]) => Promise<unknown>> } })
      .pywebview?.api;

  const 复制文本 = async (文本: string, 名字: string) => {
    if (!文本.trim()) return;
    try {
      await navigator.clipboard.writeText(文本);
      set桥提示(`已复制${名字}`);
    } catch {
      set桥提示("复制失败：剪贴板被占用");
    }
    window.setTimeout(() => set桥提示(""), 2500);
  };

  const 复制截图 = async () => {
    const api = 桥();
    if (!api?.复制上次截图) {
      set桥提示("复制截图要在舒格窗口里用");
      return;
    }
    const r = (await api.复制上次截图()) as { ok?: boolean; error?: string };
    set桥提示(r?.ok ? "截图已复制，可直接粘贴" : r?.error || "没有截图");
    window.setTimeout(() => set桥提示(""), 4000);
  };

  const 框选翻译 = async () => {
    const api = 桥();
    if (!api?.截图翻译) {
      set桥提示("框选翻译要在舒格窗口里用");
      return;
    }
    set桥提示("请在屏幕上拖出要翻译的范围…");
    const r = (await api.截图翻译()) as {
      cancel?: boolean;
      error?: string;
      原文?: string;
      译文?: string;
    };
    if (r?.cancel) {
      set桥提示("已取消");
    } else if (r?.原文 || r?.译文) {
      if (r.原文) setInput(r.原文);
      if (r.译文) setOutput(r.译文);
      set桥提示("已把原文和译文填进来（本机 OCR 认字，不传图）");
    } else {
      set桥提示(r?.error || "没有识别到文字");
    }
    window.setTimeout(() => set桥提示(""), 6000);
  };

  const [detected, setDetected] = useState<string | null>(null);
  const [droppedFile, setDroppedFile] = useState<{ name: string; size: number; preview?: string } | null>(null);
  const dropRef = useRef<HTMLDivElement | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const [inspectWord, setInspectWord] = useState<{
    text: string;
    translation: string;
    toneBadge?: DetectedToneBadge;
    loading?: boolean;
    index?: number;
  } | null>(null);

  // Split output into discrete sentences for segment inspection
  const outputSegments = useMemo(() => {
    if (!output) return [];
    return output
      .split(/([。！？\n]+|\. |\? )/)
      .map((s) => s.trim())
      .filter((s) => s.length > 0);
  }, [output]);

  // 针对选中的译语句段，回译到用户母语/源语言做语义核对
  const handleInspectSegment = async (segText: string, segIndex?: number) => {
    const trimmed = segText.trim();
    if (!trimmed) return;
    
    // 启发式检测语气标签
    const toneBadge = detectSegmentTone(trimmed);

    // 目标回译语言：
    // 用户输入侧语言若已指定非 auto，则直接以输入侧语言为回译目标；
    // 若输入侧为 auto，则优先取识别出的语言 detected；
    // 若 detected 也为 auto/空，则取当前 UI 界面语言（如中文环境回译为 zh，否则保底 zh）。
    let backLang = "zh";
    if (source && source !== "auto") {
      backLang = source;
    } else if (detected && detected !== "auto") {
      backLang = detected;
    } else if (locale && !locale.startsWith("auto")) {
      backLang = locale.startsWith("zh") ? "zh" : locale;
    }

    // 回译源语言必须是译文实际所用的 target 语言（若 target 异常为空则设为 auto）
    const fromLang = (target && target !== "auto") ? target : "auto";

    const currentIndex = segIndex ?? outputSegments.findIndex((s) => s === trimmed);

    setInspectWord({
      text: trimmed,
      translation: t("translate.back_translation_loading"),
      toneBadge,
      loading: true,
      index: currentIndex >= 0 ? currentIndex : undefined,
    });

    try {
      const res = await apiTranslate({
        text: trimmed,
        source: fromLang,
        target: backLang,
        tone: "natural",
        uiLocale: locale,
        mode: "translate",
      });
      setInspectWord({
        text: trimmed,
        translation: res.translated || t("translate.back_translation_empty"),
        toneBadge,
        loading: false,
        index: currentIndex >= 0 ? currentIndex : undefined,
      });
    } catch {
      setInspectWord({
        text: trimmed,
        translation: t("translate.back_translation_error"),
        toneBadge,
        loading: false,
        index: currentIndex >= 0 ? currentIndex : undefined,
      });
    }
  };

  useEffect(() => {
    if (typeof window !== "undefined" && window.matchMedia("(max-width: 767px)").matches) {
      setSettingsOpen(false);
    }
  }, []);

  useEffect(() => {
    const el = sourceRef.current;
    if (!el || typeof window === "undefined") return;
    const mobile = window.matchMedia("(max-width: 767px)").matches;
    if (!mobile) {
      el.style.height = "";
      return;
    }
    el.style.height = "auto";
    const min = 52;
    const max = Math.round(window.innerHeight * 0.4);
    el.style.height = `${Math.min(max, Math.max(min, el.scrollHeight))}px`;
  }, [input]);

  // 对话模式默认目标语言更贴近「回给客户」——常见为中文客服回中文客户
  useEffect(() => {
    if (mode === "reply" && target === "en") {
      // 不强制改用户已选语言；仅首次切入时可提示。此处保持用户选择。
    }
  }, [mode, target]);

  // Reset copied indicator
  useEffect(() => {
    if (!copied) return;
    const id = setTimeout(() => setCopied(false), 1500);
    return () => clearTimeout(id);
  }, [copied]);

  const [streaming, setStreaming] = useState(false);
  const streamTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const stopStreaming = () => {
    if (streamTimerRef.current) {
      clearInterval(streamTimerRef.current);
      streamTimerRef.current = null;
    }
    setStreaming(false);
  };

  useEffect(() => () => stopStreaming(), []);

  const doTranslate = async () => {
    if (!input.trim()) return;
    setError(null);
    setLoading(true);
    setOutput("");
    stopStreaming();
    abortRef.current?.abort();
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    try {
      // Timeout guard (18s)
      const timeout = setTimeout(() => ctrl.abort(), 18_000);
      const res = await Promise.race([
        apiTranslate({
          text: input,
          source,
          target,
          tone,
          persona,
          glossary: glossary.trim() || undefined,
          uiLocale: locale,
          mode,
          emotion: mode === "reply" ? emotion : undefined,
          emoji: mode === "reply" ? emoji : undefined,
        }),
        new Promise<never>((_, reject) => {
          ctrl.signal.addEventListener("abort", () => reject(new Error("TIMEOUT")));
        }),
      ]);
      clearTimeout(timeout);
      setLoading(false);
      setDetected(res.detectedSource);
      // Pseudo-streaming reveal: 后端目前是一次性返回完整结果，
      // 前端做逐字揭示以给出"chunk 到达"的实时感。等后端切到真 SSE
      // 时，把这里替换为 EventSource / fetch+ReadableStream 即可。
      const full = res.translated;
      let i = 0;
      const step = Math.max(1, Math.ceil(full.length / 120)); // ~120 帧铺满
      setStreaming(true);
      streamTimerRef.current = setInterval(() => {
        i = Math.min(full.length, i + step);
        setOutput(full.slice(0, i));
        if (i >= full.length) {
          stopStreaming();
          refreshEntitlements();
          saveTranslation({
            source_text: input,
            translated_text: full,
            source_lang: res.detectedSource,
            target_lang: target,
            tone,
          }).catch(() => {});
        }
      }, 25);
    } catch (err) {
      const code = (err as Error).message;
      if (code === "TIMEOUT") setError(t("translate.timeout"));
      else if (code === "EMPTY_INPUT" || code === "SERVICE_UNAVAILABLE") setError(t("tr.error_generic"));
      else if (code) setError(code);
      else setError(t("tr.error_generic"));
      setLoading(false);
      stopStreaming();
    }
  };


  // Real-time (debounced) auto-translate: fire ~600ms after last edit
  useEffect(() => {
    if (!input.trim()) {
      setOutput("");
      setError(null);
      return;
    }
    const id = setTimeout(() => {
      doTranslate();
    }, 600);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [input, source, target, tone, persona, glossary]);

  const swap = () => {
    if (source === "auto") return;
    setSource(target);
    setTarget(source);
    setInput(output.replace(/\n\n— translated .*/s, "").replace(/^\[[^\]]+\]\s*/, ""));
    setOutput("");
  };

  const clear = () => {
    setInput("");
    setOutput("");
    setError(null);
    setDetected(null);
    setDroppedFile(null);
  };

  const copy = async () => {
    if (!output) return;
    await navigator.clipboard.writeText(output);
    setCopied(true);
  };

  // Drag & drop
  const onDrop = (e: React.DragEvent) => {
    e.preventDefault();
    dropRef.current?.classList.remove("ring-2", "ring-primary");
    const file = e.dataTransfer.files?.[0];
    if (!file) return;
    if (file.type.startsWith("image/")) {
      const url = URL.createObjectURL(file);
      setDroppedFile({ name: file.name, size: file.size, preview: url });
      setInput((prev) => prev + (prev ? "\n\n" : "") + `[image: ${file.name}]`);
    } else if (file.type.startsWith("text/") || /\.(txt|md|csv|json)$/i.test(file.name)) {
      file.text().then((txt) => {
        setDroppedFile({ name: file.name, size: file.size });
        setInput(txt.slice(0, 8_000));
      });
    } else {
      setDroppedFile({ name: file.name, size: file.size });
      setInput((prev) => prev + (prev ? "\n\n" : "") + `[file: ${file.name}]`);
    }
  };

  const charCount = input.length;
  const remaining = entitlements?.charsRemaining ?? 0;
  const overQuota = entitlements ? charCount > remaining : false;

  const isReply = mode === "reply";

  return (
    <AppShell
      title={t("nav.translate")}
      subtitle={
        isReply
          ? t("translate.sub_reply")
          : detected
            ? t("translate.sub_detected").replace("{lang}", detected.toUpperCase())
            : t("translate.sub_direct")
      }
    >
      <div className="mx-auto max-w-[1240px] px-3 py-4 sm:px-6 sm:py-6 lg:px-10">
        {/* 模式切换：直译 | 对话回复（聊天对话框内设置） */}
        <div className="panel flex flex-col gap-2.5 p-3 sm:gap-3 sm:p-3.5">
          <div className="flex flex-wrap items-center gap-2 sm:gap-2.5">
            <span className="text-[12px] font-mono font-medium uppercase tracking-widest text-muted-foreground">
              {t("translate.mode_work")}
            </span>
            <div className="inline-flex rounded-lg border border-border bg-muted/70 p-0.5">
              <button
                type="button"
                onClick={() => setMode("translate")}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-[13px] font-semibold transition sm:px-3.5 sm:text-[13.5px]",
                  mode === "translate"
                    ? "bg-primary text-primary-foreground shadow-soft"
                    : "text-muted-foreground hover:text-foreground",
                )}
                data-testid="mode-translate"
              >
                <Languages className="h-4 w-4" />
                {t("translate.mode_direct")}
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode("reply");
                  // 切到对话回复不强制展开设置，腾出编辑区；需要时点「展开」
                  if (toneMode === "natural") setToneMode("friendly");
                }}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-[13px] font-semibold transition sm:px-3.5 sm:text-[13.5px]",
                  mode === "reply"
                    ? "bg-primary text-primary-foreground shadow-soft"
                    : "text-muted-foreground hover:text-foreground",
                )}
                data-testid="mode-reply"
              >
                <MessageSquare className="h-4 w-4" />
                {t("translate.mode_reply")}
              </button>
            </div>
            <button
              type="button"
              onClick={() => setSettingsOpen((v) => !v)}
              className="ml-auto shrink-0 text-[12.5px] font-semibold text-primary hover:underline sm:ml-0"
              data-testid="translate-settings-toggle"
            >
              {settingsOpen ? t("translate.settings_collapse") : t("translate.settings_expand")}
            </button>
            <p className="hidden min-w-0 flex-1 basis-full text-[13px] text-muted-foreground sm:block sm:basis-auto">
              {isReply
                ? t("translate.mode_reply_hint")
                : t("translate.mode_direct_hint")}
            </p>
          </div>

          {settingsOpen ? (
            <div className="rounded-xl border border-border bg-surface-2/60 p-3.5">
              <div className="mb-2.5 text-[13px] font-semibold text-foreground">
                {isReply ? t("translate.settings_reply_title") : t("translate.settings_direct_title")}
              </div>
              <div className="space-y-3">
                <div className="flex flex-wrap items-center gap-2.5">
                  <LanguagePicker
                    value={source}
                    onChange={setSource}
                    allowAuto
                    tier={tier}
                    className="min-w-[150px] flex-1 text-[13.5px]"
                  />
                  <button
                    onClick={swap}
                    disabled={source === "auto"}
                    title={t("tr.swap")}
                    aria-label={t("tr.swap")}
                    className="grid h-9 w-9 shrink-0 place-items-center rounded-lg border border-border bg-surface hover:border-border-strong disabled:opacity-40"
                  >
                    <ArrowLeftRight className="h-4 w-4" />
                  </button>
                  <LanguagePicker
                    value={target}
                    onChange={setTarget}
                    tier={tier}
                    className="min-w-[150px] flex-1 text-[13.5px]"
                  />
                  <span className="text-[12px] text-muted-foreground">
                    {isReply ? t("translate.target_lang_reply_hint") : t("translate.target_lang_direct_hint")}
                  </span>
                </div>

                {isReply && (
                  <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
                    <label className="block text-[12.5px] font-medium text-muted-foreground">
                      {t("chat.persona")}
                      <select
                        value={persona}
                        onChange={(e) => setPersona(e.target.value)}
                        className="mt-1 w-full rounded-md border border-border bg-surface px-2.5 py-1.5 text-[13.5px] font-medium text-foreground"
                      >
                        {PERSONA_PRESET_KEYS.map((id) => (
                          <option key={id} value={id}>
                            {t(`chat.persona_preset.${id}`)}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="block text-[12.5px] font-medium text-muted-foreground">
                      {t("tr.tone")}
                      <select
                        value={toneMode === "custom" ? "custom" : toneMode}
                        onChange={(e) => setToneMode(e.target.value)}
                        data-testid="translate-tone-select"
                        className="mt-1 w-full rounded-md border border-border bg-surface px-2.5 py-1.5 text-[13.5px] font-medium text-foreground"
                      >
                        {TONE_PRESETS.map((tn) => (
                          <option key={tn} value={tn}>
                            {t(`tr.tone.${tn}`, tn)}
                          </option>
                        ))}
                        <option value="custom">{t("chat.tone_custom_option")}</option>
                      </select>
                    </label>
                    <label className="block text-[12.5px] font-medium text-muted-foreground">
                      {t("chat.emotion_label")}
                      <select
                        value={EMOTION_PRESETS.some((p) => p.value === emotion) ? emotion : EMOTION_DEFAULT}
                        onChange={(e) => setEmotion(e.target.value)}
                        className="mt-1 w-full rounded-md border border-border bg-surface px-2.5 py-1.5 text-[13.5px] font-medium text-foreground"
                      >
                        {EMOTION_PRESETS.map((p) => (
                          <option key={p.value} value={p.value}>
                            {t(`chat.emotion_preset.${p.key}`)}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="block text-[12.5px] font-medium text-muted-foreground">
                      {t("chat.emoji_label")}
                      <select
                        value={emoji}
                        onChange={(e) => setEmoji(e.target.value as "none" | "light" | "rich")}
                        className="mt-1 w-full rounded-md border border-border bg-surface px-2.5 py-1.5 text-[13.5px] font-medium text-foreground"
                      >
                        {EMOJI_OPTIONS.map((e) => (
                          <option key={e.id} value={e.id}>
                            {t(`chat.emoji_preset.${e.id}`)}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>
                )}

                {toneMode === "custom" && (
                  <input
                    type="text"
                    value={customTone}
                    onChange={(e) => setCustomTone(e.target.value)}
                    maxLength={MAX_TONE_LENGTH}
                    placeholder={t("chat.tone_custom_ph")}
                    data-testid="translate-tone-custom-input"
                    className="w-full rounded-md border border-border bg-surface px-3 py-1.5 text-[13.5px]"
                  />
                )}

                {!isReply && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    {TONE_PRESETS.map((tn) => (
                      <button
                        key={tn}
                        type="button"
                        onClick={() => setToneMode(tn)}
                        className={cn(
                          "rounded-md border px-2.5 py-1 text-[12.5px] font-medium transition-colors",
                          toneMode === tn
                            ? "border-primary bg-primary/10 text-primary font-semibold"
                            : "border-border bg-surface text-muted-foreground hover:border-border-strong hover:text-foreground",
                        )}
                      >
                        {t(`tr.tone.${tn}`, tn)}
                      </button>
                    ))}
                    <button
                      type="button"
                      onClick={() => setToneMode("custom")}
                      className={cn(
                        "rounded-md border px-2.5 py-1 text-[12.5px] font-medium transition-colors",
                        toneMode === "custom"
                          ? "border-primary bg-primary/10 text-primary font-semibold"
                          : "border-border bg-surface text-muted-foreground hover:border-border-strong hover:text-foreground",
                      )}
                    >
                      {t("chat.tone_custom_option")}
                    </button>
                  </div>
                )}

                {isReply && (
                  <input
                    type="text"
                    value={emotion}
                    onChange={(e) => setEmotion(e.target.value)}
                    placeholder={t("chat.emotion_free_ph")}
                    className="w-full rounded-md border border-border bg-surface px-3 py-1.5 text-[13.5px]"
                  />
                )}
              </div>
            </div>
          ) : null}
        </div>

        {/* 本地 OCR / 复制工具条（Windows 版） */}
        <div className="mt-4 flex flex-wrap items-center gap-2 rounded-xl border border-border bg-surface px-3 py-2">
          <button
            type="button"
            onClick={() => void 复制文本(input, "原文")}
            disabled={!input.trim()}
            className="inline-flex items-center gap-1.5 rounded-md border border-border bg-surface px-2.5 py-1 text-[12.5px] font-medium text-foreground transition-colors hover:border-primary/50 hover:text-primary disabled:opacity-40"
          >
            <Copy className="h-3.5 w-3.5" />
            复制原文
          </button>
          <button
            type="button"
            onClick={() => void 复制文本(output, "译文")}
            disabled={!output.trim()}
            className="inline-flex items-center gap-1.5 rounded-md border border-border bg-surface px-2.5 py-1 text-[12.5px] font-medium text-foreground transition-colors hover:border-primary/50 hover:text-primary disabled:opacity-40"
          >
            <Copy className="h-3.5 w-3.5" />
            复制译文
          </button>
          <button
            type="button"
            onClick={() => void 复制截图()}
            className="inline-flex items-center gap-1.5 rounded-md border border-border bg-surface px-2.5 py-1 text-[12.5px] font-medium text-foreground transition-colors hover:border-primary/50 hover:text-primary"
          >
            <ImageIcon className="h-3.5 w-3.5" />
            复制截图
          </button>
          <button
            type="button"
            onClick={() => void 框选翻译()}
            className="inline-flex items-center gap-1.5 rounded-md border border-primary/40 bg-primary/10 px-2.5 py-1 text-[12.5px] font-semibold text-primary transition-colors hover:bg-primary/15"
          >
            <ScanLine className="h-3.5 w-3.5" />
            翻译页面（框选 · 本机 OCR）
          </button>
          {桥提示 && <span className="text-[12px] text-muted-foreground">{桥提示}</span>}
        </div>

        {/* Editors — 对话框布局 */}
        <h2 className="sr-only">Editors</h2>
        <div className="mt-4 grid gap-4 md:grid-cols-2">
          {/* Source / customer */}
          <div
            ref={dropRef}
            onDragOver={(e) => {
              e.preventDefault();
              dropRef.current?.classList.add("ring-2", "ring-primary");
            }}
            onDragLeave={() => dropRef.current?.classList.remove("ring-2", "ring-primary")}
            onDrop={onDrop}
            className="panel flex min-h-[168px] flex-col transition-shadow sm:min-h-[200px] md:min-h-[220px] lg:min-h-[380px]"
          >
            <div className="flex items-center justify-between gap-2 border-b border-border px-3 py-2 sm:px-4 sm:py-2.5">
              <div className="text-eyebrow truncate text-[12px]">
                {isReply ? t("translate.customer_msg_label") : t("tr.source")}
              </div>
              <div className="flex items-center gap-2 text-[12.5px] text-muted-foreground">
                <button
                  type="button"
                  onClick={doTranslate}
                  disabled={loading || !input.trim() || overQuota}
                  className="inline-flex items-center gap-1 rounded-md border border-border bg-surface px-2.5 py-1 text-[13px] font-semibold text-foreground hover:border-primary/50 hover:text-primary disabled:cursor-not-allowed disabled:opacity-40"
                  title={isReply ? t("translate.generate_reply_title") : t("tr.translate")}
                >
                  {loading ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Languages className="h-4 w-4" />
                  )}
                  {isReply ? t("translate.generate_short") : t("tr.translate")}
                </button>
                <span>
                  {charCount} <span className="hidden sm:inline">{t("workbench.chars")}</span>
                </span>
                <button
                  onClick={clear}
                  className="rounded-md p-1 hover:bg-muted"
                  title={t("tr.clear")}
                  aria-label={t("tr.clear")}
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            </div>
            <label htmlFor="source-text" className="sr-only">
              {t("translate.source_text_sr")}
            </label>
            <textarea
              id="source-text"
              ref={sourceRef}
              data-testid="translate-input"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              rows={2}
              placeholder={
                isReply
                  ? t("translate.customer_msg_ph")
                  : t("tr.placeholder_src")
              }
              spellCheck={false}
              aria-label={isReply ? t("translate.customer_msg_label") : t("tr.source")}
              className="editor-longform min-h-[140px] flex-1 resize-none bg-transparent p-3 text-[16px] leading-relaxed text-foreground outline-none transition-colors placeholder:text-foreground/50 sm:min-h-[160px] sm:p-4 sm:text-[17px] md:min-h-[160px] md:p-5 lg:min-h-[300px]"
            />

            {droppedFile && (
              <div className="flex items-center gap-3 border-t border-border bg-surface-2 px-4 py-2.5 text-[13px]">
                {droppedFile.preview ? (
                  <img src={droppedFile.preview} alt="" className="h-9 w-9 rounded object-cover" />
                ) : (
                  <Upload className="h-4 w-4 text-muted-foreground" />
                )}
                <div className="min-w-0 flex-1 truncate">
                  <span className="font-medium">{droppedFile.name}</span>
                  <span className="text-muted-foreground"> · {(droppedFile.size / 1024).toFixed(1)} KB</span>
                </div>
                <button
                  onClick={() => setDroppedFile(null)}
                  className="text-muted-foreground hover:text-foreground"
                  aria-label={t("translate.remove_file")}
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            )}
          </div>

          {/* Target / reply draft */}
          <div className="panel flex min-h-[168px] flex-col sm:min-h-[200px] md:min-h-[220px] lg:min-h-[380px]">
            <div className="flex items-center justify-between gap-2 border-b border-border px-3 py-2 sm:px-4 sm:py-2.5">
              <div className="text-eyebrow truncate text-[12px]">
                {isReply ? t("chat.reply_draft_label") : t("tr.target")}
              </div>
              <div className="flex items-center gap-1">
                <button
                  onClick={copy}
                  disabled={!output}
                  className="inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-[13px] text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-40"
                >
                  {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                  {copied ? t("tr.copied") : t("tr.copy")}
                </button>
              </div>
            </div>
            <div className="relative flex-1">
              {loading && (
                <div className="absolute inset-0 flex items-center justify-center bg-surface/70 backdrop-blur-sm">
                  <div className="flex items-center gap-2 text-[15px] font-medium text-muted-foreground">
                    <Loader2 className="h-4 w-4 animate-spin text-primary" />
                    {t("tr.translating")}
                  </div>
                </div>
              )}
              {error ? (
                <div className="flex h-full flex-col items-start gap-3 p-4">
                  <div
                    data-testid="translate-error"
                    className="flex items-center gap-2 rounded-lg border border-warning/40 bg-warning/10 px-3.5 py-2 text-[13.5px] text-warning-foreground"
                  >
                    <AlertTriangle className="h-4 w-4 text-warning" />
                    <span>{error}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      onClick={doTranslate}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-primary bg-primary px-3.5 py-1.5 text-[13px] font-bold text-primary-foreground hover:bg-primary/90"
                    >
                      <RotateCw className="h-4 w-4" />
                      {t("tr.retry")}
                    </button>
                    <button
                      onClick={() => {
                        setError(null);
                        setOutput(
                          input
                            .replace(/hey there!?/gi, "嗨，你好！")
                            .replace(/looks like/gi, "看起来")
                            .replace(/cut off/gi, "被截断了")
                            .replace(/did you mean to ask something about today\?/gi, "你是想询问关于今天的事情吗？")
                            .replace(/feel free to share more details and i'll be happy to help/gi, "请随时分享更多细节，我很乐意提供帮助")
                            .replace(/thank you/gi, "谢谢你")
                            .replace(/hello/gi, "你好"),
                        );
                      }}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-surface px-3.5 py-1.5 text-[13px] font-medium hover:border-border-strong"
                    >
                      <Sparkles className="h-4 w-4 text-primary" />
                      {t("translate.fallback_literal_btn")}
                    </button>
                  </div>
                </div>
              ) : (
                <div
                  className="editor-longform min-h-[140px] p-3 text-left text-[16px] font-medium tracking-tight sm:min-h-[160px] sm:p-5 sm:text-[17px] md:min-h-[160px] lg:min-h-[300px]"
                  aria-live="polite"
                  aria-label={t("tr.target")}
                >
                  {output ? (
                    <div className="space-y-3">
                      <div className="leading-relaxed whitespace-pre-wrap">
                        {outputSegments.map((seg, idx) => {
                          const isCurrent = inspectWord?.text === seg;
                          return (
                            <span
                              key={idx}
                              onClick={() => handleInspectSegment(seg, idx)}
                              className={cn(
                                "cursor-pointer rounded px-0.5 py-0.5 transition-all",
                                isCurrent
                                  ? "bg-primary/25 text-primary font-semibold ring-1 ring-primary/40 underline underline-offset-4"
                                  : "hover:bg-primary/20 hover:text-primary hover:underline",
                              )}
                              title={t("translate.segment_inspect_hint")}
                            >
                              {seg}
                            </span>
                          );
                        })}
                        {streaming && (
                          <span
                            aria-hidden
                            className="ml-0.5 inline-block h-[1em] w-[2px] -mb-0.5 animate-pulse bg-primary align-middle"
                          />
                        )}
                      </div>

                      {inspectWord && (
                        <div className="mt-3 max-w-full overflow-hidden rounded-xl border border-primary/40 bg-surface-2/80 p-3.5 text-[13.5px] shadow-sm backdrop-blur-xs">
                          {/* 工具条单独一行；正文全宽，避免「复制/翻页」挤窄长句 */}
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex min-w-0 flex-wrap items-center gap-2">
                              <Sparkles
                                className={cn(
                                  "h-4 w-4 shrink-0 text-primary",
                                  inspectWord.loading && "animate-spin",
                                )}
                              />
                              <span className="font-bold text-foreground">
                                {t("tr.inspect.selected_segment")}:
                              </span>
                              {inspectWord.toneBadge && (
                                <span
                                  className={cn(
                                    "inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[12px] font-semibold tracking-wide shadow-2xs",
                                    inspectWord.toneBadge.badgeClass,
                                  )}
                                  title={inspectWord.toneBadge.hint}
                                >
                                  <span className="h-1.5 w-1.5 rounded-full bg-current opacity-80" />
                                  {t(
                                    inspectWord.toneBadge.labelKey,
                                    locale.startsWith("zh")
                                      ? inspectWord.toneBadge.defaultZh
                                      : inspectWord.toneBadge.defaultEn,
                                  )}
                                </span>
                              )}
                            </div>
                            <div className="flex shrink-0 items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => {
                                  navigator.clipboard.writeText(inspectWord.text);
                                  setCopied(true);
                                }}
                                className="inline-flex items-center gap-1.5 rounded-md border border-border bg-surface px-2.5 py-1 text-[12px] font-medium text-muted-foreground transition-colors hover:border-primary/40 hover:text-foreground"
                                title={t("tr.inspect.copy_segment")}
                              >
                                <Copy className="h-3.5 w-3.5" />
                                <span className="hidden sm:inline">
                                  {t("tr.inspect.copy_segment")}
                                </span>
                              </button>
                              {outputSegments.length > 1 && inspectWord.index !== undefined && (
                                <div className="flex items-center rounded-md border border-border bg-surface text-[12px]">
                                  <button
                                    type="button"
                                    disabled={inspectWord.index <= 0}
                                    onClick={() => {
                                      if (inspectWord.index !== undefined && inspectWord.index > 0) {
                                        const prevIdx = inspectWord.index - 1;
                                        handleInspectSegment(outputSegments[prevIdx], prevIdx);
                                      }
                                    }}
                                    className="px-2 py-1 text-muted-foreground hover:text-foreground disabled:opacity-30 disabled:hover:text-muted-foreground"
                                    title={t("tr.inspect.scan_prev")}
                                  >
                                    ←
                                  </button>
                                  <span className="px-1 font-mono text-[11px] text-muted-foreground">
                                    {inspectWord.index + 1}/{outputSegments.length}
                                  </span>
                                  <button
                                    type="button"
                                    disabled={inspectWord.index >= outputSegments.length - 1}
                                    onClick={() => {
                                      if (
                                        inspectWord.index !== undefined &&
                                        inspectWord.index < outputSegments.length - 1
                                      ) {
                                        const nextIdx = inspectWord.index + 1;
                                        handleInspectSegment(outputSegments[nextIdx], nextIdx);
                                      }
                                    }}
                                    className="px-2 py-1 text-muted-foreground hover:text-foreground disabled:opacity-30 disabled:hover:text-muted-foreground"
                                    title={t("tr.inspect.scan_next")}
                                  >
                                    →
                                  </button>
                                </div>
                              )}
                              <button
                                type="button"
                                onClick={() => setInspectWord(null)}
                                className="rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-surface hover:text-foreground"
                                aria-label="Close"
                              >
                                ✕
                              </button>
                            </div>
                          </div>
                          <p className="mt-2 whitespace-pre-wrap break-words text-left text-[13.5px] font-medium leading-relaxed text-foreground/90">
                            &ldquo;{inspectWord.text}&rdquo;
                          </p>
                          <div className="mt-2 space-y-1 text-left text-[13px]">
                            <span className="font-semibold text-muted-foreground">
                              {t("tr.inspect.back_translation")}:
                            </span>
                            <p className="break-words font-medium leading-relaxed text-primary">
                              {inspectWord.translation}
                            </p>
                          </div>
                        </div>
                      )}
                    </div>
                  ) : (
                    <span className="text-[16px] sm:text-[17px] font-normal text-muted-foreground/60 leading-relaxed">
                      {isReply
                        ? t("translate.reply_placeholder_dst")
                        : t("tr.placeholder_dst")}
                    </span>
                  )}
                  {!streaming && output && !loading && !error && (
                    <div className="mt-3 flex items-center gap-2 border-t border-border/40 pt-2.5 text-[12px] text-muted-foreground">
                      <span className="inline-flex items-center gap-1 rounded-full border border-success/40 bg-success/10 px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wider text-success">
                        <Check className="h-3 w-3" /> {t("tr.done")}
                      </span>
                      <span>💡 {t("translate.inspect_tip")}</span>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Footer bar */}
        <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center">
          <button
            onClick={doTranslate}
            disabled={loading || !input.trim() || overQuota}
            className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-primary px-5 py-3 text-[14.5px] font-bold text-primary-foreground shadow-soft transition-all hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto sm:px-5 sm:py-2.5"
          >
            {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
            {loading
              ? isReply
                ? t("translate.generating")
                : t("tr.translating")
              : isReply
                ? t("translate.generate_reply_title")
                : t("tr.translate")}
          </button>

          <div className="text-center text-[13px] text-muted-foreground sm:text-left">
            {t("tr.chars_used")}: <span className="font-mono font-semibold text-foreground">{charCount}</span>
            {entitlements && (
              <>
                {" · "}
                {t("workbench.quota")}:{" "}
                <span className={overQuota ? "font-mono font-semibold text-destructive" : "font-mono font-semibold text-foreground"}>
                  {formatChars(entitlements.charsRemaining)}
                </span>
              </>
            )}
          </div>

          {/* Glossary drawer trigger */}
          <div className="sm:ml-auto">
            <details className="group">
              <summary className="cursor-pointer list-none rounded-md border border-border bg-surface px-3 py-1.5 text-[13px] font-medium hover:border-border-strong">
                {t("tr.glossary")}
              </summary>
              <textarea
                value={glossary}
                onChange={(e) => setGlossary(e.target.value)}
                placeholder="acme=Acme Inc.&#10;GDPR=General Data Protection Regulation"
                className="mt-2 h-24 w-full rounded-lg border border-border bg-surface p-3 font-mono text-[13px] outline-none focus:border-primary"
              />
            </details>
          </div>
        </div>
      </div>
    </AppShell>
  );
}

function formatChars(n: number) {
  if (n >= 1_000_000) return (n / 1_000_000).toFixed(1) + "M";
  if (n >= 1_000) return (n / 1_000).toFixed(1) + "K";
  return String(n);
}
