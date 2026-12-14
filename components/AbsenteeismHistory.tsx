import React, { useEffect, useMemo, useState } from 'react';
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { UserX } from 'lucide-react';
import { Unit } from '../types';
import { attendanceIncidentService } from '../services/attendanceIncidentService';
import { retenesService } from '../services/retenesService';
import {
  AbsenteeismIncident,
  AbsenteeismMonthPoint,
  AbsenteeismRetenUse,
  absenteeismHistoryRange,
  computeAbsenteeismHistory,
} from '../utils/absenteeismHistory';
import { useClientUnitScope } from './useClientUnitScope';

interface AbsenteeismHistoryProps {
  units: Unit[];
}

function formatRate(value: number | null): string {
  if (value == null) return '—';
  return `${value.toFixed(1)}%`;
}

function AbsenteeismTooltip({ active, payload }: { active?: boolean; payload?: Array<{ payload: AbsenteeismMonthPoint }> }) {
  if (!active || !payload?.length) return null;
  const row = payload[0].payload;
  return (
    <div className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs shadow-md">
      <p className="mb-1 font-semibold text-slate-800">{row.label}</p>
      <p className="text-slate-700">Faltas: {row.faltas}</p>
      <p className="text-emerald-700">Cubiertas: {row.cubiertas}</p>
      {row.porReten > 0 && (
        <p className="text-emerald-700">Por uso de retén: {row.porReten}</p>
      )}
      <p className="text-rose-700">Descubiertas: {row.descubiertas}</p>
      <p className="text-slate-500">No aplica: {row.noAplica}</p>
      <p className="mt-1 text-slate-700">Cobertura: {formatRate(row.cobertura)}</p>
    </div>
  );
}

export const AbsenteeismHistory: React.FC<AbsenteeismHistoryProps> = ({ units }) => {
  const scope = useClientUnitScope(units);
  const [incidents, setIncidents] = useState<AbsenteeismIncident[]>([]);
  const [retenUses, setRetenUses] = useState<AbsenteeismRetenUse[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [warning, setWarning] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    const { from, to } = absenteeismHistoryRange();
    Promise.allSettled([
      attendanceIncidentService.listCoverageHistory(from, to),
      retenesService.listCoverageUses(from, to),
    ]).then(([incidentsResult, retenesResult]) => {
      if (cancelled) return;
      if (incidentsResult.status === 'fulfilled') setIncidents(incidentsResult.value);
      if (retenesResult.status === 'fulfilled') setRetenUses(retenesResult.value);
      if (incidentsResult.status === 'rejected' && retenesResult.status === 'rejected') {
        console.error('No se pudo cargar el ausentismo', incidentsResult.reason, retenesResult.reason);
        setError('No se pudieron cargar las faltas ni las asignaciones de retenes.');
        return;
      }
      if (incidentsResult.status === 'rejected') {
        console.error('No se pudieron cargar las faltas de Mattermost', incidentsResult.reason);
        setWarning('No se pudieron cargar las faltas de Mattermost. El cuadro muestra solo los retenes.');
      } else if (retenesResult.status === 'rejected') {
        console.error('No se pudieron cargar las asignaciones de retenes', retenesResult.reason);
        setWarning('No se pudieron cargar los retenes. El cuadro muestra solo Mattermost.');
      }
    }).finally(() => {
      if (!cancelled) setLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const series = useMemo(
    () => computeAbsenteeismHistory(incidents, units, scope.clientScope, new Date(), 12, scope.unitScope, retenUses),
    [incidents, units, scope.clientScope, scope.unitScope, retenUses]
  );

  const totals = useMemo(() => {
    const cubiertas = series.reduce((sum, row) => sum + row.cubiertas, 0);
    const descubiertas = series.reduce((sum, row) => sum + row.descubiertas, 0);
    const noAplica = series.reduce((sum, row) => sum + row.noAplica, 0);
    const base = cubiertas + descubiertas;
    return {
      faltas: cubiertas + descubiertas + noAplica,
      cubiertas,
      descubiertas,
      noAplica,
      cobertura: base > 0 ? (cubiertas / base) * 100 : null,
    };
  }, [series]);

  return (
    <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm md:p-6">
      <div className="mb-4 flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <UserX size={18} className="text-rose-600" />
            <h3 className="text-base font-semibold text-slate-800 md:text-lg">Ausentismo</h3>
          </div>
          <p className="mt-1 text-xs text-slate-500 md:text-sm">
            Horizonte de 12 meses. Mattermost aporta las faltas; cada asignación de retén cuenta como falta cubierta y completa los meses en los que Mattermost no tiene registro.
          </p>
          {warning && (
            <p className="mt-1 text-xs text-amber-700">{warning}</p>
          )}
        </div>
        {scope.filters}
      </div>

      {error ? (
        <p className="py-10 text-center text-sm text-rose-600">{error}</p>
      ) : scope.noneSelected ? (
        <p className="py-10 text-center text-sm text-slate-500">Selecciona al menos un cliente para ver el ausentismo.</p>
      ) : scope.noUnits ? (
        <p className="py-10 text-center text-sm text-slate-500">No hay unidades para los clientes seleccionados.</p>
      ) : scope.noneUnitsSelected ? (
        <p className="py-10 text-center text-sm text-slate-500">Selecciona al menos una unidad para ver el ausentismo.</p>
      ) : loading ? (
        <p className="py-10 text-center text-sm text-slate-400">Cargando faltas y asignaciones de retenes…</p>
      ) : (
        <>
          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%" minWidth={0} minHeight={256}>
              <BarChart data={series} margin={{ top: 8, right: 16, left: 0, bottom: 4 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="label" tick={{ fontSize: 11 }} interval={0} angle={-35} textAnchor="end" height={52} />
                <YAxis tick={{ fontSize: 11 }} width={36} allowDecimals={false} />
                <Tooltip content={<AbsenteeismTooltip />} />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar dataKey="cubiertas" name="Cubiertas" stackId="faltas" fill="#059669" />
                <Bar dataKey="descubiertas" name="Descubiertas" stackId="faltas" fill="#e11d48" />
                <Bar dataKey="noAplica" name="No aplica" stackId="faltas" fill="#94a3b8" radius={[3, 3, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>

          <div className="mt-4 overflow-x-auto">
            <table className="min-w-full text-left text-xs md:text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500">
                  <th className="px-2 py-2 font-medium">Mes</th>
                  <th className="px-2 py-2 text-right font-medium">Faltas</th>
                  <th className="px-2 py-2 text-right font-medium">Cubiertas</th>
                  <th className="px-2 py-2 text-right font-medium">Descubiertas</th>
                  <th className="px-2 py-2 text-right font-medium">No aplica</th>
                  <th className="px-2 py-2 text-right font-medium">Cobertura</th>
                </tr>
              </thead>
              <tbody>
                {series.map((row, index) => (
                  <tr
                    key={row.key}
                    className={`border-b border-slate-100 ${index === series.length - 1 ? 'bg-rose-50/70 font-medium text-slate-800' : 'text-slate-700'}`}
                  >
                    <td className="whitespace-nowrap px-2 py-2">{row.label}</td>
                    <td className="px-2 py-2 text-right tabular-nums">{row.faltas}</td>
                    <td className="px-2 py-2 text-right tabular-nums text-emerald-700">{row.cubiertas}</td>
                    <td className="px-2 py-2 text-right tabular-nums text-rose-700">{row.descubiertas}</td>
                    <td className="px-2 py-2 text-right tabular-nums text-slate-500">{row.noAplica}</td>
                    <td className="px-2 py-2 text-right tabular-nums">{formatRate(row.cobertura)}</td>
                  </tr>
                ))}
                <tr className="font-medium text-slate-800">
                  <td className="whitespace-nowrap px-2 py-2">12 meses</td>
                  <td className="px-2 py-2 text-right tabular-nums">{totals.faltas}</td>
                  <td className="px-2 py-2 text-right tabular-nums text-emerald-700">{totals.cubiertas}</td>
                  <td className="px-2 py-2 text-right tabular-nums text-rose-700">{totals.descubiertas}</td>
                  <td className="px-2 py-2 text-right tabular-nums text-slate-500">{totals.noAplica}</td>
                  <td className="px-2 py-2 text-right tabular-nums">{formatRate(totals.cobertura)}</td>
                </tr>
              </tbody>
            </table>
          </div>
          <p className="mt-2 text-[10px] text-slate-400 md:text-xs">
            Cada asignación de retén es una falta cubierta. Si Mattermost ya marcó cubierta esa unidad ese día, no se cuenta dos veces. Si la marcó descubierta y ese día hubo retén, pasa a cubierta. No aplica no entra en el porcentaje. El mes en curso va resaltado.
          </p>
        </>
      )}
    </section>
  );
};
