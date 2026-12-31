import { createFileRoute } from "@tanstack/react-router";
import { elevenBaseUrl, resolveElevenApiKey } from "@/lib/elevenlabs-upstream";
import { rejectUnlessLabAllowed } from "@/lib/lab-server-gate";

/**
 * Proxy: POST ElevenLabs instant voice clone (multipart).
 * Key: client xi-api-key (BYOK) or server ELEVENLABS_API_KEY.
 * Requires an ElevenLabs plan that allows voice cloning.
 */
export const Route = createFileRoute("/api/voice/clone")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const key = resolveElevenApiKey(request.headers.get("xi-api-key"));
        const denied = await rejectUnlessLabAllowed(request, "voice", key);
        if (denied) return denied;
        try {
          const form = await request.formData();
          const name = String(form.get("name") || "").trim();
          if (!name) {
            return Response.json({ error: "请填写音色名称 name" }, { status: 400 });
          }
          const rawFiles = form.getAll("files");
          if (!rawFiles.length) {
            return Response.json({ error: "请上传至少 1 段清晰人声音频（几秒～几句即可）" }, { status: 400 });
          }

          const out = new FormData();
          out.set("name", name);
          const desc = form.get("description");
          if (desc) out.set("description", String(desc));
          let i = 0;
          for (const f of rawFiles) {
            if (f && typeof f === "object" && typeof (f as Blob).arrayBuffer === "function") {
              const blob = f as Blob;
              // Avoid non-ASCII multipart filenames (ByteString error in undici/fetch).
              const orig = typeof (f as File).name === "string" ? (f as File).name : `audio_${i}.bin`;
              const ext = (orig.match(/(\.[A-Za-z0-9]{1,8})$/) || [])[1] || ".bin";
              const safe = `sample_${i}${ext}`;
              out.append("files", blob, safe);
              i += 1;
            }
          }

          const up = await fetch(`${elevenBaseUrl()}/v1/voices/add`, {
            method: "POST",
            headers: { "xi-api-key": key },
            body: out,
            redirect: "manual",
          });
          const text = await up.text();
          const ct = up.headers.get("content-type") || "application/json";
          // content-type is ASCII; never forward exotic statusText
          return new Response(text, {
            status: up.status,
            headers: { "content-type": ct },
          });
        } catch (e) {
          const msg = e instanceof Error ? e.message : "upstream error";
          return Response.json({ error: msg }, { status: 502 });
        }
      },
    },
  },
});
