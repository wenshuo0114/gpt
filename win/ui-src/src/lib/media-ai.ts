/**
 * Image / video face-swap & media AI (BYOK via Replicate-compatible API).
 * Keys stored only in localStorage — never commit secrets.
 */

import { workbenchSessionHeaders } from "@/lib/workbench-session-header";

const STORAGE_KEY = "mgpt.media.ai.v1";

export type MediaProvider = "replicate";

export type MediaStored = {
  provider: MediaProvider;
  apiToken: string;
  /** e.g. codeplugtech/face-swap or version hash */
  imageModel: string;
  videoModel: string;
};

export const DEFAULT_IMAGE_FACE_MODEL =
  "yan-ops/face_swap:d5900f9ebed33e7ae08a07f17e0d98b4ebc68ab9528a70462afc3899cfe23bab";
export const DEFAULT_VIDEO_FACE_MODEL =
  "lucataco/faceswap-video:0e5a657f716d65619eeb91d5d1f9303fd52843d1601a7f0c3e17f1e9e0a9f9f3";

/** Fallback popular image model if versioned id fails — user can override. */
export const MEDIA_MODEL_PRESETS = [
  {
    id: "image-faceswap",
    kind: "image" as const,
    label: "图片换脸（Replicate face_swap）",
    model: DEFAULT_IMAGE_FACE_MODEL,
  },
  {
    id: "video-faceswap",
    kind: "video" as const,
    label: "视频换脸（需模型支持，可改 ID）",
    model: DEFAULT_VIDEO_FACE_MODEL,
  },
];

export const REPLICATE_CONSOLE = "https://replicate.com/account/api-tokens";
export const REPLICATE_DOCS = "https://replicate.com/docs/get-started/nodejs";

export function loadMediaConfig(): MediaStored | null {
  if (typeof localStorage === "undefined") return null;
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const o = JSON.parse(raw) as MediaStored;
    if (!o?.apiToken) return null;
    return {
      provider: "replicate",
      apiToken: String(o.apiToken),
      imageModel: o.imageModel || DEFAULT_IMAGE_FACE_MODEL,
      videoModel: o.videoModel || DEFAULT_VIDEO_FACE_MODEL,
    };
  } catch {
    return null;
  }
}

export function saveMediaConfig(cfg: MediaStored) {
  if (typeof localStorage === "undefined") return;
  localStorage.setItem(
    STORAGE_KEY,
    JSON.stringify({
      provider: "replicate",
      apiToken: cfg.apiToken.trim(),
      imageModel: cfg.imageModel.trim() || DEFAULT_IMAGE_FACE_MODEL,
      videoModel: cfg.videoModel.trim() || DEFAULT_VIDEO_FACE_MODEL,
    }),
  );
}

export function clearMediaConfig() {
  if (typeof localStorage === "undefined") return;
  localStorage.removeItem(STORAGE_KEY);
}

/** File → data URL for APIs that accept URI / data URI. */
export function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result || ""));
    r.onerror = () => reject(new Error("读取文件失败"));
    r.readAsDataURL(file);
  });
}

async function readError(res: Response): Promise<string> {
  const text = await res.text().catch(() => "");
  try {
    const j = JSON.parse(text) as { detail?: string; error?: string; title?: string };
    return j.detail || j.error || j.title || text.slice(0, 300) || `HTTP ${res.status}`;
  } catch {
    return text.slice(0, 300) || `HTTP ${res.status}`;
  }
}

export type MediaRunResult = {
  id?: string;
  status: string;
  output?: unknown;
  error?: string;
  urls?: string[];
};

/** Run Replicate prediction via same-origin proxy. */
export async function runMediaPrediction(opts: {
  apiToken: string;
  model: string;
  input: Record<string, unknown>;
  kind?: "face-image" | "face-video";
}): Promise<MediaRunResult> {
  const res = await fetch("/api/media/run", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      authorization: `Bearer ${opts.apiToken.trim()}`,
      "x-lab-kind": opts.kind === "face-video" ? "face-video" : "face-image",
      ...workbenchSessionHeaders(),
    },
    body: JSON.stringify({
      model: opts.model,
      input: opts.input,
    }),
  });
  if (!res.ok) throw new Error(await readError(res));
  const data = (await res.json()) as MediaRunResult & { output?: unknown };
  const urls = extractOutputUrls(data.output);
  return { ...data, urls };
}

function extractOutputUrls(output: unknown): string[] {
  if (!output) return [];
  if (typeof output === "string" && /^https?:\/\//i.test(output)) return [output];
  if (Array.isArray(output)) {
    return output.flatMap((x) => extractOutputUrls(x));
  }
  if (typeof output === "object" && output !== null) {
    const o = output as Record<string, unknown>;
    for (const k of ["url", "image", "video", "gif"]) {
      if (typeof o[k] === "string" && /^https?:\/\//i.test(o[k] as string)) return [o[k] as string];
    }
  }
  return [];
}

/** Build face-swap input; field names vary by model — we send common aliases. */
export async function buildFaceSwapImageInput(opts: {
  baseImage: File;
  faceImage: File;
}): Promise<Record<string, unknown>> {
  const [target, source] = await Promise.all([
    fileToDataUrl(opts.baseImage),
    fileToDataUrl(opts.faceImage),
  ]);
  return {
    // common aliases used by different face-swap models on Replicate
    input_image: target,
    swap_image: source,
    target_image: target,
    source_image: source,
    image: target,
    face_image: source,
  };
}

export async function buildFaceSwapVideoInput(opts: {
  video: File;
  faceImage: File;
}): Promise<Record<string, unknown>> {
  const [video, face] = await Promise.all([
    fileToDataUrl(opts.video),
    fileToDataUrl(opts.faceImage),
  ]);
  return {
    video,
    input_video: video,
    swap_image: face,
    source_image: face,
    face_image: face,
  };
}
