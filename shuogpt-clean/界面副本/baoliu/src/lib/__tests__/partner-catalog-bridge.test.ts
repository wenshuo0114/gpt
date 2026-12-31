import { describe, expect, it } from "vitest";
import { mapVpsProduct, rewritePartnerCatalogPath, transformPartnerCatalogRequest } from "../partner-catalog-bridge";

describe("partner-catalog-bridge", () => {
  it("rewrites public catalog path to VPS partner route", () => {
    expect(rewritePartnerCatalogPath("/catalog/products", "GET")).toEqual({
      path: "/partner/products",
      method: "GET",
    });
  });

  it("rewrites admin stock POST to VPS PATCH", () => {
    expect(rewritePartnerCatalogPath("/admin/products/12/stock", "POST")).toEqual({
      path: "/admin/partner/products/12/stock",
      method: "PATCH",
    });
  });

  it("maps VPS product fields to web card shape", () => {
    const mapped = mapVpsProduct({
      id: 3,
      merchant_id: 1,
      sku: "demo-sub",
      title: "合作订阅",
      subtitle: "副标题",
      description: "说明",
      cover_url: "",
      tags: ["合作"],
      category: "合作订阅",
      placement: "home",
      price_cents: 1999,
      currency: "USD",
      billing_period: "1 month",
      entry_channel: "platform_checkout",
      entry_url: "https://example.com",
      stock_total: 10,
      stock_available: 8,
      stock_locked: 1,
      status: "published",
      sort_order: 10,
      featured: true,
      metadata_json: { badge: "NEW" },
      created_at: "2026-08-28T00:00:00Z",
      updated_at: "2026-08-28T01:00:00Z",
    });
    expect(mapped.id).toBe("3");
    expect(mapped.name).toBe("合作订阅");
    expect(mapped.channel).toBe("own_checkout");
    expect(mapped.badge).toBe("NEW");
  });

  it("maps stock body type to VPS action", () => {
    const mapped = transformPartnerCatalogRequest(
      "/admin/products/12/stock",
      "POST",
      JSON.stringify({
        type: "increase",
        quantity: 3,
        reason: "补货测试",
        action_id: "ACT_TEST_1",
        admin_totp_code: "123456",
      }),
    );
    expect(JSON.parse(mapped!)).toMatchObject({
      action: "increase",
      quantity: 3,
      action_id: "ACT_TEST_1",
      admin_totp_code: "123456",
    });
  });
});
