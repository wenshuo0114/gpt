import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/api/voice/tts")({
  server: {
    handlers: {
      POST: async () => Response.json({ error: "这一版不接语音" }, { status: 410 }),
    },
  },
});
