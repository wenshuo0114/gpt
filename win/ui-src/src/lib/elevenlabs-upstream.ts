/**
 * ElevenLabs upstream (server-only).
 * Priority: request xi-api-key (BYOK) → ELEVENLABS_API_KEY / SHUOGPT_ELEVENLABS_API_KEY.
 * Never expose the platform key to the browser.
 */
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

const WANTED = [
  "ELEVENLABS_API_KEY",
  "SHUOGPT_ELEVENLABS_API_KEY",
  "ELEVENLABS_BASE_URL",
  "ELEVENLABS_MODEL",
] as const;

export function ensureElevenEnv(): void {
  if (WANTED.every((k) => process.env[k])) return;
  try {
    const dirs: string[] = [];
    let dir = process.cwd();
    for (let i = 0; i < 8; i++) {
      dirs.push(dir);
      const parent = resolve(dir, "..");
      if (parent === dir) break;
      dir = parent;
    }
    const applyFile = (file: string) => {
      if (!existsSync(file)) return;
      for (const line of readFileSync(file, "utf8").split(/\r?\n/)) {
        const trimmed = line.trim();
        if (!trimmed || trimmed.startsWith("#")) continue;
        const eq = trimmed.indexOf("=");
        if (eq <= 0) continue;
        const key = trimmed.slice(0, eq).trim();
        if (!(WANTED as readonly string[]).includes(key)) continue;
        let val = trimmed.slice(eq + 1).trim();
        if (
          (val.startsWith('"') && val.endsWith('"')) ||
          (val.startsWith("'") && val.endsWith("'"))
        ) {
          val = val.slice(1, -1);
        }
        if (!process.env[key] && val) process.env[key] = val;
      }
    };
    for (const d of dirs) {
      applyFile(resolve(d, ".env.local"));
      applyFile(resolve(d, ".env"));
    }
  } catch {
    /* ignore */
  }
}

/** Platform key present in env (does not reveal the secret). */
export function isElevenPlatformConfigured(): boolean {
  ensureElevenEnv();
  return Boolean(
    process.env.ELEVENLABS_API_KEY?.trim() ||
      process.env.SHUOGPT_ELEVENLABS_API_KEY?.trim(),
  );
}

/**
 * Resolve key for upstream calls.
 * Client BYOK wins; otherwise use platform env.
 */
export function resolveElevenApiKey(headerKey?: string | null): string {
  ensureElevenEnv();
  const fromHeader = String(headerKey || "").trim();
  if (fromHeader) return fromHeader;
  return (
    process.env.ELEVENLABS_API_KEY?.trim() ||
    process.env.SHUOGPT_ELEVENLABS_API_KEY?.trim() ||
    ""
  );
}

/** 上游地址：默认 ElevenLabs；本机可指向 Breeze Blue（https://api.breeze.blue）等兼容网关。 */
export function elevenBaseUrl(): string {
  ensureElevenEnv();
  const raw = String(process.env.ELEVENLABS_BASE_URL || "").trim();
  const base = raw || "https://api.elevenlabs.io";
  return base.replace(/\/+$/, "");
}

/** 默认模型：ElevenLabs 是 eleven_multilingual_v2；Breeze 是 breeze-tts-2-multilingual。 */
export function elevenDefaultModel(): string {
  ensureElevenEnv();
  return String(process.env.ELEVENLABS_MODEL || "").trim();
}
