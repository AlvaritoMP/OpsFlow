import type { PayrollAttendanceCoverage } from '../types';

/** Una falta reportada en Mattermost (`/falta`), con la cobertura que marcó el supervisor. */
export interface AbsenteeismIncident {
  unitId: string;
  incidentDate: string;
  hasCoverage: PayrollAttendanceCoverage;
}

/** Una asignación de retén: cubre una falta en una unidad ese día. */
export interface AbsenteeismRetenUse {
  unitId: string;
  assignmentDate: string;
}

export interface AbsenteeismMonthPoint {
  key: string;
  label: string;
  faltas: number;
  cubiertas: number;
  descubiertas: number;
  noAplica: number;
  /** Cubiertas que aportó el retén y que Mattermost no tenía ya como cubiertas. */
  porReten: number;
  /** Cubiertas / (cubiertas + descubiertas). Null si ese mes no hubo faltas con cobertura aplicable. */
  cobertura: number | null;
}

interface ScopeUnit {
  id: string;
  clientName?: string | null;
}

const MONTH_LABELS = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];
const UNASSIGNED_CLIENT = 'Sin cliente';

function clientLabel(name?: string | null): string {
  const trimmed = name?.trim();
  return trimmed || UNASSIGNED_CLIENT;
}

function isoDate(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/** Primer día del mes más antiguo y último día del mes en curso. */
export function absenteeismHistoryRange(today = new Date(), months = 12): { from: string; to: string } {
  const horizon = Math.max(1, months);
  const start = new Date(today.getFullYear(), today.getMonth() - (horizon - 1), 1);
  const end = new Date(today.getFullYear(), today.getMonth() + 1, 0);
  return { from: isoDate(start), to: isoDate(end) };
}

function coverageRate(cubiertas: number, descubiertas: number): number | null {
  const base = cubiertas + descubiertas;
  if (base <= 0) return null;
  return (cubiertas / base) * 100;
}

interface DayCoverage {
  cubiertas: number;
  descubiertas: number;
  noAplica: number;
  retenes: number;
}

function emptyDay(): DayCoverage {
  return { cubiertas: 0, descubiertas: 0, noAplica: 0, retenes: 0 };
}

function monthOf(value: string): string | null {
  const key = value.slice(0, 7);
  return /^\d{4}-\d{2}$/.test(key) ? key : null;
}

/**
 * Une Mattermost y retenes de una unidad en un día.
 * El retén confirma una cubierta ya marcada, corrige una descubierta y,
 * si sobra, agrega la falta cubierta que Mattermost no registró.
 */
function mergeDay(day: DayCoverage): { cubiertas: number; descubiertas: number; noAplica: number; porReten: number } {
  let retenes = day.retenes;
  const confirmed = Math.min(retenes, day.cubiertas);
  retenes -= confirmed;
  const corrected = Math.min(retenes, day.descubiertas);
  retenes -= corrected;
  return {
    cubiertas: day.cubiertas + corrected + retenes,
    descubiertas: day.descubiertas - corrected,
    noAplica: day.noAplica,
    porReten: corrected + retenes,
  };
}

function unitsInScope(units: ScopeUnit[], clients: string[] | null, unitIds: string[] | null): Set<string> {
  const allowedClients = clients == null ? null : new Set(clients);
  const allowedUnits = unitIds == null ? null : new Set(unitIds);
  const ids = new Set<string>();
  units.forEach((unit) => {
    if (allowedUnits && !allowedUnits.has(unit.id)) return;
    if (allowedClients && !allowedClients.has(clientLabel(unit.clientName))) return;
    ids.add(unit.id);
  });
  return ids;
}

export function computeAbsenteeismHistory(
  incidents: AbsenteeismIncident[],
  units: ScopeUnit[],
  clients: string[] | null,
  today = new Date(),
  months = 12,
  unitIds: string[] | null = null,
  retenUses: AbsenteeismRetenUse[] = []
): AbsenteeismMonthPoint[] {
  const horizon = Math.max(1, months);
  const scoped = unitsInScope(units, clients, unitIds);
  const days = new Map<string, DayCoverage>();

  const dayOf = (unitId: string, date: string, month: string): DayCoverage => {
    const id = `${month}|${unitId}|${date.slice(0, 10)}`;
    const current = days.get(id);
    if (current) return current;
    const created = emptyDay();
    days.set(id, created);
    return created;
  };

  incidents.forEach((incident) => {
    if (!scoped.has(incident.unitId)) return;
    const month = monthOf(incident.incidentDate);
    if (!month) return;
    const day = dayOf(incident.unitId, incident.incidentDate, month);
    if (incident.hasCoverage === 'CON_COBERTURA') day.cubiertas += 1;
    else if (incident.hasCoverage === 'SIN_COBERTURA') day.descubiertas += 1;
    else day.noAplica += 1;
  });

  retenUses.forEach((use) => {
    if (!scoped.has(use.unitId)) return;
    const month = monthOf(use.assignmentDate);
    if (!month) return;
    dayOf(use.unitId, use.assignmentDate, month).retenes += 1;
  });

  const counts = new Map<string, { cubiertas: number; descubiertas: number; noAplica: number; porReten: number }>();
  days.forEach((day, id) => {
    const month = id.slice(0, 7);
    const merged = mergeDay(day);
    const bucket = counts.get(month) || { cubiertas: 0, descubiertas: 0, noAplica: 0, porReten: 0 };
    bucket.cubiertas += merged.cubiertas;
    bucket.descubiertas += merged.descubiertas;
    bucket.noAplica += merged.noAplica;
    bucket.porReten += merged.porReten;
    counts.set(month, bucket);
  });

  const points: AbsenteeismMonthPoint[] = [];
  for (let offset = horizon - 1; offset >= 0; offset -= 1) {
    const cursor = new Date(today.getFullYear(), today.getMonth() - offset, 1);
    const key = `${cursor.getFullYear()}-${String(cursor.getMonth() + 1).padStart(2, '0')}`;
    const bucket = counts.get(key) || { cubiertas: 0, descubiertas: 0, noAplica: 0, porReten: 0 };
    points.push({
      key,
      label: `${MONTH_LABELS[cursor.getMonth()]} ${String(cursor.getFullYear()).slice(2)}`,
      faltas: bucket.cubiertas + bucket.descubiertas + bucket.noAplica,
      cubiertas: bucket.cubiertas,
      descubiertas: bucket.descubiertas,
      noAplica: bucket.noAplica,
      porReten: bucket.porReten,
      cobertura: coverageRate(bucket.cubiertas, bucket.descubiertas),
    });
  }
  return points;
}
