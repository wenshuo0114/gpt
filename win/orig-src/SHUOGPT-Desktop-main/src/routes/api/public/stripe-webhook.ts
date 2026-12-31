import { createFileRoute } from "@tanstack/react-router";
import { createHash } from "node:crypto";
import { PAYMENTS_LOCK_DETAIL, PAYMENTS_UNLOCKED } from "@/lib/feature-gates";
import { verifyStripeSignature } from "@/lib/stripe-webhook-verify";
import type { Json } from "@/integrations/supabase/types";
import {
  sanitizedStripePayload,
  stripeCreditContract,
} from "@/lib/stripe-credit-contract";

// Stripe webhook — signature verification + server-order atomic credit.
//
// Security invariants:
//   1. Verify Stripe-Signature over the RAW request body (bytes as received).
//   2. Reject stale timestamps (>5 min drift) to block replay.
//   3. Constant-time signature compare.
//   4. Client metadata never controls user, price, currency or characters.
//   5. A SECURITY DEFINER transaction locks the server-created order, checks
//      provider facts and credits owner_user_id (the resolved parent owner).
//   6. Failed events remain retryable; processed duplicates are ack'd safely.
//   7. All privileged writes use the service-role client, loaded inside the
//      handler (route files ship to the client bundle at module scope).

function jsonError(status: number, message: string): Response {
  return new Response(JSON.stringify({ error: message }), {
    status,
    headers: { "content-type": "application/json", "cache-control": "no-store" },
  });
}

interface StripeEvent {
  id: string;
  type: string;
  created?: number;
  livemode?: boolean;
  data: { object: Record<string, unknown> };
}

export const Route = createFileRoute("/api/public/stripe-webhook")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        if (!PAYMENTS_UNLOCKED) {
          return jsonError(503, PAYMENTS_LOCK_DETAIL);
        }

        const secret = process.env.STRIPE_WEBHOOK_SECRET;
        if (!secret) {
          console.error("stripe-webhook: STRIPE_WEBHOOK_SECRET not configured");
          return jsonError(500, "Webhook not configured");
        }

        const sigHeader = request.headers.get("stripe-signature");
        if (!sigHeader) return jsonError(400, "Missing signature");

        // Raw body — must be verified over the exact bytes Stripe signed.
        const rawBody = await request.text();

        if (!verifyStripeSignature(rawBody, sigHeader, secret)) {
          return jsonError(401, "Invalid signature");
        }

        let event: StripeEvent;
        try {
          const parsed: unknown = JSON.parse(rawBody);
          event = parsed as StripeEvent;
        } catch {
          return jsonError(400, "Invalid JSON");
        }
        if (!event.id || !event.type) return jsonError(400, "Malformed event");

        // Load admin client inside handler — never at module scope in a route file.
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const contract = stripeCreditContract(event.type, event.data?.object || {});
        const payloadJson = sanitizedStripePayload(event, contract) as Json;
        const bodySha256 = createHash("sha256").update(rawBody).digest("hex");

        // Persist a redacted operational record. Duplicate unprocessed events
        // must continue into the atomic RPC so Stripe retries can recover.
        const { error: insertErr } = await supabaseAdmin.from("stripe_events").insert({
          event_id: event.id,
          type: event.type,
          payload: payloadJson,
          body_sha256: bodySha256,
        });

        if (insertErr) {
          if ((insertErr as { code?: string }).code === "23505") {
            const { data: existing, error: lookupError } = await supabaseAdmin
              .from("stripe_events")
              .select("processing_status,body_sha256,retry_count")
              .eq("event_id", event.id)
              .single();
            if (lookupError) return jsonError(500, "Event lookup failed");
            if (existing.body_sha256 && existing.body_sha256 !== bodySha256) {
              return jsonError(409, "Event id payload mismatch");
            }
            if (existing.processing_status === "processed" || existing.processing_status === "ignored") {
              return Response.json(
                { received: true, duplicate: true },
                { headers: { "cache-control": "no-store" } },
              );
            }
            await supabaseAdmin
              .from("stripe_events")
              .update({ retry_count: existing.retry_count + 1 })
              .eq("event_id", event.id);
          } else {
            console.error("stripe-webhook: event insert failed", insertErr);
            return jsonError(500, "Event persistence failed");
          }
        }

        if (!contract) {
          if (
            event.type !== "checkout.session.completed" &&
            event.type !== "payment_intent.succeeded"
          ) {
            await supabaseAdmin
              .from("stripe_events")
              .update({
                processed_at: new Date().toISOString(),
                processing_status: "ignored",
              })
              .eq("event_id", event.id);
            return Response.json({ received: true, ignored: true });
          }
          await supabaseAdmin
            .from("stripe_events")
            .update({ processing_status: "failed", last_error_code: "invalid_payment_contract" })
            .eq("event_id", event.id);
          return jsonError(500, "Payment contract incomplete");
        }

        const { error: creditError } = await supabaseAdmin.rpc("process_stripe_credit", {
          p_event_id: event.id,
          p_event_type: event.type,
          p_order_id: contract.orderId,
          p_provider_payment_id: contract.providerPaymentId,
          p_amount_cents: contract.amountCents,
          p_currency: contract.currency,
        });
        if (creditError) {
          const errorCode =
            (creditError as { message?: string }).message?.slice(0, 80) || "credit_rpc_failed";
          await supabaseAdmin
            .from("stripe_events")
            .update({ processing_status: "failed", last_error_code: errorCode })
            .eq("event_id", event.id);
          console.error("stripe-webhook: atomic credit failed", {
            eventId: event.id,
            errorCode,
          });
          return jsonError(500, "Credit processing failed");
        }

        return Response.json(
          { received: true, credited: true },
          { headers: { "cache-control": "no-store" } },
        );
      },
    },
  },
});
