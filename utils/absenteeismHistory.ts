import type { PayrollAttendanceCoverage } from '../types';

/** Una falta reportada en Mattermost (`/falta`), con la cobertura que marcó el supervisor. */
export interface AbsenteeismIncident {
  unitId: string;
  incidentDate: string;
  hasCoverage: PayrollAttendanceCoverage;
}

export interface AbsenteeismMonthPoint {
  key: string;
  label: string;
  faltas: number;
  cubiertas: number;
  descubiertas: number;
  noAplica: number;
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
  unitIds: string[] | null = null
): AbsenteeismMonthPoint[] {
  const horizon = Math.max(1, months);
  const scoped = unitsInScope(units, clients, unitIds);
  const counts = new Map<string, { cubiertas: number; descubiertas: number; noAplica: number }>();

  incidents.forEach((incident) => {
    if (!scoped.has(incident.unitId)) return;
    const key = incident.incidentDate.slice(0, 7);
    if (!/^\d{4}-\d{2}$/.test(key)) return;
    const bucket = counts.get(key) || { cubiertas: 0, descubiertas: 0, noAplica: 0 };
    if (incident.hasCoverage === 'CON_COBERTURA') bucket.cubiertas += 1;
    else if (incident.hasCoverage === 'SIN_COBERTURA') bucket.descubiertas += 1;
    else bucket.noAplica += 1;
    counts.set(key, bucket);
  });

  const points: AbsenteeismMonthPoint[] = [];
  for (let offset = horizon - 1; offset >= 0; offset -= 1) {
    const cursor = new Date(today.getFullYear(), today.getMonth() - offset, 1);
    const key = `${cursor.getFullYear()}-${String(cursor.getMonth() + 1).padStart(2, '0')}`;
    const bucket = counts.get(key) || { cubiertas: 0, descubiertas: 0, noAplica: 0 };
    points.push({
      key,
      label: `${MONTH_LABELS[cursor.getMonth()]} ${String(cursor.getFullYear()).slice(2)}`,
      faltas: bucket.cubiertas + bucket.descubiertas + bucket.noAplica,
      cubiertas: bucket.cubiertas,
      descubiertas: bucket.descubiertas,
      noAplica: bucket.noAplica,
      cobertura: coverageRate(bucket.cubiertas, bucket.descubiertas),
    });
  }
  return points;
}
