import { createFileRoute } from "@tanstack/react-router";
import { proxyShuogptApi } from "@/lib/shuogpt-api-proxy";

export const Route = createFileRoute("/api/shuogpt/personas/$id")({
  server: { handlers: { ANY: proxyShuogptApi } },
});
