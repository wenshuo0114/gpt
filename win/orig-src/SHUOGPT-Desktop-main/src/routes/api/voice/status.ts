import { createFileRoute } from "@tanstack/react-router";
import { isElevenPlatformConfigured } from "@/lib/elevenlabs-upstream";
import { verifyWorkbenchRequest } from "@/lib/workbench-auth.server";

/**
 * GET /api/voice/status — whether platform ElevenLabs key is configured.
 * Does not return the key. Login optional; boolean only.
 */
export const Route = createFileRoute("/api/voice/status")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        let loggedIn = false;
        try {
          loggedIn = Boolean(await verifyWorkbenchRequest(request));
        } catch {
          loggedIn = false;
        }
        return Response.json({
          platformConfigured: isElevenPlatformConfigured(),
          loggedIn,
        });
      },
    },
  },
});
