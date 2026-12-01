-- Alinea resources.monthly_salary con el incremento vigente
-- cuando la ficha todavía tiene un sueldo anterior de esa misma cadena.
-- Un monto escrito a mano que no aparece en el historial no se toca.

WITH ranked AS (
  SELECT
    resource_id,
    previous_salary,
    new_salary,
    ROW_NUMBER() OVER (
      PARTITION BY resource_id
      ORDER BY effective_date DESC, created_at DESC
    ) AS rn
  FROM public.salary_increments
),
latest AS (
  SELECT resource_id, new_salary
  FROM ranked
  WHERE rn = 1
),
historical AS (
  SELECT resource_id, previous_salary AS salary
  FROM public.salary_increments
  UNION
  SELECT resource_id, new_salary
  FROM ranked
  WHERE rn > 1
)
UPDATE public.resources AS resource
SET monthly_salary = latest.new_salary
FROM latest
WHERE resource.id = latest.resource_id
  AND resource.type = 'Personal'
  AND latest.new_salary IS NOT NULL
  AND resource.monthly_salary IS DISTINCT FROM latest.new_salary
  AND (
    resource.monthly_salary IS NULL
    OR resource.monthly_salary = 0
    OR EXISTS (
      SELECT 1
      FROM historical
      WHERE historical.resource_id = resource.id
        AND historical.salary = resource.monthly_salary
    )
  );
