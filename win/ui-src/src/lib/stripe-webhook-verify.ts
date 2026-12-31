import { createHmac, timingSafeEqual } from "node:crypto";

export const STRIPE_SIG_TOLERANCE_SECONDS = 300;

export interface StripeSigParts {
  t: number;
  v1: string[];
}

export function parseSignatureHeader(header: string): StripeSigParts | null {
  const parts: StripeSigParts = { t: 0, v1: [] };
  for (const chunk of header.split(",")) {
    const [k, v] = chunk.split("=");
    if (!k || !v) continue;
    if (k === "t") parts.t = Number.parseInt(v, 10);
    else if (k === "v1") parts.v1.push(v);
  }
  if (!parts.t || parts.v1.length === 0) return null;
  return parts;
}

export interface VerifyOptions {
  /** Override current time (seconds) — used in tests. */
  nowSeconds?: number;
  /** Override tolerance window (seconds). */
  toleranceSeconds?: number;
}

/**
 * Constant-time verification of a Stripe-Signature header over the exact
 * raw request bytes. Rejects stale timestamps outside the tolerance window.
 */
export function verifyStripeSignature(
  rawBody: string,
  header: string,
  secret: string,
  opts: VerifyOptions = {},
): boolean {
  const parsed = parseSignatureHeader(header);
  if (!parsed) return false;

  const nowSec = opts.nowSeconds ?? Math.floor(Date.now() / 1000);
  const tolerance = opts.toleranceSeconds ?? STRIPE_SIG_TOLERANCE_SECONDS;
  if (Math.abs(nowSec - parsed.t) > tolerance) return false;

  const signedPayload = `${parsed.t}.${rawBody}`;
  const expected = createHmac("sha256", secret).update(signedPayload).digest("hex");
  const expectedBuf = Buffer.from(expected, "hex");

  for (const candidate of parsed.v1) {
    let candidateBuf: Buffer;
    try {
      candidateBuf = Buffer.from(candidate, "hex");
    } catch {
      continue;
    }
    if (candidateBuf.length !== expectedBuf.length) continue;
    if (timingSafeEqual(candidateBuf, expectedBuf)) return true;
  }
  return false;
}

/**
 * Test helper: produce a Stripe-Signature header for `rawBody` using `secret`,
 * with an optional timestamp override.
 */
export function signStripePayload(
  rawBody: string,
  secret: string,
  timestampSeconds: number = Math.floor(Date.now() / 1000),
): string {
  const sig = createHmac("sha256", secret)
    .update(`${timestampSeconds}.${rawBody}`)
    .digest("hex");
  return `t=${timestampSeconds},v1=${sig}`;
}
