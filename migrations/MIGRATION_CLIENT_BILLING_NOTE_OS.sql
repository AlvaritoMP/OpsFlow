-- Guarda la orden de OpaloSis creada al emitir una nota de corrida entre cálculos.
-- Ejecutar en el SQL editor de Supabase cuando MIGRATION_CLIENT_BILLING_RUNS.sql ya existe.

ALTER TABLE public.client_billing_notes
    ADD COLUMN IF NOT EXISTS opalosis_registration JSONB NULL;

ALTER TABLE public.client_billing_notes
    ADD COLUMN IF NOT EXISTS source_snapshot JSONB NULL;

ALTER TABLE public.client_billing_notes
    ADD COLUMN IF NOT EXISTS base_snapshot JSONB NULL;

COMMENT ON COLUMN public.client_billing_notes.opalosis_registration IS
  'Respuesta de OpaloSis al emitir la nota: número de orden, id y fecha de envío';

COMMENT ON COLUMN public.client_billing_notes.source_snapshot IS
  'Cálculo de origen congelado al crear la nota, para el PDF y el Excel de sustento';

COMMENT ON COLUMN public.client_billing_notes.base_snapshot IS
  'Cálculo restado congelado al crear la nota, para el PDF y el Excel de sustento';
