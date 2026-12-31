
CREATE POLICY "Deny all client access to sso codes"
  ON public.sso_exchange_codes
  FOR ALL
  TO authenticated, anon
  USING (false)
  WITH CHECK (false);
