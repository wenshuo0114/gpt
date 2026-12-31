import { createFileRoute } from "@tanstack/react-router";
import { proxyShuogptApi } from "@/lib/shuogpt-api-proxy";

export const Route = createFileRoute("/api/shuogpt/auth/2fa/confirm")({
  server: { handlers: { ANY: proxyShuogptApi } },
});
