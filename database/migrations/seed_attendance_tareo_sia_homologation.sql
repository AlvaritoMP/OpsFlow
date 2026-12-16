-- Homologación de CODIGO TIPO MARCA de SIA con las claves de OpsFlow.
-- El Excel trae el código como número: 07 llega como 7, 010 como 10 y 00 como 0.
-- Los códigos 00 no tienen marca asignada en SIA y no se traducen.
-- No pisa una equivalencia que ya se haya elegido en la pantalla.

ALTER TABLE public.attendance_tareo_sia_codes
  ADD COLUMN IF NOT EXISTS hours_key_id UUID NULL REFERENCES public.attendance_tareo_keys(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS hours_amount NUMERIC(10, 2) NULL,
  ADD COLUMN IF NOT EXISTS hours_rule TEXT NULL;

ALTER TABLE public.attendance_tareo_sia_codes
  DROP CONSTRAINT IF EXISTS attendance_tareo_sia_codes_hours_rule_check;

ALTER TABLE public.attendance_tareo_sia_codes
  ADD CONSTRAINT attendance_tareo_sia_codes_hours_rule_check
  CHECK (hours_rule IS NULL OR hours_rule IN ('overtime4', 'rest_double_12'));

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

-- 113: el titular faltó y un retén cubrió el puesto. Es falta, con icono propio.
-- No suma en la columna Faltas ni en otros procesos: eso se define después.
INSERT INTO public.attendance_tareo_keys
  (code, name, icon, color, value_kind, value_amount, counts_as_presentismo, payroll_field, sort_order, is_system, is_active)
VALUES
  ('F_RET', 'Falta cubierta por reten', '👥', '#9f1239', 'day', 1, false, 'none', 65, true, true)
ON CONFLICT (code) DO NOTHING;

INSERT INTO public.attendance_tareo_sia_codes
  (code, name, tareo_key_id, hours_key_id, hours_amount, hours_rule, treat_as_empty)
SELECT '113', '113 Falta cubierta por reten', falta.id, NULL, NULL, NULL, false
FROM public.attendance_tareo_keys falta
WHERE falta.code = 'F_RET'
ON CONFLICT (code) DO UPDATE SET
  name = EXCLUDED.name,
  tareo_key_id = EXCLUDED.tareo_key_id,
  hours_key_id = NULL,
  hours_amount = NULL,
  hours_rule = NULL,
  treat_as_empty = false,
  updated_at = now()
WHERE public.attendance_tareo_sia_codes.treat_as_empty = false
  AND public.attendance_tareo_sia_codes.hours_key_id IS NULL
  AND public.attendance_tareo_sia_codes.hours_rule IS NULL
  AND (
    public.attendance_tareo_sia_codes.tareo_key_id IS NULL
    OR public.attendance_tareo_sia_codes.tareo_key_id = (
      SELECT id FROM public.attendance_tareo_keys WHERE code = 'OK_TM'
    )
  );

-- 4, 11 y 77 son una sola marca de día. El 4 es un turno de 8 h: no lleva horas extra.
-- 89 es un día de 12 h en noche: TN más 2 h HE noche 25% y 2 h HE noche 35%.
-- 90 es un día de 12 h en mañana: TM más 2 h HE día 25% y 2 h HE día 35%.
-- 135 es feriado de 12 h en mañana: TM, 8 h en HT y las mismas 4 h extra diurnas.
-- 10 es feriado de 12 h en noche: TN, 8 h en HT y las mismas 4 h extra nocturnas.
-- La entrada y la salida no miden esas horas. Solo confirman que la marca está completa.
INSERT INTO public.attendance_tareo_sia_codes
  (code, name, tareo_key_id, hours_key_id, hours_amount, hours_rule, treat_as_empty)
SELECT v.code, v.name, day_key.id, NULL, NULL, NULLIF(v.hours_rule, ''), false
FROM (
  VALUES
    ('4', '4 Turno mañana de 8 horas', 'OK_TM', ''),
    ('11', '11 Descanso', 'DS', ''),
    ('77', '77 Vacaciones', 'V', ''),
    ('89', '89 Turno noche de 8 h más 4 h extra nocturna', 'OK_TN', 'overtime4'),
    ('90', '90 Turno mañana de 8 h más 4 h extra diurna', 'OK_TM', 'overtime4'),
    ('135', '135 Turno mañana de 8 h más 4 h extra en domingo o feriado', 'OK_TM', 'rest_double_12'),
    ('10', '010 Turno noche de 8 h más 4 h extra en descanso o feriado', 'OK_TN', 'rest_double_12')
) AS v(code, name, day_code, hours_rule)
LEFT JOIN public.attendance_tareo_keys day_key ON day_key.code = v.day_code
ON CONFLICT (code) DO UPDATE SET
  name = EXCLUDED.name,
  tareo_key_id = EXCLUDED.tareo_key_id,
  hours_key_id = NULL,
  hours_amount = NULL,
  hours_rule = EXCLUDED.hours_rule,
  treat_as_empty = false,
  updated_at = now()
WHERE public.attendance_tareo_sia_codes.treat_as_empty = false
  AND public.attendance_tareo_sia_codes.tareo_key_id IS NULL
  AND public.attendance_tareo_sia_codes.hours_key_id IS NULL
  AND public.attendance_tareo_sia_codes.hours_rule IS NULL;

-- Si el 135 ya se guardó sin turno (salía el de la ficha), pasa a turno mañana.
UPDATE public.attendance_tareo_sia_codes AS sia
SET tareo_key_id = day_key.id,
    name = '135 Turno mañana de 8 h más 4 h extra en domingo o feriado',
    updated_at = now()
FROM public.attendance_tareo_keys AS day_key
WHERE sia.code = '135'
  AND day_key.code = 'OK_TM'
  AND sia.treat_as_empty = false
  AND sia.tareo_key_id IS NULL
  AND sia.hours_key_id IS NULL
  AND sia.hours_rule = 'rest_double_12';

-- El 89 y el 90 quedaron cruzados: 89 es turno noche y 90 es turno mañana.
UPDATE public.attendance_tareo_sia_codes AS sia
SET tareo_key_id = night.id,
    name = '89 Turno noche de 8 h más 4 h extra nocturna',
    updated_at = now()
FROM public.attendance_tareo_keys AS night, public.attendance_tareo_keys AS morning
WHERE sia.code = '89'
  AND night.code = 'OK_TN'
  AND morning.code = 'OK_TM'
  AND sia.treat_as_empty = false
  AND sia.hours_key_id IS NULL
  AND sia.hours_rule = 'overtime4'
  AND (sia.tareo_key_id IS NULL OR sia.tareo_key_id = morning.id);

UPDATE public.attendance_tareo_sia_codes AS sia
SET tareo_key_id = morning.id,
    name = '90 Turno mañana de 8 h más 4 h extra diurna',
    updated_at = now()
FROM public.attendance_tareo_keys AS night, public.attendance_tareo_keys AS morning
WHERE sia.code = '90'
  AND night.code = 'OK_TN'
  AND morning.code = 'OK_TM'
  AND sia.treat_as_empty = false
  AND sia.hours_key_id IS NULL
  AND sia.hours_rule = 'overtime4'
  AND (sia.tareo_key_id IS NULL OR sia.tareo_key_id = night.id);

-- El nombre describe la traducción. La hora del reloj no entra en el cálculo.
UPDATE public.attendance_tareo_sia_codes
SET name = '89 Turno noche de 8 h más 4 h extra nocturna',
    updated_at = now()
WHERE code = '89'
  AND treat_as_empty = false
  AND hours_key_id IS NULL
  AND hours_rule = 'overtime4';

UPDATE public.attendance_tareo_sia_codes
SET name = '90 Turno mañana de 8 h más 4 h extra diurna',
    updated_at = now()
WHERE code = '90'
  AND treat_as_empty = false
  AND hours_key_id IS NULL
  AND hours_rule = 'overtime4';

-- 85, 87 y 88 son trabajo en feriado, no descanso: el turno y 8 h en HT.
UPDATE public.attendance_tareo_sia_codes AS sia
SET tareo_key_id = shift.id,
    hours_key_id = ht.id,
    hours_amount = 8,
    hours_rule = NULL,
    name = v.name,
    treat_as_empty = false,
    updated_at = now()
FROM (
  VALUES
    ('85', '85 Trabajo en feriado, turno mañana', 'OK_TM'),
    ('87', '87 Trabajo en feriado, turno tarde', 'OK_TT'),
    ('88', '88 Trabajo en feriado, turno noche', 'OK_TN')
) AS v(code, name, shift_code)
JOIN public.attendance_tareo_keys shift ON shift.code = v.shift_code
JOIN public.attendance_tareo_keys ht ON ht.code = 'HT'
WHERE sia.code = v.code
  AND sia.treat_as_empty = false
  AND sia.hours_rule IS NULL
  AND (
    sia.tareo_key_id IS NULL
    OR sia.tareo_key_id = ht.id
    OR sia.tareo_key_id IN (SELECT id FROM public.attendance_tareo_keys WHERE code IN ('FER', '85', '87', '88'))
  );

-- El 1 es falta. Si todavía no tiene clave, o sigue con el nombre ambiguo, pasa a Falta.
UPDATE public.attendance_tareo_sia_codes AS sia
SET name = '01 Falta',
    tareo_key_id = falta.id,
    hours_key_id = NULL,
    hours_amount = NULL,
    hours_rule = NULL,
    treat_as_empty = false,
    updated_at = now()
FROM public.attendance_tareo_keys AS falta
WHERE sia.code = '1'
  AND falta.code = 'F'
  AND sia.treat_as_empty = false
  AND sia.hours_key_id IS NULL
  AND sia.hours_rule IS NULL
  AND (sia.tareo_key_id IS NULL OR sia.tareo_key_id = falta.id);

-- 67 es descanso médico.
UPDATE public.attendance_tareo_sia_codes AS sia
SET name = '67 Descanso médico',
    tareo_key_id = dm.id,
    hours_key_id = NULL,
    hours_amount = NULL,
    hours_rule = NULL,
    treat_as_empty = false,
    updated_at = now()
FROM public.attendance_tareo_keys AS dm
WHERE sia.code = '67'
  AND dm.code = 'DM'
  AND sia.treat_as_empty = false
  AND sia.hours_key_id IS NULL
  AND sia.hours_rule IS NULL
  AND (sia.tareo_key_id IS NULL OR sia.tareo_key_id = dm.id);

-- Tienen código, pero no hay una clave igual en OpsFlow. Quedan con nombre para elegirlas.
INSERT INTO public.attendance_tareo_sia_codes (code, name, treat_as_empty)
VALUES
  ('8', '08 Cambio de unidad', false),
  ('6', '06 Cesado - sin ingreso', false),
  ('13', '00013 Dobleteo TM-TT', false),
  ('12', '00012 Dobleteo TN', false)
ON CONFLICT (code) DO UPDATE SET
  name = EXCLUDED.name,
  updated_at = now()
WHERE public.attendance_tareo_sia_codes.tareo_key_id IS NULL
  AND public.attendance_tareo_sia_codes.hours_key_id IS NULL
  AND public.attendance_tareo_sia_codes.treat_as_empty = false
  AND public.attendance_tareo_sia_codes.name = '';
