import { createFileRoute, Link } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AudioLines,
  BookOpen,
  CheckCircle2,
  Download,
  ExternalLink,
  KeyRound,
  Loader2,
  Mic,
  Play,
  RefreshCw,
  Trash2,
  Upload,
  Volume2,
} from "lucide-react";
import { AppShell } from "@/components/app-shell";
import { PageFrame } from "@/components/workbench-layout";
import { LabAccessBanner, LabBioConsent, LabPrivacyGate, acceptLabPrivacy, hasAcceptedLabBio, hasAcceptedLabPrivacy, setLabBioConsent } from "@/components/lab-gate-banner";
import { AiGeneratedBadge, AiGeneratedLabel } from "@/components/ai-generated-label";
import { useToast } from "@/components/toast";
import { useI18n } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { workbenchUrl } from "@/lib/site-config";
import { useAppStore } from "@/lib/app-store";
import { gateVoice } from "@/lib/lab-access";
import {
  ELEVEN_CONSOLE,
  ELEVEN_DOCS,
  ELEVEN_MODELS,
  blobDownload,
  clearElevenConfig,
  elevenCloneVoice,
  elevenTextToSpeech,
  fetchElevenPlatformStatus,
  loadElevenConfig,
  listElevenVoices,
  saveElevenConfig,
  type ElevenVoice,
} from "@/lib/voice-cloning";

export const Route = createFileRoute("/voice-lab")({
  component: VoiceLabPage,
  head: () => ({
    meta: [
      { title: "Voice Lab · ElevenLabs Cloning · SHUOGPT" },
      { name: "robots", content: "noindex,nofollow" },
      {
        name: "description",
        content: "Platform key or your own ElevenLabs key: clone a voice from a few lines, turn text into realistic speech.",
      },
      { property: "og:url", content: workbenchUrl("/voice-lab") },
    ],
  }),
});

function VoiceLabPage() {
  const { t } = useI18n();
  const toast = useToast();
  const { user, entitlements } = useAppStore();
  const stored = useMemo(() => loadElevenConfig(), []);
  const [apiKey, setApiKey] = useState(stored?.apiKey || "");
  const [modelId, setModelId] = useState(stored?.modelId || "eleven_multilingual_v2");
  const [voiceId, setVoiceId] = useState(stored?.voiceId || "");
  const [voices, setVoices] = useState<ElevenVoice[]>([]);
  const [loadingVoices, setLoadingVoices] = useState(false);
  const [text, setText] = useState(() => t("voicelab.default_text"));
  const [busy, setBusy] = useState(false);
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [cloneName, setCloneName] = useState("");
  const [cloneFiles, setCloneFiles] = useState<File[]>([]);
  const [showGuide, setShowGuide] = useState(true);
  const [privacyOk, setPrivacyOk] = useState(() => hasAcceptedLabPrivacy());
  const [bioOk, setBioOk] = useState(() => hasAcceptedLabBio("voice"));
  const [platformReady, setPlatformReady] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void fetchElevenPlatformStatus().then((ok) => {
      if (!cancelled) setPlatformReady(ok);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const effectiveKey = apiKey.trim() || (platformReady ? "__platform__" : "");
  const gate = useMemo(
    () => gateVoice(user, entitlements, effectiveKey),
    [user, entitlements, effectiveKey],
  );
  const canRun = privacyOk && bioOk && gate.ok;

  const persist = useCallback(() => {
    if (!apiKey.trim()) {
      if (platformReady) {
        saveElevenConfig({ apiKey: "", modelId, voiceId: voiceId || undefined });
        toast.success(t("voicelab.toast_saved_platform_title"), t("voicelab.toast_saved_platform_desc"));
        return;
      }
      toast.error(t("voicelab.toast_need_key"));
      return;
    }
    saveElevenConfig({ apiKey: apiKey.trim(), modelId, voiceId: voiceId || undefined });
    toast.success(t("voicelab.toast_saved_local_title"), t("voicelab.toast_saved_local_desc"));
  }, [apiKey, modelId, voiceId, toast, platformReady, t]);

  const refreshVoices = useCallback(async () => {
    if (!gateVoice(user, entitlements, effectiveKey).ok) {
      toast.error(t("voicelab.toast_gate_fail"));
      return;
    }
    if (!apiKey.trim() && !platformReady) {
      toast.error(t("voicelab.toast_need_key_or_env"));
      return;
    }
    setLoadingVoices(true);
    try {
      const list = await listElevenVoices(apiKey.trim() || undefined);
      setVoices(list);
      if (!voiceId && list[0]) setVoiceId(list[0].voice_id);
      toast.success(t("voicelab.toast_loaded_voices").replace("{n}", String(list.length)));
    } catch (e) {
      toast.error(t("voicelab.toast_fetch_voices_fail"), (e as Error).message);
    } finally {
      setLoadingVoices(false);
    }
  }, [apiKey, voiceId, toast, user, entitlements, effectiveKey, platformReady, t]);

  useEffect(() => {
    return () => {
      if (audioUrl) URL.revokeObjectURL(audioUrl);
    };
  }, [audioUrl]);

  const onSynth = async () => {
    if (!canRun) {
      toast.error(!bioOk ? t("voicelab.toast_need_bio_consent") : gate.message);
      return;
    }
    if ((!apiKey.trim() && !platformReady) || !voiceId || !text.trim()) {
      toast.error(platformReady ? t("voicelab.need_voice_text") : t("voicelab.need_key_voice_text"));
      return;
    }
    setBusy(true);
    try {
      saveElevenConfig({ apiKey: apiKey.trim(), modelId, voiceId });
      const blob = await elevenTextToSpeech({
        apiKey: apiKey.trim() || undefined,
        voiceId,
        text: text.trim(),
        modelId,
      });
      if (audioUrl) URL.revokeObjectURL(audioUrl);
      const url = URL.createObjectURL(blob);
      setAudioUrl(url);
      toast.success(t("voicelab.toast_synth_done_title"), t("voicelab.toast_synth_done_desc"));
    } catch (e) {
      toast.error(t("voicelab.toast_synth_fail"), (e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const onClone = async () => {
    if (!canRun) {
      toast.error(!bioOk ? t("voicelab.toast_need_bio_consent") : gate.message);
      return;
    }
    if ((!apiKey.trim() && !platformReady) || !cloneName.trim() || !cloneFiles.length) {
      toast.error(
        platformReady ? t("voicelab.need_name_audio") : t("voicelab.need_key_name_audio"),
      );
      return;
    }
    setBusy(true);
    try {
      const r = await elevenCloneVoice({
        apiKey: apiKey.trim() || undefined,
        name: cloneName.trim(),
        files: cloneFiles,
        description: "Created in SHUO GPT Voice Lab",
      });
      toast.success(t("voicelab.toast_clone_success"), r.name || r.voice_id);
      setVoiceId(r.voice_id);
      await refreshVoices();
    } catch (e) {
      toast.error(t("voicelab.toast_clone_fail"), (e as Error).message + t("voicelab.clone_fail_suffix"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <AppShell
      title={t("voicelab.title")}
      subtitle={t("voicelab.subtitle")}
      requireAuth
    >
      <PageFrame width="lab">
        <LabPrivacyGate
          accepted={privacyOk}
          onAccept={() => {
            acceptLabPrivacy();
            setPrivacyOk(true);
          }}
        />
        <LabBioConsent
          kind="voice"
          accepted={bioOk}
          onAccept={() => {
            setLabBioConsent("voice", true);
            setBioOk(true);
          }}
          onWithdraw={() => {
            setLabBioConsent("voice", false);
            setBioOk(false);
          }}
        />
        <LabAccessBanner gate={gate} />
        <p className="text-[12.5px] leading-relaxed text-muted-foreground">
          <b className="text-foreground">{t("voicelab.req_tier")}</b>{t("voicelab.req_addon")}
          <b className="text-foreground">ElevenLabs</b>
          {t("voicelab.req_suffix")}
          {platformReady ? (
            <span className="text-foreground">{t("voicelab.platform_ready_note")}</span>
          ) : null}
          {t("voicelab.privacy_note")}
        </p>
        {/* Guided setup */}
        <section className={cn("panel overflow-hidden", (!privacyOk || !bioOk) && "pointer-events-none opacity-50")}>
          <button
            type="button"
            onClick={() => setShowGuide((v) => !v)}
            className="flex w-full items-center justify-between gap-2 px-4 py-3 text-left"
          >
            <span className="inline-flex items-center gap-2 text-[14px] font-bold">
              <BookOpen className="h-4 w-4 text-primary" />
              {t("voicelab.guide_title")}
            </span>
            <span className="text-[12px] text-muted-foreground">{showGuide ? t("voicelab.collapse") : t("voicelab.expand")}</span>
          </button>
          {showGuide && (
            <ol className="space-y-3 border-t border-border px-4 py-4 text-[13.5px] leading-relaxed text-foreground">
              <li className="flex gap-3">
                <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-primary/15 text-[12px] font-bold text-primary">
                  1
                </span>
                <div>
                  <div className="font-semibold">{t("voicelab.g1_t")}</div>
                  <p className="mt-0.5 text-muted-foreground">
                    {t("voicelab.g1_pre")}<code className="text-[12px]">.env</code>
                    {t("voicelab.g1_mid")}
                    <code className="text-[12px]">ELEVENLABS_API_KEY=</code>
                    {t("voicelab.g1_post")}
                  </p>
                </div>
              </li>
              <li className="flex gap-3">
                <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-primary/15 text-[12px] font-bold text-primary">
                  2
                </span>
                <div>
                  <div className="font-semibold">{t("voicelab.g2_t")}</div>
                  <p className="mt-0.5 text-muted-foreground">
                    {t("voicelab.g2_b")}
                  </p>
                  <a
                    href={ELEVEN_CONSOLE}
                    target="_blank"
                    rel="noreferrer"
                    className="mt-1 inline-flex items-center gap-1 text-primary hover:underline"
                  >
                    {t("voicelab.g2_link")} <ExternalLink className="h-3 w-3" />
                  </a>
                </div>
              </li>
              <li className="flex gap-3">
                <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-primary/15 text-[12px] font-bold text-primary">
                  3
                </span>
                <div>
                  <div className="font-semibold">{t("voicelab.g3_t")}</div>
                  <p className="mt-0.5 text-muted-foreground">
                    {t("voicelab.g3_b")}
                  </p>
                </div>
              </li>
              <li className="flex gap-3">
                <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-primary/15 text-[12px] font-bold text-primary">
                  4
                </span>
                <div>
                  <div className="font-semibold">{t("voicelab.g4_t")}</div>
                  <p className="mt-0.5 text-muted-foreground">
                    {t("voicelab.g4_pre")}<b>{t("voicelab.g4_bold")}</b>{t("voicelab.g4_post")}
                  </p>
                </div>
              </li>
              <li className="flex gap-3">
                <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-primary/15 text-[12px] font-bold text-primary">
                  5
                </span>
                <div>
                  <div className="font-semibold">{t("voicelab.g5_t")}</div>
                  <p className="mt-0.5 text-muted-foreground">
                    {t("voicelab.g5_b")}
                  </p>
                  <a
                    href={ELEVEN_DOCS}
                    target="_blank"
                    rel="noreferrer"
                    className="mt-1 inline-flex items-center gap-1 text-[12px] text-muted-foreground hover:text-primary"
                  >
                    {t("voicelab.g5_link")} <ExternalLink className="h-3 w-3" />
                  </a>
                </div>
              </li>
              <li className="rounded-lg border border-warning/30 bg-warning/5 px-3 py-2 text-[12.5px] text-muted-foreground">
                <b className="text-foreground">{t("voicelab.compliance")}</b>
                {t("voicelab.compliance_b")}
              </li>
            </ol>
          )}
        </section>

        {/* Key */}
        <section className="panel space-y-3 p-4">
          <div className="flex items-center gap-2 text-[13px] font-bold">
            <KeyRound className="h-4 w-4 text-primary" />
            ElevenLabs API Key
            {platformReady ? (
              <span className="rounded-full bg-primary/15 px-2 py-0.5 text-[11px] font-semibold text-primary">
                {t("voicelab.platform_ready_badge")}
              </span>
            ) : null}
          </div>
          <input
            type="password"
            autoComplete="off"
            value={apiKey}
            onChange={(e) => setApiKey(e.target.value)}
            placeholder={
              platformReady ? t("voicelab.key_ph_with_platform") : t("voicelab.key_ph_default")
            }
            className="w-full rounded-md border border-border bg-surface px-3 py-2 font-mono text-[13px] outline-none focus:border-primary"
          />
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={persist}
              className="inline-flex items-center gap-1.5 rounded-md bg-primary px-3 py-1.5 text-[12.5px] font-bold text-primary-foreground"
            >
              <CheckCircle2 className="h-3.5 w-3.5" /> {t("voicelab.save_key")}
            </button>
            <button
              type="button"
              onClick={() => {
                clearElevenConfig();
                setApiKey("");
                toast.success(t("voicelab.toast_cleared_key"));
              }}
              className="inline-flex items-center gap-1.5 rounded-md border border-border px-3 py-1.5 text-[12.5px]"
            >
              <Trash2 className="h-3.5 w-3.5" /> {t("voicelab.clear_key")}
            </button>
            <button
              type="button"
              disabled={loadingVoices}
              onClick={refreshVoices}
              className="inline-flex items-center gap-1.5 rounded-md border border-border px-3 py-1.5 text-[12.5px]"
            >
              {loadingVoices ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
              {t("voicelab.refresh_voices")}
            </button>
          </div>
        </section>

        {/* Clone */}
        <section className="panel space-y-3 p-4">
          <div className="flex items-center gap-2 text-[13px] font-bold">
            <Mic className="h-4 w-4 text-primary" />
            {t("voicelab.clone_title")}
          </div>
          <input
            value={cloneName}
            onChange={(e) => setCloneName(e.target.value)}
            placeholder={t("voicelab.clone_name_ph")}
            className="w-full rounded-md border border-border bg-surface px-3 py-2 text-[13px] outline-none focus:border-primary"
          />
          <label className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-lg border border-dashed border-border bg-surface-2/50 px-4 py-6 text-[12.5px] text-muted-foreground hover:border-primary/40">
            <Upload className="h-5 w-5" />
            <span>{t("voicelab.upload_hint")}</span>
            <input
              type="file"
              accept="audio/*,.mp3,.wav,.m4a"
              multiple
              className="hidden"
              onChange={(e) => setCloneFiles(Array.from(e.target.files || []))}
            />
          </label>
          {cloneFiles.length > 0 && (
            <div className="text-[12px] text-muted-foreground">
              {t("voicelab.files_selected")
                .replace("{n}", String(cloneFiles.length))
                .replace("{names}", cloneFiles.map((f) => f.name).join("、"))}
            </div>
          )}
          <button
            type="button"
            disabled={busy}
            onClick={onClone}
            className="inline-flex items-center gap-1.5 rounded-md bg-secondary px-3 py-2 text-[12.5px] font-bold text-secondary-foreground disabled:opacity-60"
          >
            {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <AudioLines className="h-3.5 w-3.5" />}
            {t("voicelab.start_clone")}
          </button>
        </section>

        {/* TTS */}
        <section className="panel space-y-3 p-4">
          <div className="flex items-center gap-2 text-[13px] font-bold">
            <Volume2 className="h-4 w-4 text-primary" />
            {t("voicelab.tts_title")}
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block text-[12px]">
              <span className="mb-1 block text-muted-foreground">{t("voicelab.model_label")}</span>
              <select
                value={modelId}
                onChange={(e) => setModelId(e.target.value)}
                className="w-full rounded-md border border-border bg-surface px-2 py-2 text-[13px]"
              >
                {ELEVEN_MODELS.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="block text-[12px]">
              <span className="mb-1 block text-muted-foreground">{t("voicelab.voice_label")}</span>
              <select
                value={voiceId}
                onChange={(e) => setVoiceId(e.target.value)}
                className="w-full rounded-md border border-border bg-surface px-2 py-2 text-[13px]"
              >
                <option value="">{t("voicelab.refresh_first")}</option>
                {voices.map((v) => (
                  <option key={v.voice_id} value={v.voice_id}>
                    {v.name}
                    {v.category ? ` (${v.category})` : ""}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            rows={5}
            className="w-full rounded-md border border-border bg-surface px-3 py-2 text-[13.5px] outline-none focus:border-primary"
            placeholder={t("voicelab.text_ph")}
          />
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={onSynth}
              className="inline-flex items-center gap-1.5 rounded-md bg-primary px-3 py-2 text-[12.5px] font-bold text-primary-foreground disabled:opacity-60"
            >
              {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Play className="h-3.5 w-3.5" />}
              {t("voicelab.generate")}
            </button>
            {audioUrl && (
              <button
                type="button"
                onClick={async () => {
                  const blob = await fetch(audioUrl).then((r) => r.blob());
                  blobDownload(blob, `AI-generated-shuogpt-voice-${Date.now()}.mp3`);
                }}
                className="inline-flex items-center gap-1.5 rounded-md border border-border px-3 py-2 text-[12.5px]"
              >
                <Download className="h-3.5 w-3.5" /> {t("voicelab.download_mp3")}
              </button>
            )}
            <Link to="/translate" className="inline-flex items-center rounded-md border border-border px-3 py-2 text-[12.5px]">
              {t("voicelab.goto_translate")}
            </Link>
          </div>
          {audioUrl && (
            <div className="space-y-2">
              <AiGeneratedLabel kind="audio" />
              <div className="relative">
                <AiGeneratedBadge />
                <audio controls src={audioUrl} className="w-full">
                  <track kind="captions" />
                </audio>
              </div>
            </div>
          )}
        </section>

        <p className="text-center text-[11.5px] text-muted-foreground">
          {t("voicelab.footer_pre")} <Link to="/ai-lab" className="text-primary hover:underline">{t("nav.ailab")}</Link> {t("voicelab.footer_post")}
        </p>
      </PageFrame>
    </AppShell>
  );
}
