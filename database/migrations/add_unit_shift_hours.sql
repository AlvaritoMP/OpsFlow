-- Horarios de los turnos Día / Tarde / Noche de cada unidad.
-- Las unidades de un mismo cliente pueden tener rangos distintos.
-- Formato:
-- {
--   "Day":       { "8": { "startTime": "06:00", "endTime": "14:00" }, "12": { "startTime": "06:00", "endTime": "18:00" } },
--   "Afternoon": { "8": { "startTime": "14:00", "endTime": "22:00" }, "12": { "startTime": "14:00", "endTime": "02:00" } },
--   "Night":     { "8": { "startTime": "22:00", "endTime": "06:00" }, "12": { "startTime": "18:00", "endTime": "06:00" } }
-- }

ALTER TABLE public.units
  ADD COLUMN IF NOT EXISTS shift_hours JSONB;

COMMENT ON COLUMN public.units.shift_hours IS
  'Horarios de los turnos de esta unidad (Día, Tarde, Noche; jornadas de 8 y 12 horas). Cada unidad define los suyos.';
