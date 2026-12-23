-- Congela los dos cálculos de una nota de corrida, para armar el PDF y el Excel de sustento.
-- Ejecutar si ya corrió MIGRATION_CLIENT_BILLING_NOTE_OS.sql sin estas columnas.

ALTER TABLE public.client_billing_notes
    ADD COLUMN IF NOT EXISTS source_snapshot JSONB NULL;

ALTER TABLE public.client_billing_notes
    ADD COLUMN IF NOT EXISTS base_snapshot JSONB NULL;

COMMENT ON COLUMN public.client_billing_notes.source_snapshot IS
  'Cálculo de origen congelado al crear la nota, para el PDF y el Excel de sustento';

COMMENT ON COLUMN public.client_billing_notes.base_snapshot IS
  'Cálculo restado congelado al crear la nota, para el PDF y el Excel de sustento';
