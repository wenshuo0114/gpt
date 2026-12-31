import { createFileRoute } from "@tanstack/react-router";
import { elevenBaseUrl, resolveElevenApiKey } from "@/lib/elevenlabs-upstream";
import { rejectUnlessLabAllowed } from "@/lib/lab-server-gate";

/**
 * Proxy: GET ElevenLabs /v1/voices
 * Key: client xi-api-key (BYOK) or server ELEVENLABS_API_KEY. Never logs the key.
 */
export const Route = createFileRoute("/api/voice/voices")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const key = resolveElevenApiKey(request.headers.get("xi-api-key"));
        const denied = await rejectUnlessLabAllowed(request, "voice", key);
        if (denied) return denied;
        try {
          const up = await fetch(`${elevenBaseUrl()}/v1/voices`, {
            headers: { "xi-api-key": key, accept: "application/json" },
            redirect: "manual",
          });
          const text = await up.text();
          return new Response(text, {
            status: up.status,
            headers: { "content-type": up.headers.get("content-type") || "application/json" },
          });
        } catch (e) {
          const msg = e instanceof Error ? e.message : "upstream error";
          return Response.json({ error: msg }, { status: 502 });
        }
      },
    },
  },
});
