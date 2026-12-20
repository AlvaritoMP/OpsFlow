-- Comentarios del hilo de Mattermost en la discusión de cada reclamo o incidencia.
-- deleted_at oculta el comentario en OpsFlow. Si venía de Mattermost, no se vuelve a importar.

ALTER TABLE public.request_comments
  ADD COLUMN IF NOT EXISTS mattermost_post_id text,
  ADD COLUMN IF NOT EXISTS source text NOT NULL DEFAULT 'OPSFLOW',
  ADD COLUMN IF NOT EXISTS deleted_at timestamptz;

CREATE UNIQUE INDEX IF NOT EXISTS idx_request_comments_mattermost_post
  ON public.request_comments (mattermost_post_id)
  WHERE mattermost_post_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_request_comments_request_alive
  ON public.request_comments (client_request_id, date)
  WHERE deleted_at IS NULL;

NOTIFY pgrst, 'reload schema';
