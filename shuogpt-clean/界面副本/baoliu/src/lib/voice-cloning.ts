/**
 * ElevenLabs voice TTS + instant clone.
 * Prefer same-origin /api/voice/* proxies.
 * Key: optional client BYOK; if omitted, server uses ELEVENLABS_API_KEY when configured.
 */

import { workbenchSessionHeaders } from "@/lib/workbench-session-header";

const STORAGE_KEY = "mgpt.voice.eleven.v1";

export type ElevenVoice = {
  voice_id: string;
  name: string;
  category?: string;
  preview_url?: string | null;
  labels?: Record<string, string>;
};

export type ElevenStored = {
  apiKey: string;
  modelId: string;
  voiceId?: string;
};

export const ELEVEN_MODELS = [
  { id: "eleven_multilingual_v2", label: "Multilingual v2 (best for multilingual cloning)" },
  { id: "eleven_turbo_v2_5", label: "Turbo v2.5 (faster)" },
  { id: "eleven_flash_v2_5", label: "Flash v2.5 (lowest latency)" },
  { id: "eleven_monolingual_v1", label: "English v1" },
] as const;

export const ELEVEN_CONSOLE = "https://elevenlabs.io/app/settings/api-keys";
export const ELEVEN_DOCS = "https://elevenlabs.io/docs/api-reference/text-to-speech";

export function loadElevenConfig(): ElevenStored | null {
  if (typeof localStorage === "undefined") return null;
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const o = JSON.parse(raw) as ElevenStored;
    return {
      apiKey: String(o.apiKey || ""),
      modelId: o.modelId || "eleven_multilingual_v2",
      voiceId: o.voiceId,
    };
  } catch {
    return null;
  }
}

export function saveElevenConfig(cfg: ElevenStored) {
  if (typeof localStorage === "undefined") return;
  localStorage.setItem(
    STORAGE_KEY,
    JSON.stringify({
      apiKey: cfg.apiKey.trim(),
      modelId: cfg.modelId || "eleven_multilingual_v2",
      voiceId: cfg.voiceId,
    }),
  );
}

export function clearElevenConfig() {
  if (typeof localStorage === "undefined") return;
  localStorage.removeItem(STORAGE_KEY);
}

async function readError(res: Response): Promise<string> {
  const text = await res.text().catch(() => "");
  try {
    const j = JSON.parse(text) as {
      detail?: { message?: string } | string;
      error?: string;
      message?: string;
    };
    if (typeof j.detail === "string") return j.detail;
    if (j.detail && typeof j.detail === "object" && j.detail.message) return j.detail.message;
    if (j.error) return j.error;
    if (j.message) return j.message;
  } catch {
    /* plain */
  }
  return text.slice(0, 280) || `HTTP ${res.status}`;
}

function xiHeaders(apiKey?: string): HeadersInit {
  const h: Record<string, string> = { ...workbenchSessionHeaders() };
  const k = String(apiKey || "").trim();
  if (k) h["xi-api-key"] = k;
  return h;
}

/** Whether server has platform ElevenLabs key (no secret returned). */
export async function fetchElevenPlatformStatus(): Promise<boolean> {
  try {
    const res = await fetch("/api/voice/status", {
      method: "GET",
      headers: { ...workbenchSessionHeaders() },
    });
    if (!res.ok) return false;
    const data = (await res.json()) as { platformConfigured?: boolean };
    return Boolean(data.platformConfigured);
  } catch {
    return false;
  }
}

/** List voices via same-origin proxy. */
export async function listElevenVoices(apiKey?: string): Promise<ElevenVoice[]> {
  const res = await fetch("/api/voice/voices", {
    method: "GET",
    headers: xiHeaders(apiKey),
  });
  if (!res.ok) throw new Error(await readError(res));
  const data = (await res.json()) as { voices?: ElevenVoice[] };
  return Array.isArray(data.voices) ? data.voices : [];
}

/** Text-to-speech → audio blob (mp3). */
export async function elevenTextToSpeech(opts: {
  apiKey?: string;
  voiceId: string;
  text: string;
  modelId?: string;
}): Promise<Blob> {
  const res = await fetch("/api/voice/tts", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      ...xiHeaders(opts.apiKey),
    },
    body: JSON.stringify({
      voiceId: opts.voiceId,
      text: opts.text,
      modelId: opts.modelId || "eleven_multilingual_v2",
    }),
  });
  if (!res.ok) throw new Error(await readError(res));
  return res.blob();
}

/**
 * Multipart Content-Disposition filenames must be ByteString (code points ≤255).
 * Chinese names like "你的录音.mp3" throw:
 * "Cannot convert argument to a ByteString because the character at index …"
 */
function safeFormFilename(name: string, fallback = "sample"): string {
  const raw = String(name || fallback);
  const m = raw.match(/(\.[A-Za-z0-9]{1,8})$/);
  const ext = m ? m[1] : ".bin";
  const base = raw.slice(0, raw.length - (m ? m[1].length : 0));
  const ascii = base.replace(/[^\x20-\x7E]+/g, "_").replace(/[^\w.-]+/g, "_").replace(/_+/g, "_");
  const cleaned = (ascii.replace(/^_+|_+$/g, "") || fallback).slice(0, 64);
  return cleaned + ext;
}

/** Instant voice clone from short samples (needs plan that allows IVC). */
export async function elevenCloneVoice(opts: {
  apiKey?: string;
  name: string;
  files: File[];
  description?: string;
}): Promise<{ voice_id: string; name: string }> {
  const fd = new FormData();
  fd.set("name", opts.name);
  if (opts.description) fd.set("description", opts.description);
  for (const f of opts.files) {
    fd.append("files", f, safeFormFilename(f.name, "audio"));
  }

  const res = await fetch("/api/voice/clone", {
    method: "POST",
    headers: xiHeaders(opts.apiKey),
    body: fd,
  });
  if (!res.ok) throw new Error(await readError(res));
  return res.json() as Promise<{ voice_id: string; name: string }>;
}

export function blobDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 2_000);
}
