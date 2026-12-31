import { createFileRoute } from "@tanstack/react-router";
import { proxyShuogptApi } from "@/lib/shuogpt-api-proxy";
import { assertCanCreatePersona } from "@/lib/membership-api-guard";

async function handlePersonas(ctx: { request: Request }): Promise<Response> {
  if (ctx.request.method.toUpperCase() === "POST") {
    const blocked = await assertCanCreatePersona(ctx.request);
    if (blocked) return blocked;
  }
  return proxyShuogptApi(ctx);
}

export const Route = createFileRoute("/api/shuogpt/personas")({
  server: {
    handlers: {
      GET: proxyShuogptApi,
      POST: handlePersonas,
      PUT: proxyShuogptApi,
      PATCH: proxyShuogptApi,
      DELETE: proxyShuogptApi,
      OPTIONS: proxyShuogptApi,
    },
  },
});
