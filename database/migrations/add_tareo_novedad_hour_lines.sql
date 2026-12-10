-- Un día puede llevar varias claves de horas (por ejemplo 2 h al 25% y 2 h al 35%).
-- Si hour_lines tiene filas, esas son las horas del día. hours_key_id queda con la primera.

ALTER TABLE public.attendance_tareo_novedades
  ADD COLUMN IF NOT EXISTS hour_lines JSONB NULL;

COMMENT ON COLUMN public.attendance_tareo_novedades.hour_lines IS
  'Lista [{keyId, hours}] de claves de horas del mismo día. Si tiene filas, el tareo suma estas y no solo hours_value.';
