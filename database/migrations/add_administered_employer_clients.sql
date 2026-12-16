-- Empresas cliente cuya planilla administra OpsFlow (Elaia, ITC y las que se sumen).
-- No son Opalo Peru, Opalo Intermediación ni Opalo Tercerización.
-- Sus trabajadores se registran con esta razón social y este RUC en Opalosis y en Know+.

ALTER TABLE public.clients
  ADD COLUMN IF NOT EXISTS administered_employer BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE public.clients
  ADD COLUMN IF NOT EXISTS opalosis_company_id INTEGER NULL;

COMMENT ON COLUMN public.clients.administered_employer IS
  'Si es true, los trabajadores de las unidades de este cliente se emplean en esta razón social (no en una empresa del grupo Opalo).';

COMMENT ON COLUMN public.clients.opalosis_company_id IS
  'OpaloId del catálogo GET /opalos, solo si es distinto de 103, 104 y 153. Vacío: el alta viaja con razón social y RUC.';
