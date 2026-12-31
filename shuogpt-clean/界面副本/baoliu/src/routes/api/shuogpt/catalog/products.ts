import { createFileRoute } from "@tanstack/react-router";
import { PARTNER_CATALOG_UNLOCKED } from "@/lib/feature-gates";
import { proxyShuogptApi } from "@/lib/shuogpt-api-proxy";

export const Route = createFileRoute("/api/shuogpt/catalog/products")({
  server: {
    handlers: {
      GET: async (ctx) => {
        if (!PARTNER_CATALOG_UNLOCKED) {
          return Response.json({ items: [] }, { headers: { "Cache-Control": "no-store" } });
        }
        return proxyShuogptApi(ctx);
      },
    },
  },
});
