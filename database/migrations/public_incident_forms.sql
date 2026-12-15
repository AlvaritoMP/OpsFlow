-- Formulario público de reclamos e incidencias, uno por unidad.
-- El token y los DNI autorizados solo los usa la Edge Function public-incident-form.
-- anon y authenticated no pueden leer estas tablas.

ALTER TABLE public.client_requests
  ADD COLUMN IF NOT EXISTS case_kind text NOT NULL DEFAULT 'REQUERIMIENTO',
  ADD COLUMN IF NOT EXISTS source text NOT NULL DEFAULT 'INTERNAL',
  ADD COLUMN IF NOT EXISTS reporter_name text,
  ADD COLUMN IF NOT EXISTS reporter_dni text,
  ADD COLUMN IF NOT EXISTS occurred_at timestamptz,
  ADD COLUMN IF NOT EXISTS zone_name text;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'client_requests_case_kind_check') THEN
    ALTER TABLE public.client_requests
      ADD CONSTRAINT client_requests_case_kind_check
      CHECK (case_kind IN ('REQUERIMIENTO', 'RECLAMO', 'INCIDENCIA', 'OTRO'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'client_requests_source_check') THEN
    ALTER TABLE public.client_requests
      ADD CONSTRAINT client_requests_source_check
      CHECK (source IN ('INTERNAL', 'PUBLIC_FORM'));
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_client_requests_unit_case_date
  ON public.client_requests (unit_id, case_kind, date DESC);

CREATE INDEX IF NOT EXISTS idx_client_requests_public_reporter
  ON public.client_requests (unit_id, reporter_dni, created_at DESC)
  WHERE source = 'PUBLIC_FORM';

CREATE TABLE IF NOT EXISTS public.public_incident_links (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  unit_id uuid NOT NULL UNIQUE REFERENCES public.units(id) ON DELETE CASCADE,
  token text NOT NULL UNIQUE,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  revoked_at timestamptz
);

CREATE TABLE IF NOT EXISTS public.public_incident_people (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  link_id uuid NOT NULL REFERENCES public.public_incident_links(id) ON DELETE CASCADE,
  dni text NOT NULL,
  full_name text NOT NULL,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (link_id, dni)
);

CREATE TABLE IF NOT EXISTS public.public_incident_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  link_id uuid NOT NULL REFERENCES public.public_incident_links(id) ON DELETE CASCADE,
  dni text NOT NULL,
  token text NOT NULL UNIQUE,
  upload_count integer NOT NULL DEFAULT 0,
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_public_incident_sessions_link
  ON public.public_incident_sessions (link_id, expires_at);

CREATE TABLE IF NOT EXISTS public.public_incident_attempts (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  link_id uuid NOT NULL REFERENCES public.public_incident_links(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_public_incident_attempts_link
  ON public.public_incident_attempts (link_id, created_at DESC);

COMMENT ON TABLE public.public_incident_links IS
  'Enlace público de reclamos de una unidad. Solo lo usa la Edge Function public-incident-form.';

ALTER TABLE public.public_incident_links ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.public_incident_people ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.public_incident_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.public_incident_attempts ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.public_incident_links FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.public_incident_people FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.public_incident_sessions FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.public_incident_attempts FROM PUBLIC, anon, authenticated;

NOTIFY pgrst, 'reload schema';
