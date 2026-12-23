-- Guarda la orden de OpaloSis creada al emitir una nota de corrida entre cálculos.
-- Ejecutar en el SQL editor de Supabase cuando MIGRATION_CLIENT_BILLING_RUNS.sql ya existe.

ALTER TABLE public.client_billing_notes
    ADD COLUMN IF NOT EXISTS opalosis_registration JSONB NULL;

COMMENT ON COLUMN public.client_billing_notes.opalosis_registration IS
  'Respuesta de OpaloSis al emitir la nota: número de orden, id y fecha de envío';
