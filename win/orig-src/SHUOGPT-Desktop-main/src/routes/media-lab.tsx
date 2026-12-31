import { createFileRoute, Link } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import {
  BookOpen,
  CheckCircle2,
  Clapperboard,
  ExternalLink,
  Image as ImageIcon,
  KeyRound,
  Loader2,
  Trash2,
  Upload,
  Wand2,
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
import { gateFaceImage, gateFaceVideo } from "@/lib/lab-access";
import {
  DEFAULT_IMAGE_FACE_MODEL,
  DEFAULT_VIDEO_FACE_MODEL,
  REPLICATE_CONSOLE,
  REPLICATE_DOCS,
  buildFaceSwapImageInput,
  buildFaceSwapVideoInput,
  clearMediaConfig,
  loadMediaConfig,
  runMediaPrediction,
  saveMediaConfig,
} from "@/lib/media-ai";

export const Route = createFileRoute("/media-lab")({
  component: MediaLabPage,
  head: () => ({
    meta: [
      { title: "Media Lab · Face Swap / Image / Video · SHUOGPT" },
      { name: "robots", content: "noindex,nofollow" },
      {
        name: "description",
        content: "Enter a Replicate API token for image face swap, video face swap, and media AI.",
      },
      { property: "og:url", content: workbenchUrl("/media-lab") },
    ],
  }),
});

function MediaLabPage() {
  const { t } = useI18n();
  const toast = useToast();
  const { user, entitlements } = useAppStore();
  const stored = useMemo(() => loadMediaConfig(), []);
  const [token, setToken] = useState(stored?.apiToken || "");
  const [imageModel, setImageModel] = useState(stored?.imageModel || DEFAULT_IMAGE_FACE_MODEL);
  const [videoModel, setVideoModel] = useState(stored?.videoModel || DEFAULT_VIDEO_FACE_MODEL);
  const [mode, setMode] = useState<"image" | "video">("image");
  const [baseFile, setBaseFile] = useState<File | null>(null);
  const [faceFile, setFaceFile] = useState<File | null>(null);
  const [videoFile, setVideoFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [resultUrls, setResultUrls] = useState<string[]>([]);
  const [status, setStatus] = useState("");
  const [showGuide, setShowGuide] = useState(true);
  const [privacyOk, setPrivacyOk] = useState(() => hasAcceptedLabPrivacy());
  const [bioOk, setBioOk] = useState(() => hasAcceptedLabBio("face"));

  const gate = useMemo(
    () => (mode === "video" ? gateFaceVideo(user, entitlements, token) : gateFaceImage(user, entitlements, token)),
    [mode, user, entitlements, token],
  );
  const canRun = privacyOk && bioOk && gate.ok;

  const save = () => {
    if (!token.trim()) {
      toast.error(t("medialab.toast_need_token"));
      return;
    }
    saveMediaConfig({
      provider: "replicate",
      apiToken: token.trim(),
      imageModel,
      videoModel,
    });
    toast.success(t("medialab.toast_saved"), t("medialab.toast_saved_sub"));
  };

  const run = async () => {
    if (!canRun) {
      toast.error(!bioOk ? t("medialab.toast_need_bio") : gate.message);
      return;
    }
    if (!token.trim()) {
      toast.error(t("medialab.toast_save_token"));
      return;
    }
    if (!faceFile) {
      toast.error(t("medialab.toast_need_face"));
      return;
    }
    setBusy(true);
    setResultUrls([]);
    setStatus(t("medialab.st_submit"));
    try {
      saveMediaConfig({
        provider: "replicate",
        apiToken: token.trim(),
        imageModel,
        videoModel,
      });
      if (mode === "image") {
        if (!baseFile) throw new Error(t("medialab.toast_need_base"));
        const input = await buildFaceSwapImageInput({ baseImage: baseFile, faceImage: faceFile });
        setStatus(t("medialab.st_img"));
        const r = await runMediaPrediction({
          apiToken: token.trim(),
          model: imageModel.trim(),
          input,
          kind: "face-image",
        });
        setStatus(r.status || "done");
        if (r.error) throw new Error(String(r.error));
        if (!r.urls?.length) throw new Error(t("medialab.err_no_img"));
        setResultUrls(r.urls);
        toast.success(t("medialab.toast_ok_img"));
      } else {
        if (!videoFile) throw new Error(t("medialab.toast_need_video"));
        const input = await buildFaceSwapVideoInput({ video: videoFile, faceImage: faceFile });
        setStatus(t("medialab.st_vid"));
        const r = await runMediaPrediction({
          apiToken: token.trim(),
          model: videoModel.trim(),
          input,
          kind: "face-video",
        });
        setStatus(r.status || "done");
        if (r.error) throw new Error(String(r.error));
        if (!r.urls?.length) throw new Error(t("medialab.err_no_vid"));
        setResultUrls(r.urls);
        toast.success(t("medialab.toast_ok_vid"));
      }
    } catch (e) {
      toast.error(t("medialab.toast_fail"), (e as Error).message);
      setStatus("failed");
    } finally {
      setBusy(false);
    }
  };

  return (
    <AppShell title={t("medialab.title")} subtitle={t("medialab.subtitle")} requireAuth>
      <PageFrame width="lab">
        <LabPrivacyGate
          accepted={privacyOk}
          onAccept={() => {
            acceptLabPrivacy();
            setPrivacyOk(true);
          }}
        />
        <LabBioConsent
          kind="face"
          accepted={bioOk}
          onAccept={() => {
            setLabBioConsent("face", true);
            setBioOk(true);
          }}
          onWithdraw={() => {
            setLabBioConsent("face", false);
            setBioOk(false);
          }}
        />
        <LabAccessBanner gate={gate} />
        <p className="text-[12.5px] leading-relaxed text-muted-foreground">
          {t("medialab.intro")}
        </p>
        <section className={cn("panel overflow-hidden", (!privacyOk || !bioOk) && "pointer-events-none opacity-50")}>
          <button
            type="button"
            onClick={() => setShowGuide((v) => !v)}
            className="flex w-full items-center justify-between gap-2 px-4 py-3 text-left"
          >
            <span className="inline-flex items-center gap-2 text-[14px] font-bold">
              <BookOpen className="h-4 w-4 text-primary" />
              {t("medialab.guide_title")}
            </span>
            <span className="text-[12px] text-muted-foreground">{showGuide ? t("medialab.collapse") : t("medialab.expand")}</span>
          </button>
          {showGuide && (
            <ol className="space-y-3 border-t border-border px-4 py-4 text-[13.5px] leading-relaxed">
              <li className="flex gap-3">
                <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-primary/15 text-[12px] font-bold text-primary">
                  1
                </span>
                <div>
                  <div className="font-semibold">{t("medialab.g1_t")}</div>
                  <p className="mt-0.5 text-muted-foreground">{t("medialab.g1_b")}</p>
                  <a href="https://replicate.com" target="_blank" rel="noreferrer" className="mt-1 inline-flex items-center gap-1 text-primary hover:underline">
                    {t("medialab.g1_a")} <ExternalLink className="h-3 w-3" />
                  </a>
                </div>
              </li>
              <li className="flex gap-3">
                <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-primary/15 text-[12px] font-bold text-primary">
                  2
                </span>
                <div>
                  <div className="font-semibold">{t("medialab.g2_t")}</div>
                  <p className="mt-0.5 text-muted-foreground">{t("medialab.g2_b")}</p>
                  <a href={REPLICATE_CONSOLE} target="_blank" rel="noreferrer" className="mt-1 inline-flex items-center gap-1 text-primary hover:underline">
                    {t("medialab.g2_a")} <ExternalLink className="h-3 w-3" />
                  </a>
                </div>
              </li>
              <li className="flex gap-3">
                <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-primary/15 text-[12px] font-bold text-primary">
                  3
                </span>
                <div>
                  <div className="font-semibold">{t("medialab.g3_t")}</div>
                  <p className="mt-0.5 text-muted-foreground">{t("medialab.g3_b")}</p>
                </div>
              </li>
              <li className="flex gap-3">
                <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-primary/15 text-[12px] font-bold text-primary">
                  4
                </span>
                <div>
                  <div className="font-semibold">{t("medialab.g4_t")}</div>
                  <p className="mt-0.5 text-muted-foreground">{t("medialab.g4_b")}</p>
                </div>
              </li>
              <li className="flex gap-3">
                <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-primary/15 text-[12px] font-bold text-primary">
                  5
                </span>
                <div>
                  <div className="font-semibold">{t("medialab.g5_t")}</div>
                  <p className="mt-0.5 text-muted-foreground">
                    {t("medialab.g5_b")}{" "}
                    <Link to="/voice-lab" className="text-primary hover:underline">{t("medialab.foot_voice_l")}</Link>
                  </p>
                  <a href={REPLICATE_DOCS} target="_blank" rel="noreferrer" className="mt-1 inline-flex items-center gap-1 text-[12px] text-muted-foreground hover:text-primary">
                    {t("medialab.docs")} <ExternalLink className="h-3 w-3" />
                  </a>
                </div>
              </li>
              <li className="rounded-lg border border-warning/30 bg-warning/5 px-3 py-2 text-[12.5px] text-muted-foreground">
                <b className="text-foreground">{t("medialab.compliance")}</b>
                {t("medialab.compliance_b")}
              </li>
            </ol>
          )}
        </section>

        <section className="panel space-y-3 p-4">
          <div className="flex items-center gap-2 text-[13px] font-bold">
            <KeyRound className="h-4 w-4 text-primary" />
            Replicate API Token
          </div>
          <input
            type="password"
            autoComplete="off"
            value={token}
            onChange={(e) => setToken(e.target.value)}
            placeholder={t("medialab.ph_token")}
            className="w-full rounded-md border border-border bg-surface px-3 py-2 font-mono text-[13px] outline-none focus:border-primary"
          />
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={save} className="inline-flex items-center gap-1.5 rounded-md bg-primary px-3 py-1.5 text-[12.5px] font-bold text-primary-foreground">
              <CheckCircle2 className="h-3.5 w-3.5" /> {t("medialab.save")}
            </button>
            <button
              type="button"
              onClick={() => {
                clearMediaConfig();
                setToken("");
                toast.success(t("medialab.toast_cleared"));
              }}
              className="inline-flex items-center gap-1.5 rounded-md border border-border px-3 py-1.5 text-[12.5px]"
            >
              <Trash2 className="h-3.5 w-3.5" /> {t("medialab.clear")}
            </button>
          </div>
          <label className="block text-[12px]">
            <span className="mb-1 block text-muted-foreground">{t("medialab.image_model")}</span>
            <input
              value={imageModel}
              onChange={(e) => setImageModel(e.target.value)}
              className="w-full rounded-md border border-border bg-surface px-2 py-1.5 font-mono text-[11.5px]"
            />
          </label>
          <label className="block text-[12px]">
            <span className="mb-1 block text-muted-foreground">{t("medialab.video_model")}</span>
            <input
              value={videoModel}
              onChange={(e) => setVideoModel(e.target.value)}
              className="w-full rounded-md border border-border bg-surface px-2 py-1.5 font-mono text-[11.5px]"
            />
          </label>
        </section>

        <section className="panel space-y-3 p-4">
          <div className="inline-flex rounded-md border border-border bg-surface-2 p-0.5 text-[12.5px] font-semibold">
            <button
              type="button"
              onClick={() => setMode("image")}
              className={cn("inline-flex items-center gap-1 rounded-md px-3 py-1.5", mode === "image" && "bg-surface shadow-soft")}
            >
              <ImageIcon className="h-3.5 w-3.5" /> {t("medialab.tab_image")}
            </button>
            <button
              type="button"
              onClick={() => setMode("video")}
              className={cn("inline-flex items-center gap-1 rounded-md px-3 py-1.5", mode === "video" && "bg-surface shadow-soft")}
            >
              <Clapperboard className="h-3.5 w-3.5" /> {t("medialab.tab_video")}
            </button>
          </div>

          {mode === "image" ? (
            <div className="grid gap-3 sm:grid-cols-2">
              <FilePick label={t("medialab.base")} pick={t("medialab.pick")} accept="image/*" file={baseFile} onFile={setBaseFile} />
              <FilePick label={t("medialab.face")} pick={t("medialab.pick")} accept="image/*" file={faceFile} onFile={setFaceFile} />
            </div>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2">
              <FilePick label={t("medialab.video")} pick={t("medialab.pick")} accept="video/*" file={videoFile} onFile={setVideoFile} />
              <FilePick label={t("medialab.face")} pick={t("medialab.pick")} accept="image/*" file={faceFile} onFile={setFaceFile} />
            </div>
          )}

          <button
            type="button"
            disabled={busy}
            onClick={run}
            className="inline-flex items-center gap-1.5 rounded-md bg-primary px-3 py-2 text-[12.5px] font-bold text-primary-foreground disabled:opacity-60"
          >
            {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Wand2 className="h-3.5 w-3.5" />}
            {t("medialab.run")}
          </button>
          {status && <p className="text-[12px] text-muted-foreground">{t("medialab.status")}{status}</p>}

          {resultUrls.length > 0 && (
            <div className="space-y-3">
              <AiGeneratedLabel kind={mode === "video" ? "video" : "image"} />
              {resultUrls.map((u) =>
                /\.(mp4|webm|mov)(\?|$)/i.test(u) || mode === "video" ? (
                  <div key={u} className="relative">
                    <AiGeneratedBadge />
                    <video src={u} controls className="max-h-[360px] w-full rounded-lg border border-border" />
                  </div>
                ) : (
                  <a key={u} href={u} target="_blank" rel="noreferrer" className="relative block">
                    <AiGeneratedBadge />
                    <img src={u} alt={t("medialab.alt")} className="max-h-[420px] w-full rounded-lg border border-border object-contain" />
                  </a>
                ),
              )}
            </div>
          )}
        </section>

        <p className="text-center text-[11.5px] text-muted-foreground">
          {t("medialab.foot_voice")} <Link to="/voice-lab" className="text-primary hover:underline">{t("medialab.foot_voice_l")}</Link>
          · {t("medialab.foot_ai")} <Link to="/ai-lab" className="text-primary hover:underline">{t("medialab.foot_ai_l")}</Link>
        </p>
      </PageFrame>
    </AppShell>
  );
}

function FilePick({
  label,
  pick,
  accept,
  file,
  onFile,
}: {
  label: string;
  pick: string;
  accept: string;
  file: File | null;
  onFile: (f: File | null) => void;
}) {
  return (
    <label className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-lg border border-dashed border-border bg-surface-2/40 px-3 py-6 text-center text-[12px] text-muted-foreground hover:border-primary/40">
      <Upload className="h-5 w-5" />
      <span className="font-medium text-foreground">{label}</span>
      <span className="text-[11px]">{file ? file.name : pick}</span>
      <input
        type="file"
        accept={accept}
        className="hidden"
        onChange={(e) => onFile(e.target.files?.[0] || null)}
      />
    </label>
  );
}
