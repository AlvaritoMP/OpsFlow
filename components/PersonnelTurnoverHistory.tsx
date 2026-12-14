import React, { useMemo } from 'react';
import { CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { TrendingUp } from 'lucide-react';
import { Resource, Unit } from '../types';
import { RequiredHeadcountEvent, TurnoverBasis, TurnoverMonthPoint, computePersonnelTurnoverHistory } from '../utils/personnelTurnoverHistory';
import { useClientUnitScope } from './useClientUnitScope';

interface PersonnelTurnoverHistoryProps {
  units: Unit[];
  archivedPersonnel: Array<Resource & { originalUnitId?: string }>;
  archivedLoading?: boolean;
  basis?: TurnoverBasis;
  onBasisChange?: (adjusted: boolean) => void;
  requirementHistory?: RequiredHeadcountEvent[] | null;
}

function formatRate(value: number): string {
  return `${value.toFixed(1)}%`;
}

function TurnoverTooltip({
  active,
  payload,
  basis,
}: {
  active?: boolean;
  payload?: Array<{ payload: TurnoverMonthPoint }>;
  basis: TurnoverBasis;
}) {
  if (!active || !payload?.length) return null;
  const row = payload[0].payload;
  const adjusted = basis === 'adjusted';
  return (
    <div className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs shadow-md">
      <p className="mb-1 font-semibold text-slate-800">{row.label}</p>
      {adjusted ? (
        <>
          <p className="text-slate-600">Requerimiento: {row.requerimiento}</p>
          <p className="text-slate-500">Activos al cierre: {row.inicio}</p>
        </>
      ) : (
        <p className="text-slate-600">Activos al cierre: {row.inicio}</p>
      )}
      <p className="text-slate-600">Ingresos: {row.ingresos}</p>
      <p className="text-slate-600">Salidas: {row.salidas}</p>
      <p className="mt-1 text-emerald-700">Rotación{adjusted ? ' ajustada' : ''}: {formatRate(row.rotacion)}</p>
      <p className="text-blue-700">Tasa de ingreso: {formatRate(row.tasaIngreso)}</p>
      <p className="text-rose-700">Tasa de salida: {formatRate(row.tasaSalida)}</p>
    </div>
  );
}

export const PersonnelTurnoverHistory: React.FC<PersonnelTurnoverHistoryProps> = ({
  units,
  archivedPersonnel,
  archivedLoading = false,
  basis = 'real',
  onBasisChange,
  requirementHistory = null,
}) => {
  const scope = useClientUnitScope(units);
  const adjusted = basis === 'adjusted';

  const series = useMemo(() => {
    return computePersonnelTurnoverHistory(units, archivedPersonnel, scope.clientScope, new Date(), 12, scope.unitScope, basis, requirementHistory);
  }, [units, archivedPersonnel, scope.clientScope, scope.unitScope, basis, requirementHistory]);

  return (
    <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm md:p-6">
      <div className="mb-4 flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <TrendingUp size={18} className="text-emerald-600" />
            <h3 className="text-base font-semibold text-slate-800 md:text-lg">Rotación histórica</h3>
          </div>
          <p className="mt-1 text-xs text-slate-500 md:text-sm">
            {adjusted
              ? 'Horizonte de 12 meses. Tasa formal contractual: (nuevos + salidas) / requerimiento del headcount vigente al cierre de cada mes.'
              : 'Horizonte de 12 meses. Tasa real de planilla: (nuevos + salidas) / activos al cierre del mes.'}
          </p>
          {archivedLoading && (
            <p className="mt-1 text-xs text-slate-400">Actualizando ceses archivados…</p>
          )}
        </div>

        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-end">
          <button
            type="button"
            role="switch"
            aria-checked={adjusted}
            onClick={() => onBasisChange?.(!adjusted)}
            className="inline-flex items-center gap-2 self-start rounded-full border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
          >
            <span className={`relative h-5 w-9 shrink-0 rounded-full transition-colors ${adjusted ? 'bg-emerald-600' : 'bg-slate-300'}`}>
              <span className={`absolute top-0.5 left-0.5 h-4 w-4 rounded-full bg-white shadow transition-transform ${adjusted ? 'translate-x-4' : 'translate-x-0'}`} />
            </span>
            Rotación ajustada
          </button>
          {scope.filters}
        </div>
      </div>

      {scope.noneSelected ? (
        <p className="py-10 text-center text-sm text-slate-500">Selecciona al menos un cliente para ver la rotación.</p>
      ) : scope.noUnits ? (
        <p className="py-10 text-center text-sm text-slate-500">No hay unidades para los clientes seleccionados.</p>
      ) : scope.noneUnitsSelected ? (
        <p className="py-10 text-center text-sm text-slate-500">Selecciona al menos una unidad para ver la rotación.</p>
      ) : (
        <>
          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%" minWidth={0} minHeight={256}>
              <LineChart data={series} margin={{ top: 8, right: 16, left: 0, bottom: 4 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="label" tick={{ fontSize: 11 }} interval={0} angle={-35} textAnchor="end" height={52} />
                <YAxis
                  tick={{ fontSize: 11 }}
                  width={42}
                  tickFormatter={(value: number) => `${value}%`}
                />
                <Tooltip content={(props) => <TurnoverTooltip active={props.active} payload={props.payload as Array<{ payload: TurnoverMonthPoint }> | undefined} basis={basis} />} />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Line type="monotone" dataKey="rotacion" name={adjusted ? 'Rotación ajustada' : 'Rotación'} stroke="#059669" strokeWidth={2} dot={{ r: 3 }} connectNulls={false} />
                <Line type="monotone" dataKey="tasaIngreso" name="Tasa de ingreso" stroke="#2563eb" strokeWidth={2} dot={{ r: 3 }} connectNulls={false} />
                <Line type="monotone" dataKey="tasaSalida" name="Tasa de salida" stroke="#e11d48" strokeWidth={2} dot={{ r: 3 }} connectNulls={false} />
              </LineChart>
            </ResponsiveContainer>
          </div>

          <div className="mt-4 overflow-x-auto">
            <table className="min-w-full text-left text-xs md:text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500">
                  <th className="px-2 py-2 font-medium">Mes</th>
                  <th className="px-2 py-2 text-right font-medium">{adjusted ? 'Requerimiento' : 'Cierre'}</th>
                  <th className="px-2 py-2 text-right font-medium">Ingresos</th>
                  <th className="px-2 py-2 text-right font-medium">Salidas</th>
                  <th className="px-2 py-2 text-right font-medium">Rotación</th>
                  <th className="px-2 py-2 text-right font-medium">Tasa ingreso</th>
                  <th className="px-2 py-2 text-right font-medium">Tasa salida</th>
                </tr>
              </thead>
              <tbody>
                {series.map((row, index) => (
                  <tr
                    key={row.key}
                    className={`border-b border-slate-100 ${index === series.length - 1 ? 'bg-emerald-50/60 font-medium text-slate-800' : 'text-slate-700'}`}
                  >
                    <td className="whitespace-nowrap px-2 py-2">{row.label}</td>
                    <td className="px-2 py-2 text-right tabular-nums">{adjusted ? row.requerimiento : row.inicio}</td>
                    <td className="px-2 py-2 text-right tabular-nums">{row.ingresos}</td>
                    <td className="px-2 py-2 text-right tabular-nums">{row.salidas}</td>
                    <td className="px-2 py-2 text-right tabular-nums text-emerald-700">{formatRate(row.rotacion)}</td>
                    <td className="px-2 py-2 text-right tabular-nums text-blue-700">{formatRate(row.tasaIngreso)}</td>
                    <td className="px-2 py-2 text-right tabular-nums text-rose-700">{formatRate(row.tasaSalida)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-2 text-[10px] text-slate-400 md:text-xs">
            {adjusted
              ? 'Cada mes usa el requerimiento que regía en su cierre: la suma de puestos requeridos de las unidades del filtro en esa fecha. Una unidad aporta desde su creación. Cada cambio de puestos requeridos queda fechado y rige desde ese día. Los cambios de cantidad anteriores al inicio de este historial no estaban guardados, así que ese tramo conserva el requerimiento que había al abrirlo. Ingresos y salidas siguen siendo los movimientos de la planilla. Con todos los clientes y todas las unidades, la fila del mes coincide con las tarjetas.'
              : 'El cierre es quien seguía activo el último día del mes. En el mes en curso, ese día es hoy. Ingresos y salidas incluyen a quien entró o cesó en el mes, aunque haya durado pocos días. El personal compartido se cuenta una vez. Con todos los clientes y todas las unidades, la fila del mes coincide con la tarjeta.'}
          </p>
        </>
      )}
    </section>
  );
};
