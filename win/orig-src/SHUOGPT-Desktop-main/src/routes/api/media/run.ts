import { createFileRoute } from "@tanstack/react-router";
import { rejectUnlessLabAllowed } from "@/lib/lab-server-gate";

type Body = {
  model?: string;
  input?: Record<string, unknown>;
};

/**
 * Proxy Replicate predictions (user Bearer token = Replicate API token).
 * Polls until succeeded / failed / timeout.
 */
export const Route = createFileRoute("/api/media/run")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const auth = request.headers.get("authorization") || "";
        const token = auth.replace(/^Bearer\s+/i, "").trim();
        const kind = String(request.headers.get("x-lab-kind") || "").trim() === "face-video"
          ? "face-video"
          : "face-image";
        const denied = await rejectUnlessLabAllowed(request, kind, token);
        if (denied) return denied;
        let body: Body;
        try {
          body = (await request.json()) as Body;
        } catch {
          return Response.json({ error: "Invalid JSON" }, { status: 400 });
        }
        const model = String(body.model || "").trim();
        const input = body.input && typeof body.input === "object" ? body.input : null;
        if (!model || !input) {
          return Response.json({ error: "model 与 input 必填" }, { status: 400 });
        }

        try {
          // model may be "owner/name" or "owner/name:version"
          const createRes = await fetch("https://api.replicate.com/v1/predictions", {
            method: "POST",
            headers: {
              authorization: `Bearer ${token}`,
              "content-type": "application/json",
              prefer: "wait=60",
            },
            redirect: "manual",
            body: JSON.stringify(
              model.includes(":")
                ? { version: model.split(":").pop(), input }
                : { model, input },
            ),
          });
          let pred = await createRes.json().catch(() => ({}));
          if (!createRes.ok) {
            return Response.json(pred?.detail ? { error: pred.detail } : pred, { status: createRes.status });
          }

          // Poll if not finished (prefer wait may already complete)
          const deadline = Date.now() + 120_000;
          while (
            pred &&
            (pred.status === "starting" || pred.status === "processing" || pred.status === "queued") &&
            Date.now() < deadline
          ) {
            await new Promise((r) => setTimeout(r, 1500));
            const getUrl = pred.urls?.get || `https://api.replicate.com/v1/predictions/${pred.id}`;
            const gr = await fetch(getUrl, {
              headers: { authorization: `Bearer ${token}`, accept: "application/json" },
              redirect: "manual",
            });
            pred = await gr.json().catch(() => pred);
            if (!gr.ok) break;
          }

          return Response.json({
            id: pred.id,
            status: pred.status,
            output: pred.output,
            error: pred.error,
          });
        } catch (e) {
          const msg = e instanceof Error ? e.message : "upstream error";
          return Response.json({ error: msg }, { status: 502 });
        }
      },
    },
  },
});
