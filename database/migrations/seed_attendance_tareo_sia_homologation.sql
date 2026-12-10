-- Homologación de CODIGO TIPO MARCA de SIA con las claves de OpsFlow.
-- El Excel trae el código como número: 07 llega como 7, 010 como 10 y 00 como 0.
-- Los códigos 00 no tienen marca asignada en SIA y no se traducen.
-- No pisa una equivalencia que ya se haya elegido en la pantalla.

ALTER TABLE public.attendance_tareo_sia_codes
  ADD COLUMN IF NOT EXISTS hours_key_id UUID NULL REFERENCES public.attendance_tareo_keys(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS hours_amount NUMERIC(10, 2) NULL;

ALTER TABLE public.attendance_tareo_sia_codes
  DROP CONSTRAINT IF EXISTS attendance_tareo_sia_codes_empty_has_no_key;

ALTER TABLE public.attendance_tareo_sia_codes
  ADD CONSTRAINT attendance_tareo_sia_codes_empty_has_no_key
  CHECK (NOT treat_as_empty OR (tareo_key_id IS NULL AND hours_key_id IS NULL));

UPDATE public.attendance_tareo_sia_codes
SET name = 'Sin marca asignada', updated_at = now()
WHERE code = '0'
  AND treat_as_empty = true
  AND tareo_key_id IS NULL
  AND name IN ('Sin novedad', '');

INSERT INTO public.attendance_tareo_sia_codes (code, name, treat_as_empty)
VALUES ('0', 'Sin marca asignada', true)
ON CONFLICT (code) DO NOTHING;

-- Traducciones claras. 2302 no se guarda como una sola marca: asistencia TM y, aparte, 1 h extra diurna al 25%.
INSERT INTO public.attendance_tareo_sia_codes
  (code, name, tareo_key_id, hours_key_id, hours_amount, treat_as_empty)
SELECT v.code, v.name, day_key.id, hours_key.id, v.hours_amount, false
FROM (
  VALUES
    ('7', '07 Descanso 01 de Mayo', 'FER', NULL::text, NULL::numeric),
    ('3', '03 Falta justificada', 'LSG', NULL::text, NULL::numeric),
    ('113', '113 Asistencia reten por reemplazo', 'OK_TM', NULL::text, NULL::numeric),
    ('2302', '2302 Asistencia TM, más 1 h extra aparte', 'OK_TM', 'HE_D_25', 1::numeric)
) AS v(code, name, day_code, hours_code, hours_amount)
JOIN public.attendance_tareo_keys day_key ON day_key.code = v.day_code
LEFT JOIN public.attendance_tareo_keys hours_key ON hours_key.code = v.hours_code
ON CONFLICT (code) DO UPDATE SET
  name = EXCLUDED.name,
  tareo_key_id = EXCLUDED.tareo_key_id,
  hours_key_id = EXCLUDED.hours_key_id,
  hours_amount = EXCLUDED.hours_amount,
  treat_as_empty = false,
  updated_at = now()
WHERE public.attendance_tareo_sia_codes.treat_as_empty = false
  AND public.attendance_tareo_sia_codes.tareo_key_id IS NULL
  AND public.attendance_tareo_sia_codes.hours_key_id IS NULL;

-- Tienen código, pero no hay una clave igual en OpsFlow. Quedan con nombre para elegirlas.
-- El 1 no se traduce solo: en SIA son 01 Falta y 001 12 horas en domingo o feriado TM.
INSERT INTO public.attendance_tareo_sia_codes (code, name, treat_as_empty)
VALUES
  ('10', '010 (10 horas)', false),
  ('8', '08 Cambio de unidad', false),
  ('6', '06 Cesado - sin ingreso', false),
  ('13', '00013 Dobleteo TM-TT', false),
  ('12', '00012 Dobleteo TN', false),
  ('1', 'Ambiguo: 01 Falta, o 001 12 horas en domingo o feriado TM', false)
ON CONFLICT (code) DO UPDATE SET
  name = EXCLUDED.name,
  updated_at = now()
WHERE public.attendance_tareo_sia_codes.tareo_key_id IS NULL
  AND public.attendance_tareo_sia_codes.hours_key_id IS NULL
  AND public.attendance_tareo_sia_codes.treat_as_empty = false
  AND public.attendance_tareo_sia_codes.name = '';
