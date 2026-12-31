GRANT SELECT ON public.stripe_events TO authenticated;
CREATE POLICY "Authenticated can view stripe events"
  ON public.stripe_events
  FOR SELECT
  TO authenticated
  USING (true);