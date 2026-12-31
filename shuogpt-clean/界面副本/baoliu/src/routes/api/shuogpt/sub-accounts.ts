import { createFileRoute } from "@tanstack/react-router";
import { proxyShuogptApi } from "@/lib/shuogpt-api-proxy";
import { assertCanCreateSubAccount } from "@/lib/membership-api-guard";

async function handleSubAccounts(ctx: { request: Request }): Promise<Response> {
  if (ctx.request.method.toUpperCase() === "POST") {
    const blocked = await assertCanCreateSubAccount(ctx.request);
    if (blocked) return blocked;
  }
  return proxyShuogptApi(ctx);
}

export const Route = createFileRoute("/api/shuogpt/sub-accounts")({
  server: {
    handlers: {
      GET: proxyShuogptApi,
      POST: handleSubAccounts,
      PUT: proxyShuogptApi,
      PATCH: proxyShuogptApi,
      DELETE: proxyShuogptApi,
      OPTIONS: proxyShuogptApi,
    },
  },
});
