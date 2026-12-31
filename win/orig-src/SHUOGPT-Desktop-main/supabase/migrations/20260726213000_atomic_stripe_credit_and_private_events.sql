-- Server-authoritative payment orders. owner_user_id MUST be the entitlement
-- owner resolved through users.parent_id by the trusted order service.
CREATE TABLE IF NOT EXISTS public.payment_orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  provider text NOT NULL CHECK (provider IN ('stripe')),
  provider_order_id text UNIQUE,
  buyer_user_id uuid NOT NULL,
  owner_user_id uuid NOT NULL,
  plan_id text NOT NULL,
  amount_cents integer NOT NULL CHECK (amount_cents >= 0),
  currency text NOT NULL CHECK (currency ~ '^[A-Z]{3}$'),
  character_amount bigint NOT NULL CHECK (character_amount > 0),
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'paid', 'credited', 'failed', 'refunded')),
  credited_event_id text UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now(),
  paid_at timestamptz,
  credited_at timestamptz
);

ALTER TABLE public.payment_orders ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.payment_orders FROM anon, authenticated;
GRANT ALL ON public.payment_orders TO service_role;

ALTER TABLE public.stripe_events
  ADD COLUMN IF NOT EXISTS processing_status text NOT NULL DEFAULT 'received'
    CHECK (processing_status IN ('received', 'processed', 'failed', 'ignored')),
  ADD COLUMN IF NOT EXISTS retry_count integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS last_error_code text,
  ADD COLUMN IF NOT EXISTS body_sha256 text;

-- Raw provider payloads are operational secrets and can contain customer PII.
DROP POLICY IF EXISTS "Authenticated can view stripe events" ON public.stripe_events;
REVOKE SELECT ON public.stripe_events FROM authenticated;

CREATE OR REPLACE FUNCTION public.process_stripe_credit(
  p_event_id text,
  p_event_type text,
  p_order_id uuid,
  p_provider_payment_id text,
  p_amount_cents integer,
  p_currency text
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_order public.payment_orders%ROWTYPE;
BEGIN
  SELECT * INTO v_order
  FROM public.payment_orders
  WHERE id = p_order_id AND provider = 'stripe'
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'order_not_found';
  END IF;
  IF v_order.status = 'credited' THEN
    IF v_order.credited_event_id = p_event_id THEN
      RETURN jsonb_build_object('credited', false, 'duplicate', true);
    END IF;
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'order_already_credited';
  END IF;
  IF v_order.status NOT IN ('pending', 'paid') THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'order_not_creditable';
  END IF;
  IF v_order.amount_cents <> p_amount_cents OR v_order.currency <> upper(p_currency) THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'amount_or_currency_mismatch';
  END IF;
  IF v_order.provider_order_id IS NOT NULL
     AND v_order.provider_order_id <> p_provider_payment_id THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'provider_payment_mismatch';
  END IF;

  INSERT INTO public.credit_ledger (
    user_id, delta_chars, reason, stripe_event_id, amount_usd_cents
  ) VALUES (
    v_order.owner_user_id,
    v_order.character_amount,
    p_event_type,
    p_event_id,
    CASE WHEN upper(p_currency) = 'USD' THEN p_amount_cents ELSE NULL END
  )
  ON CONFLICT (stripe_event_id) DO NOTHING;

  UPDATE public.payment_orders
  SET status = 'credited',
      provider_order_id = COALESCE(provider_order_id, p_provider_payment_id),
      paid_at = COALESCE(paid_at, now()),
      credited_at = now(),
      credited_event_id = p_event_id
  WHERE id = v_order.id;

  UPDATE public.stripe_events
  SET processed_at = now(),
      processing_status = 'processed',
      last_error_code = NULL
  WHERE event_id = p_event_id;

  RETURN jsonb_build_object(
    'credited', true,
    'owner_user_id', v_order.owner_user_id,
    'characters', v_order.character_amount
  );
END;
$$;

REVOKE ALL ON FUNCTION public.process_stripe_credit(text, text, uuid, text, integer, text)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.process_stripe_credit(text, text, uuid, text, integer, text)
  TO service_role;
