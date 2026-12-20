import React, { useEffect, useMemo, useState } from 'react';
import { Copy, Link2, Loader2, RefreshCw, UserPlus } from 'lucide-react';
import { requestsService } from '../services/requestsService';
import {
  publicIncidentService,
  type PublicIncidentDeskState,
} from '../services/publicIncidentService';
import type { ClientRequest } from '../types';
import {
  formatRequestMoment,
  requestCaseKindLabel,
  requestCaseSourceLabel,
} from '../utils/requestCases';

function isoDaysAgo(days: number): string {
  const date = new Date();
  date.setDate(date.getDate() - days);
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}

function todayIso(): string {
  return isoDaysAgo(0);
}

const STATUS_LABEL: Record<ClientRequest['status'], string> = {
  PENDING: 'Pendiente',
  IN_PROGRESS: 'En proceso',
  RESOLVED: 'Resuelto',
};

const PRIORITY_LABEL: Record<ClientRequest['priority'], string> = {
  LOW: 'Baja',
  MEDIUM: 'Media',
  HIGH: 'Alta',
};

function csvCell(value: string): string {
  return `"${value.replace(/"/g, '""')}"`;
}

export const PublicIncidentDesk: React.FC<{
  unitId: string;
  canManage: boolean;
  hideDni: boolean;
}> = ({ unitId, canManage, hideDni }) => {
  const [desk, setDesk] = useState<PublicIncidentDeskState | null>(null);
  const [deskError, setDeskError] = useState<string | null>(null);
  const [deskLoading, setDeskLoading] = useState(canManage);
  const [busy, setBusy] = useState(false);
  const [personName, setPersonName] = useState('');
  const [personDni, setPersonDni] = useState('');
  const [copied, setCopied] = useState(false);
  const [from, setFrom] = useState(isoDaysAgo(30));
  const [to, setTo] = useState(todayIso);
  const [rows, setRows] = useState<ClientRequest[]>([]);
  const [reportError, setReportError] = useState<string | null>(null);
  const [reportLoading, setReportLoading] = useState(true);
  const [kindFilter, setKindFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');

  const loadDesk = async (next?: PublicIncidentDeskState) => {
    if (next) {
      setDesk(next);
      setDeskError(null);
      return;
    }
    setDeskLoading(true);
    try {
      setDesk(await publicIncidentService.getDesk(unitId));
      setDeskError(null);
    } catch (error) {
      setDeskError(error instanceof Error ? error.message : 'No se pudo cargar el formulario');
    } finally {
      setDeskLoading(false);
    }
  };

  useEffect(() => {
    if (!canManage) return;
    void loadDesk();
  }, [unitId, canManage]);

  useEffect(() => {
    let cancelled = false;
    setReportLoading(true);
    requestsService.getCaseReport(unitId, from, to)
      .then((data) => {
        if (!cancelled) {
          setRows(data);
          setReportError(null);
        }
      })
      .catch((error: unknown) => {
        if (!cancelled) {
          const message = error instanceof Error ? error.message : 'No se pudo cargar el reporte';
          setReportError(/case_kind|schema cache|PGRST204/i.test(message)
            ? 'Falta aplicar la migración del formulario público para ver el reporte por tipo de caso.'
            : message);
          setRows([]);
        }
      })
      .finally(() => {
        if (!cancelled) setReportLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [unitId, from, to]);

  const run = async (task: () => Promise<PublicIncidentDeskState>) => {
    setBusy(true);
    setDeskError(null);
    try {
      await loadDesk(await task());
    } catch (error) {
      setDeskError(error instanceof Error ? error.message : 'No se pudo actualizar el formulario');
    } finally {
      setBusy(false);
    }
  };

  const summary = useMemo(() => {
    const kinds = { REQUERIMIENTO: 0, RECLAMO: 0, INCIDENCIA: 0, OTRO: 0 };
    const statuses = { PENDING: 0, IN_PROGRESS: 0, RESOLVED: 0 };
    const zones = new Map<string, number>();
    const months = new Map<string, number>();
    let resolvedDays = 0;
    let resolvedWithDate = 0;
    let openOverTwoDays = 0;
    const now = Date.now();
    rows.forEach((row) => {
      const kind = row.caseKind || 'REQUERIMIENTO';
      kinds[kind] += 1;
      statuses[row.status] += 1;
      const zone = row.zoneName?.trim() || 'Sin zona';
      zones.set(zone, (zones.get(zone) || 0) + 1);
      const month = row.date.slice(0, 7);
      months.set(month, (months.get(month) || 0) + 1);
      if (row.status === 'RESOLVED' && row.resolvedDate) {
        const start = Date.parse(row.date);
        const end = Date.parse(row.resolvedDate);
        if (!Number.isNaN(start) && !Number.isNaN(end) && end >= start) {
          resolvedDays += (end - start) / 86_400_000;
          resolvedWithDate += 1;
        }
      }
      if (row.status !== 'RESOLVED') {
        const start = Date.parse(row.date);
        if (!Number.isNaN(start) && now - start > 2 * 86_400_000) openOverTwoDays += 1;
      }
    });
    return {
      kinds,
      statuses,
      zones: Array.from(zones.entries()).sort((a, b) => b[1] - a[1]).slice(0, 8),
      months: Array.from(months.entries()).sort((a, b) => a[0].localeCompare(b[0])),
      averageDays: resolvedWithDate ? resolvedDays / resolvedWithDate : null,
      openOverTwoDays,
    };
  }, [rows]);

  const visibleRows = rows.filter((row) => {
    const kind = row.caseKind || 'REQUERIMIENTO';
    if (kindFilter !== 'ALL' && kind !== kindFilter) return false;
    if (statusFilter !== 'ALL' && row.status !== statusFilter) return false;
    return true;
  });

  const exportCsv = () => {
    const headers = [
      'Fecha',
      'Hora del hecho',
      'Tipo',
      'Origen',
      'Zona',
      'Título',
      'Descripción',
      'Quién reporta',
      ...(hideDni ? [] : ['DNI']),
      'Prioridad',
      'Estado',
      'Cierre',
      'Solución',
      'Evidencias',
    ];
    const lines = visibleRows.map((row) => [
      row.date,
      formatRequestMoment(row.occurredAt),
      requestCaseKindLabel(row.caseKind),
      requestCaseSourceLabel(row.source),
      row.zoneName || '',
      row.title || '',
      row.description,
      row.reporterName || row.author,
      ...(hideDni ? [] : [row.reporterDni || '']),
      PRIORITY_LABEL[row.priority],
      STATUS_LABEL[row.status],
      row.resolvedDate || '',
      row.response || '',
      String(row.attachments?.length || 0),
    ].map((value) => csvCell(String(value))).join(';'));
    const blob = new Blob([`\uFEFF${headers.map(csvCell).join(';')}\n${lines.join('\n')}`], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `casos-${from}-${to}.csv`;
    anchor.click();
    URL.revokeObjectURL(url);
  };

  const linkUrl = desk?.token ? publicIncidentService.urlFor(desk.token) : '';

  return (
    <div className="space-y-4">
      {canManage && (
        <section className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h4 className="font-semibold text-slate-800 flex items-center gap-2"><Link2 size={16} /> Formulario público de esta unidad</h4>
              <p className="text-sm text-slate-500 mt-1">Las personas autorizadas entran con su DNI en un enlace aparte de OpsFlow. El caso llega a esta bandeja. Un reclamo o una incidencia se registra solo con al menos una foto o un video.{unitId === '817c9d48-273a-4682-9420-cc96915ba120' ? ' Cada caso también se publica en el canal Supervisión Detecta de Mattermost.' : ''}</p>
            </div>
            {!deskLoading && !desk?.active && (
              <button
                type="button"
                disabled={busy}
                onClick={() => void run(() => publicIncidentService.createLink(unitId))}
                className="bg-[#1e3a5f] text-white px-3 py-2 rounded-lg text-sm font-medium disabled:opacity-60"
              >
                Crear enlace
              </button>
            )}
          </div>
          {deskLoading && <p className="text-sm text-slate-400 mt-3 flex items-center gap-2"><Loader2 size={14} className="animate-spin" /> Cargando enlace…</p>}
          {deskError && <p className="text-sm text-red-700 bg-red-50 border border-red-100 rounded-lg px-3 py-2 mt-3">{deskError}</p>}
          {desk?.active && linkUrl && (
            <div className="mt-4 space-y-4">
              <div className="flex flex-col md:flex-row gap-2">
                <input readOnly value={linkUrl} className="flex-1 border border-slate-200 rounded-lg px-3 py-2 text-sm bg-slate-50" />
                <button
                  type="button"
                  onClick={() => {
                    void navigator.clipboard.writeText(linkUrl);
                    setCopied(true);
                    window.setTimeout(() => setCopied(false), 2000);
                  }}
                  className="border border-slate-300 rounded-lg px-3 py-2 text-sm font-medium flex items-center justify-center gap-1.5"
                >
                  <Copy size={14} /> {copied ? 'Copiado' : 'Copiar'}
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    if (window.confirm('El enlace actual dejará de funcionar. Los DNI autorizados se mantienen.')) {
                      void run(() => publicIncidentService.rotateLink(unitId));
                    }
                  }}
                  className="border border-slate-300 rounded-lg px-3 py-2 text-sm font-medium flex items-center justify-center gap-1.5"
                >
                  <RefreshCw size={14} /> Renovar
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    if (window.confirm('El enlace dejará de aceptar casos. Puedes volver a activarlo después.')) {
                      void run(() => publicIncidentService.revokeLink(unitId));
                    }
                  }}
                  className="border border-red-200 text-red-700 rounded-lg px-3 py-2 text-sm font-medium"
                >
                  Desactivar
                </button>
              </div>

              <form
                className="grid grid-cols-1 md:grid-cols-[1fr_160px_auto] gap-2"
                onSubmit={(event) => {
                  event.preventDefault();
                  if (!personName.trim() || !personDni.trim()) return;
                  void run(async () => {
                    const next = await publicIncidentService.addPerson(unitId, personDni, personName.trim());
                    setPersonName('');
                    setPersonDni('');
                    return next;
                  });
                }}
              >
                <input
                  value={personName}
                  onChange={(event) => setPersonName(event.target.value)}
                  placeholder="Nombre de la persona autorizada"
                  className="border border-slate-300 rounded-lg px-3 py-2 text-sm"
                />
                <input
                  value={personDni}
                  onChange={(event) => setPersonDni(event.target.value)}
                  placeholder="DNI"
                  className="border border-slate-300 rounded-lg px-3 py-2 text-sm"
                />
                <button type="submit" disabled={busy} className="bg-slate-800 text-white rounded-lg px-3 py-2 text-sm font-medium flex items-center justify-center gap-1.5 disabled:opacity-60">
                  <UserPlus size={14} /> Autorizar
                </button>
              </form>

              {desk.people.length === 0 ? (
                <p className="text-sm text-slate-400">Todavía no hay DNI autorizados. Sin ellos el enlace no deja registrar casos.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="text-left text-xs uppercase text-slate-400">
                        <th className="py-1 font-medium">Nombre</th>
                        <th className="py-1 font-medium">DNI</th>
                        <th />
                      </tr>
                    </thead>
                    <tbody>
                      {desk.people.map((person) => (
                        <tr key={person.id} className="border-t border-slate-100">
                          <td className="py-2">{person.fullName}</td>
                          <td className="py-2 font-mono">{person.dni}</td>
                          <td className="py-2 text-right">
                            <button
                              type="button"
                              className="text-xs text-red-600"
                              onClick={() => void run(() => publicIncidentService.removePerson(unitId, person.id))}
                            >
                              Quitar
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </section>
      )}

      <section className="bg-white border border-slate-200 rounded-xl p-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h4 className="font-semibold text-slate-800">Reporte de casos</h4>
            <p className="text-sm text-slate-500 mt-1">Reclamos, incidencias, otros casos del formulario y requerimientos internos del periodo.</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" onClick={() => { setFrom(isoDaysAgo(30)); setTo(todayIso()); }} className="text-xs border border-slate-200 rounded-md px-2 py-1">30 días</button>
            <button type="button" onClick={() => { setFrom(isoDaysAgo(90)); setTo(todayIso()); }} className="text-xs border border-slate-200 rounded-md px-2 py-1">90 días</button>
            <button type="button" onClick={() => { setFrom(`${new Date().getFullYear()}-01-01`); setTo(todayIso()); }} className="text-xs border border-slate-200 rounded-md px-2 py-1">Este año</button>
            <input type="date" value={from} onChange={(event) => setFrom(event.target.value)} className="border border-slate-300 rounded-md px-2 py-1 text-sm" />
            <input type="date" value={to} onChange={(event) => setTo(event.target.value)} className="border border-slate-300 rounded-md px-2 py-1 text-sm" />
            <button type="button" onClick={exportCsv} disabled={visibleRows.length === 0} className="text-xs bg-slate-800 text-white rounded-md px-2 py-1 disabled:opacity-40">Exportar CSV</button>
          </div>
        </div>

        {reportLoading && <p className="text-sm text-slate-400 mt-4">Cargando reporte…</p>}
        {reportError && <p className="text-sm text-red-700 bg-red-50 border border-red-100 rounded-lg px-3 py-2 mt-4">{reportError}</p>}

        {!reportLoading && !reportError && (
          <>
            <div className="grid grid-cols-2 md:grid-cols-4 xl:grid-cols-7 gap-2 mt-4">
              {[
                ['Total', rows.length],
                ['Reclamos', summary.kinds.RECLAMO],
                ['Incidencias', summary.kinds.INCIDENCIA],
                ['Otros', summary.kinds.OTRO],
                ['Requerimientos', summary.kinds.REQUERIMIENTO],
                ['Abiertos +2 días', summary.openOverTwoDays],
                ['Días a cierre', summary.averageDays == null ? '—' : summary.averageDays.toFixed(1)],
              ].map(([label, value]) => (
                <div key={String(label)} className="rounded-lg bg-slate-50 border border-slate-100 px-3 py-2">
                  <p className="text-[10px] uppercase tracking-wide text-slate-400">{label}</p>
                  <p className="text-lg font-bold text-slate-800">{value}</p>
                </div>
              ))}
            </div>
            <p className="text-xs text-slate-400 mt-2">
              {summary.statuses.PENDING} pendientes · {summary.statuses.IN_PROGRESS} en proceso · {summary.statuses.RESOLVED} resueltos
              {rows.length >= 2000 ? ' · Se muestran los primeros 2000 casos del periodo.' : ''}
            </p>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mt-4">
              <div>
                <p className="text-xs font-semibold uppercase text-slate-400 mb-2">Por zona</p>
                {summary.zones.length === 0 ? <p className="text-sm text-slate-400">Sin casos en el periodo.</p> : (
                  <ul className="text-sm space-y-1">
                    {summary.zones.map(([zone, count]) => (
                      <li key={zone} className="flex justify-between gap-3 border-b border-slate-50 py-1">
                        <span className="truncate">{zone}</span>
                        <span className="font-medium tabular-nums">{count}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
              <div>
                <p className="text-xs font-semibold uppercase text-slate-400 mb-2">Por mes</p>
                {summary.months.length === 0 ? <p className="text-sm text-slate-400">Sin casos en el periodo.</p> : (
                  <ul className="text-sm space-y-1">
                    {summary.months.map(([month, count]) => (
                      <li key={month} className="flex justify-between gap-3 border-b border-slate-50 py-1">
                        <span>{month}</span>
                        <span className="font-medium tabular-nums">{count}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>

            <div className="flex flex-wrap gap-2 mt-4">
              <select value={kindFilter} onChange={(event) => setKindFilter(event.target.value)} className="border border-slate-300 rounded-md px-2 py-1 text-sm">
                <option value="ALL">Todos los tipos</option>
                <option value="RECLAMO">Reclamos</option>
                <option value="INCIDENCIA">Incidencias</option>
                <option value="OTRO">Otros</option>
                <option value="REQUERIMIENTO">Requerimientos</option>
              </select>
              <select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)} className="border border-slate-300 rounded-md px-2 py-1 text-sm">
                <option value="ALL">Todos los estados</option>
                <option value="PENDING">Pendientes</option>
                <option value="IN_PROGRESS">En proceso</option>
                <option value="RESOLVED">Resueltos</option>
              </select>
            </div>

            <div className="overflow-auto max-h-96 mt-3 border border-slate-100 rounded-lg">
              <table className="w-full text-xs">
                <thead className="bg-slate-50 text-slate-500 sticky top-0">
                  <tr>
                    <th className="text-left px-2 py-2 font-medium">Fecha</th>
                    <th className="text-left px-2 py-2 font-medium">Tipo</th>
                    <th className="text-left px-2 py-2 font-medium">Zona</th>
                    <th className="text-left px-2 py-2 font-medium">Caso</th>
                    <th className="text-left px-2 py-2 font-medium">Reporta</th>
                    {!hideDni && <th className="text-left px-2 py-2 font-medium">DNI</th>}
                    <th className="text-left px-2 py-2 font-medium">Estado</th>
                  </tr>
                </thead>
                <tbody>
                  {visibleRows.map((row) => (
                    <tr key={row.id} className="border-t border-slate-100 align-top">
                      <td className="px-2 py-2 whitespace-nowrap">{row.date}</td>
                      <td className="px-2 py-2 whitespace-nowrap">{requestCaseKindLabel(row.caseKind)}</td>
                      <td className="px-2 py-2">{row.zoneName || '—'}</td>
                      <td className="px-2 py-2 min-w-56">
                        <p className="font-medium text-slate-700">{row.title || row.description}</p>
                        {row.occurredAt && <p className="text-slate-400">Hecho: {formatRequestMoment(row.occurredAt)}</p>}
                      </td>
                      <td className="px-2 py-2">{row.reporterName || row.author}</td>
                      {!hideDni && <td className="px-2 py-2 font-mono">{row.reporterDni || '—'}</td>}
                      <td className="px-2 py-2 whitespace-nowrap">{STATUS_LABEL[row.status]}</td>
                    </tr>
                  ))}
                  {visibleRows.length === 0 && (
                    <tr>
                      <td colSpan={hideDni ? 6 : 7} className="px-2 py-6 text-center text-slate-400">No hay casos para este filtro.</td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </>
        )}
      </section>
    </div>
  );
};
