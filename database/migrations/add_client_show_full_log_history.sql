-- Permite elegir, por cliente, si la pestaña Supervisión de sus unidades
-- muestra todo el historial de eventos o solo los últimos 30 días.

ALTER TABLE public.clients
  ADD COLUMN IF NOT EXISTS show_full_log_history BOOLEAN NOT NULL DEFAULT false;

COMMENT ON COLUMN public.clients.show_full_log_history IS
  'Si es true, las unidades de este cliente muestran todo el historial de la bitácora de Supervisión. Si es false, solo los últimos 30 días.';

UPDATE public.clients
SET show_full_log_history = true
WHERE name = 'Proseguridad S.A.';
