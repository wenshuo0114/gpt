import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/api/voice/clone")({
  server: {
    handlers: {
      POST: async () => Response.json({ error: "这一版不接语音克隆" }, { status: 410 }),
    },
  },
});
