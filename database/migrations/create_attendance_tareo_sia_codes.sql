-- Nomenclatura SIA (CODIGO TIPO MARCA) → clave de tareo de OpsFlow.
-- El código marcado como vacío no escribe celda: Autocompletar vacías puede traer el Consolidado.
-- La carga SIA usa source = 'sia' y no la borra «Limpiar rango».

ALTER TABLE public.attendance_tareo_novedades
  DROP CONSTRAINT IF EXISTS attendance_tareo_novedades_source_check;

ALTER TABLE public.attendance_tareo_novedades
  ADD CONSTRAINT attendance_tareo_novedades_source_check
  CHECK (source IN ('manual', 'suggested', 'sia'));

COMMENT ON COLUMN public.attendance_tareo_novedades.source IS
  'manual = carga a mano; suggested = autocompletar desde el Consolidado; sia = informe asistencial SIA';

CREATE TABLE IF NOT EXISTS public.attendance_tareo_sia_codes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT NOT NULL,
  name TEXT NOT NULL DEFAULT '',
  tareo_key_id UUID NULL REFERENCES public.attendance_tareo_keys(id) ON DELETE SET NULL,
  hours_key_id UUID NULL REFERENCES public.attendance_tareo_keys(id) ON DELETE SET NULL,
  hours_amount NUMERIC(10, 2) NULL,
  treat_as_empty BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT attendance_tareo_sia_codes_code_unique UNIQUE (code),
  CONSTRAINT attendance_tareo_sia_codes_empty_has_no_key CHECK (
    NOT treat_as_empty OR (tareo_key_id IS NULL AND hours_key_id IS NULL)
  )
);

COMMENT ON TABLE public.attendance_tareo_sia_codes IS
  'Equivalencia entre el CODIGO TIPO MARCA de SIA y una clave de novedades de OpsFlow. treat_as_empty no ocupa la celda.';

ALTER TABLE public.attendance_tareo_sia_codes ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS opsflow_allow_ops ON public.attendance_tareo_sia_codes;
CREATE POLICY opsflow_allow_ops ON public.attendance_tareo_sia_codes
  AS PERMISSIVE FOR ALL TO anon, authenticated
  USING (true) WITH CHECK (true);

-- 0 en el informe de muestra es día sin novedad (retenes y días previos al ingreso).
-- No se adivinan el resto de códigos: la pantalla pide asignarlos.
INSERT INTO public.attendance_tareo_sia_codes (code, name, treat_as_empty)
VALUES ('0', 'Sin novedad', true)
ON CONFLICT (code) DO NOTHING;
