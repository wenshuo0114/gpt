import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

// Mint a one-time SSO exchange code bound to the authenticated user. The
// desktop client receives the code via the `shuogpt://auth?code=...` deep
// link, then POSTs it to `/api/public/sso-exchange` to obtain its bound
// user identity + short-lived desktop session token.
//
// Security shape:
//   - The raw code is only ever returned to the browser once (this call).
//   - Only its SHA-256 hash is stored server-side.
//   - Codes expire in 5 minutes and are single-use.

async function sha256Hex(input: string): Promise<string> {
  const enc = new TextEncoder().encode(input);
  const buf = await crypto.subtle.digest("SHA-256", enc);
  return Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function randomCode(bytes = 32): string {
  const arr = new Uint8Array(bytes);
  crypto.getRandomValues(arr);
  // URL-safe base64
  let bin = "";
  for (const b of arr) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export const mintSsoExchangeCode = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { clientName?: string } | undefined) => ({
    clientName: input?.clientName?.slice(0, 64) ?? "desktop",
  }))
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const { data: userRow, error: userErr } = await context.supabase.auth.getUser();
    if (userErr || !userRow?.user?.email) {
      throw new Error("Unable to resolve current user");
    }

    const code = randomCode(32);
    const codeHash = await sha256Hex(code);
    const expiresAt = new Date(Date.now() + 5 * 60_000).toISOString();

    const { error } = await supabaseAdmin.from("sso_exchange_codes").insert({
      code_hash: codeHash,
      user_id: context.userId,
      user_email: userRow.user.email,
      client_name: data.clientName,
      expires_at: expiresAt,
    });
    if (error) throw new Error(error.message);

    return {
      code,
      expiresAt,
      deepLink: `shuogpt://auth?code=${encodeURIComponent(code)}`,
    };
  });
