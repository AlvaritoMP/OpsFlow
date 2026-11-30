-- Códigos correlativos de papeletas sin colisión entre solicitudes simultáneas.
-- Ejecutar en el SQL Editor de Supabase.

CREATE TABLE IF NOT EXISTS public.vacation_papeleta_counters (
  year integer PRIMARY KEY,
  last_number integer NOT NULL
);

INSERT INTO public.vacation_papeleta_counters (year, last_number)
SELECT
  (substring(code from '^PAP-([0-9]{4})-'))::integer AS year,
  MAX((substring(code from '-([0-9]+)$'))::integer) AS last_number
FROM public.vacation_papeletas
WHERE code ~ '^PAP-[0-9]{4}-[0-9]+$'
GROUP BY 1
ON CONFLICT (year) DO UPDATE
  SET last_number = GREATEST(public.vacation_papeleta_counters.last_number, EXCLUDED.last_number);

CREATE OR REPLACE FUNCTION public.next_vacation_papeleta_code()
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  y integer := EXTRACT(YEAR FROM (CURRENT_TIMESTAMP AT TIME ZONE 'America/Lima'))::integer;
  n integer;
  max_existing integer;
BEGIN
  INSERT INTO public.vacation_papeleta_counters (year, last_number)
  VALUES (y, 0)
  ON CONFLICT (year) DO NOTHING;

  SELECT last_number INTO n
  FROM public.vacation_papeleta_counters
  WHERE year = y
  FOR UPDATE;

  SELECT COALESCE(MAX((substring(code from '-([0-9]+)$'))::integer), 0)
  INTO max_existing
  FROM public.vacation_papeletas
  WHERE code ~ ('^PAP-' || y::text || '-[0-9]+$');

  n := GREATEST(COALESCE(n, 0), COALESCE(max_existing, 0)) + 1;

  UPDATE public.vacation_papeleta_counters
  SET last_number = n
  WHERE year = y;

  RETURN 'PAP-' || y::text || '-' || lpad(n::text, 6, '0');
END;
$$;

REVOKE ALL ON FUNCTION public.next_vacation_papeleta_code() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.next_vacation_papeleta_code() TO anon, authenticated;

ALTER TABLE public.vacation_papeleta_counters ENABLE ROW LEVEL SECURITY;

COMMENT ON FUNCTION public.next_vacation_papeleta_code() IS
  'Reserva el siguiente código PAP-YYYY-000001 sin colisión entre solicitudes simultáneas.';

-- La app antigua manda el código calculado en el navegador. Si dos emisiones
-- salen juntas, ese código ya existe y el INSERT falla. Acá se reemplaza siempre
-- por el correlativo reservado, y el SELECT posterior devuelve el código real.
CREATE OR REPLACE FUNCTION public.vacation_papeletas_assign_code()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  NEW.code := public.next_vacation_papeleta_code();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_vacation_papeletas_assign_code ON public.vacation_papeletas;
CREATE TRIGGER trg_vacation_papeletas_assign_code
BEFORE INSERT ON public.vacation_papeletas
FOR EACH ROW
EXECUTE FUNCTION public.vacation_papeletas_assign_code();

REVOKE ALL ON FUNCTION public.vacation_papeletas_assign_code() FROM PUBLIC;
