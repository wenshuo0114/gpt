import { createFileRoute } from "@tanstack/react-router";
import { VOICE_CLONE_LOCK_DETAIL } from "@/lib/feature-gates";

export const Route = createFileRoute("/api/voice/status")({
  server: {
    handlers: {
      GET: async () =>
        Response.json({
          platformConfigured: false,
          loggedIn: false,
          locked: true,
          error: VOICE_CLONE_LOCK_DETAIL,
        }),
    },
  },
});
