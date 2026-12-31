import { describe, expect, it } from "vitest";
import {
  parseSignatureHeader,
  signStripePayload,
  STRIPE_SIG_TOLERANCE_SECONDS,
  verifyStripeSignature,
} from "../stripe-webhook-verify";
import {
  sanitizedStripePayload,
  stripeCreditContract,
} from "../stripe-credit-contract";

const SECRET = "whsec_test_secret";

describe("Stripe signature verification", () => {
  const body = JSON.stringify({ id: "evt_1", type: "payment_intent.succeeded" });
  const now = 1_700_000_000;

  it("parses t and multiple v1 entries", () => {
    expect(parseSignatureHeader("t=1700000000,v1=abcdef,v1=deadbeef")).toEqual({
      t: 1700000000,
      v1: ["abcdef", "deadbeef"],
    });
  });

  it("rejects malformed headers", () => {
    expect(parseSignatureHeader("")).toBeNull();
    expect(parseSignatureHeader("v1=abcdef")).toBeNull();
    expect(parseSignatureHeader("t=1700000000")).toBeNull();
  });

  it("accepts a valid signature and rejects tampering", () => {
    const header = signStripePayload(body, SECRET, now);
    expect(verifyStripeSignature(body, header, SECRET, { nowSeconds: now })).toBe(true);
    expect(verifyStripeSignature(`${body}x`, header, SECRET, { nowSeconds: now })).toBe(false);
    expect(verifyStripeSignature(body, header, "wrong", { nowSeconds: now })).toBe(false);
  });

  it("enforces the timestamp window in both directions", () => {
    const stale = now - STRIPE_SIG_TOLERANCE_SECONDS - 1;
    const future = now + STRIPE_SIG_TOLERANCE_SECONDS + 1;
    expect(
      verifyStripeSignature(body, signStripePayload(body, SECRET, stale), SECRET, {
        nowSeconds: now,
      }),
    ).toBe(false);
    expect(
      verifyStripeSignature(body, signStripePayload(body, SECRET, future), SECRET, {
        nowSeconds: now,
      }),
    ).toBe(false);
  });
});

describe("Stripe server-owned credit contract", () => {
  it("extracts only order and provider payment facts", () => {
    const contract = stripeCreditContract("checkout.session.completed", {
      id: "cs_paid",
      payment_status: "paid",
      amount_total: 2000,
      currency: "usd",
      metadata: {
        order_id: "a5ca15bb-6df1-43d7-8788-d404de83a9e9",
        user_id: "attacker-selected-user",
        chars: "999999999999",
      },
    });
    expect(contract).toEqual({
      orderId: "a5ca15bb-6df1-43d7-8788-d404de83a9e9",
      amountCents: 2000,
      currency: "USD",
      providerPaymentId: "cs_paid",
    });
    expect(contract).not.toHaveProperty("userId");
    expect(contract).not.toHaveProperty("chars");
  });

  it("rejects unpaid, incomplete and unrelated events", () => {
    expect(
      stripeCreditContract("checkout.session.completed", {
        id: "cs_unpaid",
        payment_status: "unpaid",
        amount_total: 2000,
        currency: "usd",
        metadata: { order_id: "order" },
      }),
    ).toBeNull();
    expect(
      stripeCreditContract("payment_intent.succeeded", {
        id: "pi_1",
        status: "succeeded",
        amount_received: 2000,
        currency: "usd",
      }),
    ).toBeNull();
    expect(stripeCreditContract("customer.created", { id: "cus_1" })).toBeNull();
  });

  it("redacts the raw Stripe object and customer metadata", () => {
    const event = {
      id: "evt_1",
      type: "checkout.session.completed",
      created: 1_700_000_000,
      livemode: true,
    };
    const payload = sanitizedStripePayload(event, {
      orderId: "order_1",
      amountCents: 2000,
      currency: "USD",
      providerPaymentId: "cs_1",
    });
    expect(payload).toEqual({
      id: "evt_1",
      type: "checkout.session.completed",
      created: 1_700_000_000,
      livemode: true,
      order_id: "order_1",
      provider_payment_id: "cs_1",
      amount_cents: 2000,
      currency: "USD",
    });
    expect(JSON.stringify(payload)).not.toContain("customer_email");
  });
});
