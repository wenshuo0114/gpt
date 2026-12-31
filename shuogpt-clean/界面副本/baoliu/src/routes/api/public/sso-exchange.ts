import { createFileRoute } from "@tanstack/react-router";

// Public SSO exchange endpoint for the SHUO GPT desktop client.
//
//   POST /api/public/sso-exchange
//   { "code": "<one-time-code from shuogpt://auth?code=...>" }
//
// Response 200:
//   {
//     "user_id": "...",
//     "user_email": "...",
//     "client_name": "desktop",
//     "desktop_token": "<opaque, base64url>",
//     "expires_at": "<iso8601 – 30 days from issue>"
//   }
//
// The response `desktop_token` is a locally-random opaque token the desktop
// scaffold stores in its OS keychain and sends as `X-Desktop-Token` on
// subsequent authenticated calls. It's NOT a Supabase session token — the web
// session stays browser-only. Redemption is atomic and single-use.

function jsonError(status: number, code: string, message: string): Response {
  return new Response(JSON.stringify({ error: code, message }), {
    status,
    headers: { "content-type": "application/json", "cache-control": "no-store" },
  });
}

function jsonOk(payload: unknown): Response {
  return new Response(JSON.stringify(payload), {
    status: 200,
    headers: { "content-type": "application/json", "cache-control": "no-store" },
  });
}

async function sha256Hex(input: string): Promise<string> {
  const enc = new TextEncoder().encode(input);
  const buf = await crypto.subtle.digest("SHA-256", enc);
  return Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function randomToken(bytes = 48): string {
  const arr = new Uint8Array(bytes);
  crypto.getRandomValues(arr);
  let bin = "";
  for (const b of arr) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export const Route = createFileRoute("/api/public/sso-exchange")({
  server: {
    handlers: {
      OPTIONS: async () =>
        new Response(null, {
          status: 204,
          headers: {
            "access-control-allow-origin": "*",
            "access-control-allow-methods": "POST, OPTIONS",
            "access-control-allow-headers": "content-type",
            "access-control-max-age": "600",
          },
        }),

      POST: async ({ request }) => {
        const cors = { "access-control-allow-origin": "*" };
        let body: { code?: unknown };
        try {
          body = (await request.json()) as { code?: unknown };
        } catch {
          return withCors(jsonError(400, "invalid_body", "Body must be JSON"), cors);
        }

        const code = typeof body.code === "string" ? body.code.trim() : "";
        if (!code || code.length < 16 || code.length > 128) {
          return withCors(jsonError(400, "invalid_code", "Missing or malformed code"), cors);
        }

        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const codeHash = await sha256Hex(code);
        const now = new Date();

        const { data: row, error: findErr } = await supabaseAdmin
          .from("sso_exchange_codes")
          .select("id, user_id, user_email, client_name, expires_at, consumed_at")
          .eq("code_hash", codeHash)
          .maybeSingle();

        if (findErr) {
          console.error("sso-exchange: lookup failed", findErr);
          return withCors(jsonError(500, "lookup_failed", "Server error"), cors);
        }
        if (!row) {
          return withCors(jsonError(404, "code_not_found", "Unknown or already consumed code"), cors);
        }
        if (row.consumed_at) {
          return withCors(jsonError(409, "code_consumed", "Code already used"), cors);
        }
        if (new Date(row.expires_at).getTime() < now.getTime()) {
          return withCors(jsonError(410, "code_expired", "Code expired, request a new link"), cors);
        }

        const ip =
          request.headers.get("cf-connecting-ip") ??
          request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ??
          null;

        // Atomic consume — the WHERE ... IS NULL clause ensures only one caller
        // can flip consumed_at from null → now(). If zero rows update, another
        // request already consumed the code first.
        const { data: updated, error: updateErr } = await supabaseAdmin
          .from("sso_exchange_codes")
          .update({ consumed_at: now.toISOString(), consumed_ip: ip })
          .eq("id", row.id)
          .is("consumed_at", null)
          .select("id")
          .maybeSingle();

        if (updateErr) {
          console.error("sso-exchange: consume failed", updateErr);
          return withCors(jsonError(500, "consume_failed", "Server error"), cors);
        }
        if (!updated) {
          return withCors(jsonError(409, "code_consumed", "Code already used"), cors);
        }

        const desktopToken = randomToken(48);
        const expiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();

        return withCors(
          jsonOk({
            user_id: row.user_id,
            user_email: row.user_email,
            client_name: row.client_name,
            desktop_token: desktopToken,
            expires_at: expiresAt,
          }),
          cors,
        );
      },
    },
  },
});

function withCors(res: Response, extra: Record<string, string>): Response {
  const headers = new Headers(res.headers);
  for (const [k, v] of Object.entries(extra)) headers.set(k, v);
  return new Response(res.body, { status: res.status, headers });
}
