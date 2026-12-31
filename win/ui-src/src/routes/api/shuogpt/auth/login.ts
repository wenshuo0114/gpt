import { createFileRoute } from "@tanstack/react-router";
import { proxyShuogptApi } from "@/lib/shuogpt-api-proxy";

export const Route = createFileRoute("/api/shuogpt/auth/login")({
  server: { handlers: { ANY: proxyShuogptApi } },
});