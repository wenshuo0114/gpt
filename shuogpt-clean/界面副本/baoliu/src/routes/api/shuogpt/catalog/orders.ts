import { createFileRoute } from "@tanstack/react-router";
import { proxyShuogptApi } from "@/lib/shuogpt-api-proxy";

// Orders and inventory locks are server-owned. Never mutate the in-memory
// product demo store from an anonymous browser request.
export const Route = createFileRoute("/api/shuogpt/catalog/orders")({
  server: { handlers: { ANY: proxyShuogptApi } },
});
