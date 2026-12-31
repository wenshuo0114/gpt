import { createFileRoute } from "@tanstack/react-router";
import { proxyShuogptApi } from "@/lib/shuogpt-api-proxy";

export const Route = createFileRoute("/api/shuogpt/multi/wa/add")({
  server: { handlers: { ANY: proxyShuogptApi } },
});
