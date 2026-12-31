#!/usr/bin/env bash
# ---------------------------------------------------------------------------
# Stripe webhook end-to-end test helper.
#
# Requires the Stripe CLI: https://stripe.com/docs/stripe-cli
#
# Usage:
#   chmod +x scripts/test-stripe-webhook.sh
#   ./scripts/test-stripe-webhook.sh                    # local dev (localhost:3000)
#   TARGET=preview ./scripts/test-stripe-webhook.sh     # published preview
#   TARGET=prod    ./scripts/test-stripe-webhook.sh     # $WORKBENCH_URL/api/public/stripe-webhook
#
# You can also override individual pieces:
#   USER_ID=<uuid> CHARS=500000 AMOUNT=2000 ./scripts/test-stripe-webhook.sh
# ---------------------------------------------------------------------------
set -euo pipefail

USER_ID="${USER_ID:-00000000-0000-0000-0000-000000000000}"
CHARS="${CHARS:-500000}"
AMOUNT="${AMOUNT:-2000}"           # in cents (=$20.00)
EVENT="${EVENT:-checkout.session.completed}"
TARGET="${TARGET:-local}"
WORKBENCH_URL="${WORKBENCH_URL:-https://ai.shuogpt.com}"

case "$TARGET" in
  local)   URL="http://localhost:3000/api/public/stripe-webhook" ;;
  preview) URL="${PREVIEW_URL:-$WORKBENCH_URL}/api/public/stripe-webhook" ;;
  prod)    URL="$WORKBENCH_URL/api/public/stripe-webhook" ;;
  *)       URL="$TARGET" ;;
esac

if ! command -v stripe >/dev/null 2>&1; then
  echo "✗ Stripe CLI not found. Install: https://stripe.com/docs/stripe-cli" >&2
  exit 1
fi

echo "→ target:    $URL"
echo "→ event:     $EVENT"
echo "→ user_id:   $USER_ID"
echo "→ chars:     $CHARS"
echo "→ amount:    $AMOUNT (cents)"
echo

# Forward events to the local/target endpoint. `stripe listen` prints the
# webhook signing secret on first run — copy it into STRIPE_WEBHOOK_SECRET
# so signature verification matches. For `local`, `stripe listen --forward-to`
# handles signing automatically.
if [[ "$TARGET" == "local" ]]; then
  echo "Starting `stripe listen` in the background — Ctrl-C to stop."
  stripe listen --forward-to "$URL" &
  LISTEN_PID=$!
  trap "kill $LISTEN_PID 2>/dev/null || true" EXIT
  sleep 2
fi

echo "→ triggering $EVENT …"
if [[ "$EVENT" == "checkout.session.completed" ]]; then
  stripe trigger "$EVENT" \
    --add "checkout_session:metadata.user_id=$USER_ID" \
    --add "checkout_session:metadata.chars=$CHARS" \
    --add "checkout_session:amount_total=$AMOUNT"
else
  stripe trigger "$EVENT" \
    --add "payment_intent:metadata.user_id=$USER_ID" \
    --add "payment_intent:metadata.chars=$CHARS" \
    --add "payment_intent:amount_received=$AMOUNT"
fi

echo
echo "✓ Trigger sent. Expected outcome:"
echo "  • stripe_events row inserted with event_id = <evt_...>"
echo "  • credit_ledger row inserted with +$CHARS chars for user $USER_ID"
echo "  • Re-running this script with the SAME event.id must NOT double-credit."
echo
echo "Verify in /topup-history (signed in as the target user)."
