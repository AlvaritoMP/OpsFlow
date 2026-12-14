-- Historial del requerimiento contractual (puestos requeridos del headcount).
-- Cada fila es la cantidad vigente desde effective_at.
-- La fila source = 'opening' guarda el requerimiento que existía al crear
-- este historial, fechada en la creación de la unidad. Los cambios anteriores
-- a esa fila no estaban guardados. Desde aquí, cada cambio real queda fechado.

CREATE TABLE IF NOT EXISTS public.unit_required_headcount_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  unit_id UUID NOT NULL REFERENCES public.units(id) ON DELETE CASCADE,
  effective_at TIMESTAMPTZ NOT NULL,
  quantity NUMERIC NOT NULL,
  positions JSONB NOT NULL DEFAULT '[]'::jsonb,
  source TEXT NOT NULL DEFAULT 'change',
  recorded_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_unit_required_headcount_history_unit
  ON public.unit_required_headcount_history (unit_id, effective_at, recorded_at);

COMMENT ON TABLE public.unit_required_headcount_history IS
  'Requerimiento contractual del headcount vigente desde effective_at. La rotación ajustada usa la última fila de cada unidad con effective_at en o antes del cierre del mes.';

ALTER TABLE public.unit_required_headcount_history ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS opsflow_allow_ops ON public.unit_required_headcount_history;
CREATE POLICY opsflow_allow_ops ON public.unit_required_headcount_history
  AS PERMISSIVE FOR ALL TO anon, authenticated
  USING (true) WITH CHECK (true);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.unit_required_headcount_history TO anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.required_headcount_quantity(positions JSONB)
RETURNS NUMERIC
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT COALESCE(SUM(
    CASE
      WHEN (item->>'quantity') ~ '^-?[0-9]+(\.[0-9]+)?$'
        AND (item->>'quantity')::numeric > 0
      THEN (item->>'quantity')::numeric
      ELSE 0
    END
  ), 0)
  FROM jsonb_array_elements(COALESCE(positions, '[]'::jsonb)) AS item;
$$;

CREATE OR REPLACE FUNCTION public.log_unit_required_headcount()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  qty NUMERIC;
  previous NUMERIC;
BEGIN
  IF TG_OP = 'UPDATE' AND NEW.required_positions IS NOT DISTINCT FROM OLD.required_positions THEN
    RETURN NEW;
  END IF;

  qty := public.required_headcount_quantity(NEW.required_positions);

  SELECT h.quantity
  INTO previous
  FROM public.unit_required_headcount_history h
  WHERE h.unit_id = NEW.id
  ORDER BY h.effective_at DESC, h.recorded_at DESC
  LIMIT 1;

  IF previous IS NOT DISTINCT FROM qty THEN
    RETURN NEW;
  END IF;

  INSERT INTO public.unit_required_headcount_history (unit_id, effective_at, quantity, positions, source)
  VALUES (
    NEW.id,
    clock_timestamp(),
    qty,
    COALESCE(NEW.required_positions, '[]'::jsonb),
    'change'
  );

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_log_unit_required_headcount ON public.units;
CREATE TRIGGER trg_log_unit_required_headcount
  AFTER INSERT OR UPDATE OF required_positions ON public.units
  FOR EACH ROW
  EXECUTE FUNCTION public.log_unit_required_headcount();

INSERT INTO public.unit_required_headcount_history (unit_id, effective_at, quantity, positions, source)
SELECT
  u.id,
  COALESCE(u.created_at, now()),
  public.required_headcount_quantity(u.required_positions),
  COALESCE(u.required_positions, '[]'::jsonb),
  'opening'
FROM public.units u
WHERE NOT EXISTS (
  SELECT 1
  FROM public.unit_required_headcount_history h
  WHERE h.unit_id = u.id
);
