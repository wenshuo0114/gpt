import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/api/media/run")({
  server: {
    handlers: {
      POST: async () => Response.json({ error: "这一版不接换脸" }, { status: 410 }),
    },
  },
});
