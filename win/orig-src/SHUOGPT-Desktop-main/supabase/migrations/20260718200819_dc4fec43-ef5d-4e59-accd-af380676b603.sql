
CREATE TABLE public.sso_exchange_codes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code_hash text NOT NULL UNIQUE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  user_email text NOT NULL,
  client_name text NOT NULL DEFAULT 'desktop',
  expires_at timestamptz NOT NULL,
  consumed_at timestamptz,
  consumed_ip text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_sso_exchange_codes_expires ON public.sso_exchange_codes (expires_at) WHERE consumed_at IS NULL;
CREATE INDEX idx_sso_exchange_codes_user ON public.sso_exchange_codes (user_id, created_at DESC);

GRANT ALL ON public.sso_exchange_codes TO service_role;
ALTER TABLE public.sso_exchange_codes ENABLE ROW LEVEL SECURITY;

-- No policies for anon/authenticated: table is service-role only, accessed via
-- authenticated server function (mint) and public webhook-style route (redeem).
