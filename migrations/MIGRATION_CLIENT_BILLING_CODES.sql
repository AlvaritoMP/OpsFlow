-- Códigos internos de OpsFlow para liquidaciones, corridas y notas de facturación.
-- LIQ-YYYY-000001, COR-YYYY-000001, NOT-YYYY-000001.
-- Ejecutar en el SQL editor de Supabase cuando ya existen las tablas de
-- MIGRATION_CLIENT_BILLING.sql y MIGRATION_CLIENT_BILLING_RUNS.sql.

ALTER TABLE public.client_billings
    ADD COLUMN IF NOT EXISTS code TEXT NULL;

ALTER TABLE public.client_billing_runs
    ADD COLUMN IF NOT EXISTS code TEXT NULL;

ALTER TABLE public.client_billing_notes
    ADD COLUMN IF NOT EXISTS code TEXT NULL;

COMMENT ON COLUMN public.client_billings.code IS
  'Código interno OpsFlow de la liquidación, LIQ-YYYY-000001';
COMMENT ON COLUMN public.client_billing_runs.code IS
  'Código interno OpsFlow de la corrida, COR-YYYY-000001';
COMMENT ON COLUMN public.client_billing_notes.code IS
  'Código interno OpsFlow de la nota de corrida, NOT-YYYY-000001';

CREATE TABLE IF NOT EXISTS public.client_billing_code_counters (
    kind TEXT NOT NULL CHECK (kind IN ('LIQ', 'COR', 'NOT')),
    year INTEGER NOT NULL,
    last_number INTEGER NOT NULL,
    PRIMARY KEY (kind, year)
);

CREATE OR REPLACE FUNCTION public.next_client_billing_code(p_kind TEXT)
RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  y INTEGER := EXTRACT(YEAR FROM (CURRENT_TIMESTAMP AT TIME ZONE 'America/Lima'))::INTEGER;
  n INTEGER;
  prefix TEXT;
BEGIN
  prefix := upper(trim(p_kind));
  IF prefix NOT IN ('LIQ', 'COR', 'NOT') THEN
    RAISE EXCEPTION 'Tipo de código de facturación no válido: %', p_kind;
  END IF;

  INSERT INTO public.client_billing_code_counters (kind, year, last_number)
  VALUES (prefix, y, 0)
  ON CONFLICT (kind, year) DO NOTHING;

  SELECT last_number INTO n
  FROM public.client_billing_code_counters
  WHERE kind = prefix AND year = y
  FOR UPDATE;

  n := COALESCE(n, 0) + 1;

  UPDATE public.client_billing_code_counters
  SET last_number = n
  WHERE kind = prefix AND year = y;

  RETURN prefix || '-' || y::TEXT || '-' || lpad(n::TEXT, 6, '0');
END;
$$;

REVOKE ALL ON FUNCTION public.next_client_billing_code(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.next_client_billing_code(TEXT) TO anon, authenticated;

-- Asigna códigos a lo ya guardado, en el orden en que se creó cada registro.
-- Si ya había códigos, sigue desde el último de ese año.
WITH existing AS (
  SELECT
    (substring(code FROM '^LIQ-([0-9]{4})-'))::INTEGER AS y,
    MAX((substring(code FROM '-([0-9]+)$'))::INTEGER) AS last_number
  FROM public.client_billings
  WHERE code ~ '^LIQ-[0-9]{4}-[0-9]+$'
  GROUP BY 1
),
numbered AS (
  SELECT
    billing.id,
    EXTRACT(YEAR FROM (billing.created_at AT TIME ZONE 'America/Lima'))::INTEGER AS y,
    COALESCE(existing.last_number, 0) + ROW_NUMBER() OVER (
      PARTITION BY EXTRACT(YEAR FROM (billing.created_at AT TIME ZONE 'America/Lima'))
      ORDER BY billing.created_at, billing.id
    ) AS n
  FROM public.client_billings AS billing
  LEFT JOIN existing
    ON existing.y = EXTRACT(YEAR FROM (billing.created_at AT TIME ZONE 'America/Lima'))::INTEGER
  WHERE billing.code IS NULL OR btrim(billing.code) = ''
)
UPDATE public.client_billings AS billing
SET code = 'LIQ-' || numbered.y::TEXT || '-' || lpad(numbered.n::TEXT, 6, '0')
FROM numbered
WHERE billing.id = numbered.id;

WITH existing AS (
  SELECT
    (substring(code FROM '^COR-([0-9]{4})-'))::INTEGER AS y,
    MAX((substring(code FROM '-([0-9]+)$'))::INTEGER) AS last_number
  FROM public.client_billing_runs
  WHERE code ~ '^COR-[0-9]{4}-[0-9]+$'
  GROUP BY 1
),
numbered AS (
  SELECT
    run.id,
    EXTRACT(YEAR FROM (run.created_at AT TIME ZONE 'America/Lima'))::INTEGER AS y,
    COALESCE(existing.last_number, 0) + ROW_NUMBER() OVER (
      PARTITION BY EXTRACT(YEAR FROM (run.created_at AT TIME ZONE 'America/Lima'))
      ORDER BY run.created_at, run.id
    ) AS n
  FROM public.client_billing_runs AS run
  LEFT JOIN existing
    ON existing.y = EXTRACT(YEAR FROM (run.created_at AT TIME ZONE 'America/Lima'))::INTEGER
  WHERE run.code IS NULL OR btrim(run.code) = ''
)
UPDATE public.client_billing_runs AS run
SET code = 'COR-' || numbered.y::TEXT || '-' || lpad(numbered.n::TEXT, 6, '0')
FROM numbered
WHERE run.id = numbered.id;

WITH existing AS (
  SELECT
    (substring(code FROM '^NOT-([0-9]{4})-'))::INTEGER AS y,
    MAX((substring(code FROM '-([0-9]+)$'))::INTEGER) AS last_number
  FROM public.client_billing_notes
  WHERE code ~ '^NOT-[0-9]{4}-[0-9]+$'
  GROUP BY 1
),
numbered AS (
  SELECT
    note.id,
    EXTRACT(YEAR FROM (note.created_at AT TIME ZONE 'America/Lima'))::INTEGER AS y,
    COALESCE(existing.last_number, 0) + ROW_NUMBER() OVER (
      PARTITION BY EXTRACT(YEAR FROM (note.created_at AT TIME ZONE 'America/Lima'))
      ORDER BY note.created_at, note.id
    ) AS n
  FROM public.client_billing_notes AS note
  LEFT JOIN existing
    ON existing.y = EXTRACT(YEAR FROM (note.created_at AT TIME ZONE 'America/Lima'))::INTEGER
  WHERE note.code IS NULL OR btrim(note.code) = ''
)
UPDATE public.client_billing_notes AS note
SET code = 'NOT-' || numbered.y::TEXT || '-' || lpad(numbered.n::TEXT, 6, '0')
FROM numbered
WHERE note.id = numbered.id;

INSERT INTO public.client_billing_code_counters (kind, year, last_number)
SELECT 'LIQ', (substring(code FROM '^LIQ-([0-9]{4})-'))::INTEGER, MAX((substring(code FROM '-([0-9]+)$'))::INTEGER)
FROM public.client_billings
WHERE code ~ '^LIQ-[0-9]{4}-[0-9]+$'
GROUP BY 2
ON CONFLICT (kind, year) DO UPDATE
  SET last_number = GREATEST(public.client_billing_code_counters.last_number, EXCLUDED.last_number);

INSERT INTO public.client_billing_code_counters (kind, year, last_number)
SELECT 'COR', (substring(code FROM '^COR-([0-9]{4})-'))::INTEGER, MAX((substring(code FROM '-([0-9]+)$'))::INTEGER)
FROM public.client_billing_runs
WHERE code ~ '^COR-[0-9]{4}-[0-9]+$'
GROUP BY 2
ON CONFLICT (kind, year) DO UPDATE
  SET last_number = GREATEST(public.client_billing_code_counters.last_number, EXCLUDED.last_number);

INSERT INTO public.client_billing_code_counters (kind, year, last_number)
SELECT 'NOT', (substring(code FROM '^NOT-([0-9]{4})-'))::INTEGER, MAX((substring(code FROM '-([0-9]+)$'))::INTEGER)
FROM public.client_billing_notes
WHERE code ~ '^NOT-[0-9]{4}-[0-9]+$'
GROUP BY 2
ON CONFLICT (kind, year) DO UPDATE
  SET last_number = GREATEST(public.client_billing_code_counters.last_number, EXCLUDED.last_number);

CREATE UNIQUE INDEX IF NOT EXISTS uq_client_billings_code
    ON public.client_billings (code)
    WHERE code IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS uq_client_billing_runs_code
    ON public.client_billing_runs (code)
    WHERE code IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS uq_client_billing_notes_code
    ON public.client_billing_notes (code)
    WHERE code IS NOT NULL;

CREATE OR REPLACE FUNCTION public.client_billings_assign_code()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.code IS NULL OR btrim(NEW.code) = '' THEN
    NEW.code := public.next_client_billing_code('LIQ');
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.client_billing_runs_assign_code()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.code IS NULL OR btrim(NEW.code) = '' THEN
    NEW.code := public.next_client_billing_code('COR');
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.client_billing_notes_assign_code()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.code IS NULL OR btrim(NEW.code) = '' THEN
    NEW.code := public.next_client_billing_code('NOT');
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_client_billings_assign_code ON public.client_billings;
CREATE TRIGGER trg_client_billings_assign_code
BEFORE INSERT ON public.client_billings
FOR EACH ROW
EXECUTE FUNCTION public.client_billings_assign_code();

DROP TRIGGER IF EXISTS trg_client_billing_runs_assign_code ON public.client_billing_runs;
CREATE TRIGGER trg_client_billing_runs_assign_code
BEFORE INSERT ON public.client_billing_runs
FOR EACH ROW
EXECUTE FUNCTION public.client_billing_runs_assign_code();

DROP TRIGGER IF EXISTS trg_client_billing_notes_assign_code ON public.client_billing_notes;
CREATE TRIGGER trg_client_billing_notes_assign_code
BEFORE INSERT ON public.client_billing_notes
FOR EACH ROW
EXECUTE FUNCTION public.client_billing_notes_assign_code();

ALTER TABLE public.client_billing_code_counters ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS opsflow_allow_ops ON public.client_billing_code_counters;
CREATE POLICY opsflow_allow_ops ON public.client_billing_code_counters
    AS PERMISSIVE FOR ALL TO anon, authenticated
    USING (true) WITH CHECK (true);

REVOKE ALL ON FUNCTION public.client_billings_assign_code() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.client_billing_runs_assign_code() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.client_billing_notes_assign_code() FROM PUBLIC;
