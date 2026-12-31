import { describe, expect, it } from "vitest";
import { isOwnBillingPath, isPartnerAiPath, laneForPath } from "@/lib/api-routing";

describe("api dual-lane routing", () => {
  it("routes recharge / payments to own_billing", () => {
    expect(laneForPath("/payments/plans")).toBe("own_billing");
    expect(laneForPath("/payments/orders")).toBe("own_billing");
    expect(laneForPath("/payments/orders/42")).toBe("own_billing");
    expect(laneForPath("/recharge")).toBe("own_billing");
    expect(isOwnBillingPath("/payments/wallets")).toBe(true);
  });

  it("routes translate / chat to partner_ai", () => {
    expect(laneForPath("/translate")).toBe("partner_ai");
    expect(laneForPath("/chat")).toBe("partner_ai");
    expect(isPartnerAiPath("/translate")).toBe(true);
  });

  it("keeps auth / me / admin on own_account", () => {
    expect(laneForPath("/auth/login")).toBe("own_account");
    expect(laneForPath("/auth/register")).toBe("own_account");
    expect(laneForPath("/users/me")).toBe("own_account");
    expect(laneForPath("/admin/summary")).toBe("own_account");
    expect(laneForPath("/health")).toBe("own_account");
  });
});
