-- Publica en Mattermost los casos del formulario público de Clinica Detecta.
-- El servidor de OpsFlow usa esta tabla para no repetir el mismo aviso.

CREATE TABLE IF NOT EXISTS public.public_incident_mattermost_posts (
  client_request_id uuid PRIMARY KEY REFERENCES public.client_requests(id) ON DELETE CASCADE,
  post_id text,
  channel_id text,
  permalink text,
  claimed_at timestamptz NOT NULL DEFAULT now(),
  posted_at timestamptz
);

CREATE INDEX IF NOT EXISTS idx_public_incident_mattermost_posts_posted
  ON public.public_incident_mattermost_posts (posted_at);

COMMENT ON TABLE public.public_incident_mattermost_posts IS
  'Aviso de Mattermost de un reclamo o incidencia del formulario público de Detecta.';

ALTER TABLE public.public_incident_mattermost_posts ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.public_incident_mattermost_posts FROM PUBLIC, anon, authenticated;

NOTIFY pgrst, 'reload schema';
