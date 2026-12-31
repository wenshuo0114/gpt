import { createFileRoute } from "@tanstack/react-router";
import { elevenBaseUrl, elevenDefaultModel, resolveElevenApiKey } from "@/lib/elevenlabs-upstream";
import { rejectUnlessLabAllowed } from "@/lib/lab-server-gate";

type Body = {
  voiceId?: string;
  text?: string;
  modelId?: string;
};

/**
 * Proxy: POST ElevenLabs text-to-speech
 * Key: client xi-api-key (BYOK) or server ELEVENLABS_API_KEY.
 */
export const Route = createFileRoute("/api/voice/tts")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const key = resolveElevenApiKey(request.headers.get("xi-api-key"));
        const denied = await rejectUnlessLabAllowed(request, "voice", key);
        if (denied) return denied;
        let body: Body;
        try {
          body = (await request.json()) as Body;
        } catch {
          return Response.json({ error: "Invalid JSON" }, { status: 400 });
        }
        const voiceId = String(body.voiceId || "").trim();
        const text = String(body.text || "").trim();
        const modelId = String(elevenDefaultModel() || body.modelId || "eleven_multilingual_v2").trim();
        if (!voiceId || !text) {
          return Response.json({ error: "voiceId 与 text 必填" }, { status: 400 });
        }
        if (text.length > 5000) {
          return Response.json({ error: "单次文本请控制在 5000 字符内" }, { status: 400 });
        }
        try {
          const up = await fetch(`${elevenBaseUrl()}/v1/text-to-speech/${encodeURIComponent(voiceId)}`, {
            method: "POST",
            headers: {
              "xi-api-key": key,
              "content-type": "application/json",
              accept: "audio/mpeg",
            },
            body: JSON.stringify({
              text,
              model_id: modelId,
              voice_settings: { stability: 0.4, similarity_boost: 0.8 },
            }),
            redirect: "manual",
          });
          if (!up.ok) {
            const errText = await up.text().catch(() => "");
            return new Response(errText || JSON.stringify({ error: `HTTP ${up.status}` }), {
              status: up.status,
              headers: { "content-type": "application/json" },
            });
          }
          const buf = await up.arrayBuffer();
          return new Response(buf, {
            status: 200,
            headers: {
              "content-type": up.headers.get("content-type") || "audio/mpeg",
              "cache-control": "no-store",
            },
          });
        } catch (e) {
          const msg = e instanceof Error ? e.message : "upstream error";
          return Response.json({ error: msg }, { status: 502 });
        }
      },
    },
  },
});
