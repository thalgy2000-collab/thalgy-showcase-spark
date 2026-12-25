ALTER POLICY "Profiles are publicly viewable" ON public.profiles
  TO authenticated
  USING (user_id = (select auth.uid()));