export type StripeCreditContract = {
  orderId: string;
  amountCents: number;
  currency: string;
  providerPaymentId: string;
};

type StripeObject = Record<string, unknown> & {
  id?: string;
  metadata?: Record<string, string>;
  client_reference_id?: string | null;
  amount_total?: number;
  amount_received?: number;
  currency?: string;
  payment_status?: string;
  status?: string;
};

/**
 * Extract only provider facts. User id, tier and character amount are
 * deliberately absent: those values must come from the server-owned order.
 */
export function stripeCreditContract(
  eventType: string,
  object: StripeObject,
): StripeCreditContract | null {
  const isCheckout = eventType === "checkout.session.completed";
  const isIntent = eventType === "payment_intent.succeeded";
  if (!isCheckout && !isIntent) return null;
  if (isCheckout && object.payment_status !== "paid") return null;
  if (isIntent && object.status !== "succeeded") return null;

  const orderId = object.metadata?.order_id || object.client_reference_id || "";
  const amountCents = isCheckout ? object.amount_total : object.amount_received;
  const currency = typeof object.currency === "string" ? object.currency.toUpperCase() : "";
  const providerPaymentId = typeof object.id === "string" ? object.id : "";
  if (
    !orderId ||
    !providerPaymentId ||
    !Number.isInteger(amountCents) ||
    (amountCents as number) < 0 ||
    !/^[A-Z]{3}$/.test(currency)
  ) {
    return null;
  }
  return {
    orderId,
    amountCents: amountCents as number,
    currency,
    providerPaymentId,
  };
}

export function sanitizedStripePayload(
  event: { id: string; type: string; created?: number; livemode?: boolean },
  contract: StripeCreditContract | null,
): Record<string, unknown> {
  return {
    id: event.id,
    type: event.type,
    created: event.created ?? null,
    livemode: event.livemode ?? null,
    order_id: contract?.orderId ?? null,
    provider_payment_id: contract?.providerPaymentId ?? null,
    amount_cents: contract?.amountCents ?? null,
    currency: contract?.currency ?? null,
  };
}
