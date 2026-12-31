import { createFileRoute } from "@tanstack/react-router";
import { proxyShuogptApi } from "@/lib/shuogpt-api-proxy";

export const Route = createFileRoute("/api/shuogpt/multi/social/add")({
  server: { handlers: { ANY: proxyShuogptApi } },
});
