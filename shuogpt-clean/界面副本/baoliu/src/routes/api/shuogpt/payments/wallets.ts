import { createFileRoute } from "@tanstack/react-router";
import { proxyShuogptApi } from "@/lib/shuogpt-api-proxy";

// Wallet addresses, balances and transactions must come from the authenticated
// production API. Mock receiving addresses are unsafe in payment UI.
export const Route = createFileRoute("/api/shuogpt/payments/wallets")({
  server: { handlers: { ANY: proxyShuogptApi } },
});
