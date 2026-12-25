CREATE TABLE public.user_roles (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
 role text NOT NULL CHECK (role = 'admin'),
 UNIQUE (user_id, role)
);
GRANT SELECT ON public.user_roles TO authenticated;
GRANT ALL ON public.user_roles TO service_role;
ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users can read own roles" ON public.user_roles FOR SELECT TO authenticated USING (user_id = (select auth.uid()));
CREATE TABLE public.chat_messages (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), session_id text NOT NULL,
 sender text NOT NULL CHECK (sender IN ('user','ai')), message text NOT NULL,
 metadata jsonb, created_at timestamptz NOT NULL DEFAULT now()
);
GRANT INSERT ON public.chat_messages TO anon;
GRANT SELECT, INSERT ON public.chat_messages TO authenticated;
GRANT ALL ON public.chat_messages TO service_role;
REVOKE SELECT, UPDATE, DELETE ON public.chat_messages FROM anon;
ALTER TABLE public.chat_messages ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Visitors can insert valid chat messages" ON public.chat_messages FOR INSERT TO anon, authenticated WITH CHECK (length(session_id) BETWEEN 1 AND 128 AND length(message) BETWEEN 1 AND 12000 AND sender IN ('user','ai') AND (metadata IS NULL OR octet_length(metadata::text) <= 4096));
CREATE POLICY "Admins can read chat messages" ON public.chat_messages FOR SELECT TO authenticated USING (EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = (select auth.uid()) AND role = 'admin'));
CREATE INDEX chat_messages_session_created_idx ON public.chat_messages(session_id, created_at DESC);
CREATE INDEX chat_messages_created_idx ON public.chat_messages(created_at DESC, id);
CREATE TABLE public.portfolio_events (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), session_id text NOT NULL,
 event_type text NOT NULL, page text NOT NULL, target text, metadata jsonb,
 created_at timestamptz NOT NULL DEFAULT now()
);
GRANT INSERT ON public.portfolio_events TO anon;
GRANT SELECT, INSERT ON public.portfolio_events TO authenticated;
GRANT ALL ON public.portfolio_events TO service_role;
REVOKE SELECT, UPDATE, DELETE ON public.portfolio_events FROM anon;
ALTER TABLE public.portfolio_events ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Visitors can insert valid portfolio events" ON public.portfolio_events FOR INSERT TO anon, authenticated WITH CHECK (length(session_id) BETWEEN 1 AND 128 AND event_type IN ('page_view','click','scroll_depth','tab_change','cert_open') AND length(page) BETWEEN 1 AND 512 AND (target IS NULL OR length(target) <= 256) AND (metadata IS NULL OR octet_length(metadata::text) <= 4096));
CREATE POLICY "Admins can read portfolio events" ON public.portfolio_events FOR SELECT TO authenticated USING (EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = (select auth.uid()) AND role = 'admin'));
CREATE INDEX portfolio_events_session_created_idx ON public.portfolio_events(session_id, created_at DESC);
CREATE INDEX portfolio_events_created_idx ON public.portfolio_events(created_at DESC, id);