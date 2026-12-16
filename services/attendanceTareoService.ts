import { supabase } from './supabase';
import { Resource, Unit, ResourceType } from '../types';
import {
  attendanceReportService,
  AttendanceRowWithImportMeta,
  effectiveAttendanceDate,
  filterRowsMatchedActivePersonnel,
  isAttendancePresentForTareo,
  isPersonnelActiveForUnitView,
} from './attendanceReportService';
import { excelService } from './excelService';
import { vacationService } from './vacationService';
import { novedadComesFromSia } from './siaTareoParser';

/** Columnas del Tareo (paso 2) — no son las claves de novedades. */
export type TareoPayrollField =
  | 'turnos_tm'
  | 'turnos_tt'
  | 'turnos_tn'
  | 'vacaciones'
  | 'faltas'
  | 'descanso_medico'
  | 'licencia_sin_goce'
  | 'licencia_con_goce'
  | 'licencia_maternidad'
  | 'lgc_fallecimiento'
  | 'bono_nocturno'
  | 'descansos_dom_feriado'
  | 'he_d_25'
  | 'he_d_35'
  | 'he_n_25'
  | 'he_n_35'
  | 'ht'
  | 'none';

export type TareoValueKind = 'day' | 'hours' | 'none';

export interface AttendanceTareoKey {
  id: string;
  code: string;
  name: string;
  icon: string;
  color: string;
  valueKind: TareoValueKind;
  /** Valor del icono (típicamente 1 día). */
  valueAmount: number;
  countsAsPresentismo: boolean;
  /** Columna del Tareo (paso 2) donde se acumula. */
  payrollField: TareoPayrollField;
  sortOrder: number;
  isActive: boolean;
  isSystem: boolean;
}

/** Una fila = un día; hasta una clave de días y una o varias de horas. */
export interface TareoHourLine {
  keyId: string;
  hours: number;
}

export interface AttendanceTareoNovedad {
  id: string;
  unitId: string;
  resourceId: string;
  day: string;
  dayKeyId: string | null;
  hoursKeyId: string | null;
  hoursValue: number | null;
  /** Si tiene filas, son todas las horas del día. hoursKeyId queda con la primera. */
  hourLines: TareoHourLine[] | null;
  comment: string | null;
  source: 'manual' | 'suggested' | 'sia';
  updatedBy: string | null;
  dayKey?: AttendanceTareoKey;
  hoursKey?: AttendanceTareoKey;
}

export interface TareoWorkerTotals {
  resourceId: string;
  presentismo: number;
  turnosTm: number;
  turnosTt: number;
  turnosTn: number;
  vacaciones: number;
  faltas: number;
  descansoMedico: number;
  licenciaSinGoce: number;
  licenciaConGoce: number;
  licenciaMaternidad: number;
  lgcFallecimiento: number;
  bonoNocturno: number;
  descansosDomFeriado: number;
  heD25: number;
  heD35: number;
  heN25: number;
  heN35: number;
  ht: number;
}

/** Compatibilidad con claves sembradas antes con nombres tipo "dot"/"palm". */
const LEGACY_ICON_TO_EMOJI: Record<string, string> = {
  dot: '✅',
  circle: '⚪',
  palm: '🏖️',
  cross: '🏥',
  x: '❌',
  file: '📄',
  'file-off': '📭',
  baby: '👶',
  heart: '🖤',
  clock: '⏰',
  moon: '🌙',
  zap: '⚡',
  'calendar-clock': '📅',
};

/** Resuelve el icono de una clave a emoji (igual que en la UI). */
export function resolveKeyEmoji(icon: string | null | undefined): string {
  const raw = (icon || '').trim();
  if (!raw) return '⬜';
  if (LEGACY_ICON_TO_EMOJI[raw]) return LEGACY_ICON_TO_EMOJI[raw];
  return raw;
}

/** Celda de matriz como en la app: emoji de día + emoji de horas con Nh, o "—". */
export function formatNovedadMatrixCell(
  dayKey: Pick<AttendanceTareoKey, 'icon'> | undefined | null,
  hoursKey: Pick<AttendanceTareoKey, 'icon'> | undefined | null,
  hoursValue: number | null | undefined,
  hourLines?: { icon: string; hours: number }[] | null
): string {
  const lines =
    hourLines && hourLines.length > 0
      ? hourLines
      : hoursKey
        ? [{ icon: hoursKey.icon, hours: hoursValue ?? 0 }]
        : [];
  if (!dayKey && lines.length === 0) return '—';
  const parts: string[] = [];
  if (dayKey) parts.push(resolveKeyEmoji(dayKey.icon));
  for (const line of lines) parts.push(`${resolveKeyEmoji(line.icon)}${line.hours}h`);
  // Una sola línea: Excel muestra emojis de forma fiable sin wrap de celda.
  return parts.join(' ');
}

export const TAREO_PAYROLL_FIELD_OPTIONS: { value: TareoPayrollField; label: string; unit: 'DIAS' | 'HORAS' | '-' }[] = [
  { value: 'turnos_tm', label: 'Turnos TM', unit: 'DIAS' },
  { value: 'turnos_tt', label: 'Turnos TT', unit: 'DIAS' },
  { value: 'turnos_tn', label: 'Turnos TN', unit: 'DIAS' },
  { value: 'vacaciones', label: 'Vacaciones V', unit: 'DIAS' },
  { value: 'faltas', label: 'Faltas F', unit: 'DIAS' },
  { value: 'descanso_medico', label: 'Descansos Médicos DM', unit: 'DIAS' },
  { value: 'licencia_sin_goce', label: 'Licencia sin Goce LSG', unit: 'DIAS' },
  { value: 'licencia_con_goce', label: 'Licencia con goce', unit: 'DIAS' },
  { value: 'licencia_maternidad', label: 'Licencia Maternidad/Paternidad LM', unit: 'DIAS' },
  { value: 'lgc_fallecimiento', label: 'LGC por fallecimiento', unit: 'DIAS' },
  { value: 'bono_nocturno', label: 'Bono nocturno', unit: 'HORAS' },
  { value: 'descansos_dom_feriado', label: 'Descansos Dom/feriados', unit: 'DIAS' },
  { value: 'he_d_25', label: 'HE D 25%', unit: 'HORAS' },
  { value: 'he_d_35', label: 'HE D 35%', unit: 'HORAS' },
  { value: 'he_n_25', label: 'HE N 25%', unit: 'HORAS' },
  { value: 'he_n_35', label: 'HE N 35%', unit: 'HORAS' },
  { value: 'ht', label: 'HT descansos/feriados', unit: 'HORAS' },
  { value: 'none', label: 'Sin columna de Tareo', unit: '-' },
];

export const TAREO_EXPORT_HEADERS = [
  'EMPRESA',
  'UNIDAD',
  'TIPO DE TAREO',
  'FECHA INGRESO',
  'FECHA DE CESE',
  'TIPO DOC.',
  'NRO DOC.',
  'APELLIDOS Y NOMBRES',
  'BONO NOCTURNO',
  'Presentismo Consolidado',
  'Turnos TM',
  'Turnos TT',
  'Turnos TN',
  'Descansos Domingos y Días no laborables',
  'Licencia Maternidad/Paternidad LM',
  'Vacaciones V',
  'Licencia sin Goce LSG',
  'HE D 25% Horas Extras Diurnas al 25%',
  'HE D 35% Horas Extras Diurnas al 35%',
  'HE N 25% Horas Extras Nocturnas al 25%',
  'HE N 35% Horas Extras Nocturnas al 35%',
  'Faltas F',
  'Descansos Médicos DM',
  'Licencia con goce',
  'LGC por fallecimiento de familiar',
  'Total horas de trabajo en descansos o feriados HT',
] as const;

/**
 * DS y FER se sembraron con columna «none»: se ven en novedades y no entraban al tareo.
 * Si siguen así, cada día suma 1 en Descansos Domingos y Días no laborables.
 * Una columna distinta ya elegida se respeta.
 */
function payrollFieldForKey(code: string, valueKind: TareoValueKind, payrollField: TareoPayrollField): TareoPayrollField {
  if (
    payrollField === 'none' &&
    valueKind !== 'hours' &&
    (code === 'DS' || code === 'FER')
  ) {
    return 'descansos_dom_feriado';
  }
  return payrollField;
}

function mapKey(row: any): AttendanceTareoKey {
  const code = String(row.code || '');
  const valueKind = (row.value_kind || 'day') as TareoValueKind;
  const payrollField = payrollFieldForKey(code, valueKind, (row.payroll_field || 'none') as TareoPayrollField);
  return {
    id: row.id,
    code,
    name: row.name,
    icon: row.icon || 'circle',
    color: row.color || '#64748b',
    valueKind,
    valueAmount: Number(row.value_amount ?? 1),
    countsAsPresentismo: !!row.counts_as_presentismo,
    payrollField,
    sortOrder: Number(row.sort_order ?? 100),
    isActive: row.is_active !== false,
    isSystem: !!row.is_system,
  };
}

function mattermostOwnsCell(comment: string | null | undefined): boolean {
  return /\[mm:[^\]]+\]/i.test(comment || '');
}

function cellToken(resourceId: string, day: string): string {
  return `${resourceId}|${String(day || '').slice(0, 10)}`;
}

export interface ClearRangePlan {
  /** Celdas que se borran por completo. */
  clearIds: string[];
  /** Celdas con horas cargadas: se quita la clave del día y se dejan las horas. */
  stripDayIds: string[];
  keptMattermost: number;
  /** Novedades del informe SIA: no son marcas del Consolidado. */
  keptSia: number;
  keptOther: number;
}

/** Marca de asistencia que deja la importación: autocompletada o cargada a mano. */
function isImportedAttendanceMark(key: AttendanceTareoKey | undefined): boolean {
  if (!key) return false;
  return key.payrollField === 'turnos_tm' || key.payrollField === 'turnos_tt' || key.payrollField === 'turnos_tn';
}

function parseHourLines(raw: unknown): TareoHourLine[] | null {
  if (!Array.isArray(raw) || raw.length === 0) return null;
  const lines = raw
    .map((item) => {
      const row = item as { keyId?: string; key_id?: string; hours?: number | string };
      return {
        keyId: String(row?.keyId || row?.key_id || ''),
        hours: Number(row?.hours ?? 0),
      };
    })
    .filter((line) => line.keyId && Number.isFinite(line.hours) && line.hours >= 0);
  return lines.length ? lines : null;
}

/** Horas que suman en el tareo. Si hay varias claves, hour_lines manda. */
export function hourLinesOf(novedad: {
  hourLines?: TareoHourLine[] | null;
  hoursKeyId?: string | null;
  hoursValue?: number | null;
}): TareoHourLine[] {
  if (novedad.hourLines && novedad.hourLines.length > 0) return novedad.hourLines;
  if (novedad.hoursKeyId) return [{ keyId: novedad.hoursKeyId, hours: Number(novedad.hoursValue || 0) }];
  return [];
}

function mapNovedad(row: any, keyById?: Map<string, AttendanceTareoKey>): AttendanceTareoNovedad {
  const dayKeyId = (row.day_key_id as string) || null;
  const hoursKeyId = (row.hours_key_id as string) || null;
  const hourLines = parseHourLines(row.hour_lines);
  return {
    id: row.id,
    unitId: row.unit_id,
    resourceId: row.resource_id,
    day: row.day,
    dayKeyId,
    hoursKeyId,
    hoursValue: row.hours_value != null ? Number(row.hours_value) : null,
    hourLines,
    comment: row.comment ?? null,
    source: row.source === 'suggested' ? 'suggested' : row.source === 'sia' ? 'sia' : 'manual',
    updatedBy: row.updated_by ?? null,
    dayKey: dayKeyId ? keyById?.get(dayKeyId) : undefined,
    hoursKey: hoursKeyId ? keyById?.get(hoursKeyId) : undefined,
  };
}

function emptyTotals(resourceId: string): TareoWorkerTotals {
  return {
    resourceId,
    presentismo: 0,
    turnosTm: 0,
    turnosTt: 0,
    turnosTn: 0,
    vacaciones: 0,
    faltas: 0,
    descansoMedico: 0,
    licenciaSinGoce: 0,
    licenciaConGoce: 0,
    licenciaMaternidad: 0,
    lgcFallecimiento: 0,
    bonoNocturno: 0,
    descansosDomFeriado: 0,
    heD25: 0,
    heD35: 0,
    heN25: 0,
    heN35: 0,
    ht: 0,
  };
}

function addToPayrollField(totals: TareoWorkerTotals, field: TareoPayrollField, amount: number) {
  if (!amount) return;
  switch (field) {
    case 'turnos_tm':
      totals.turnosTm += amount;
      break;
    case 'turnos_tt':
      totals.turnosTt += amount;
      break;
    case 'turnos_tn':
      totals.turnosTn += amount;
      break;
    case 'vacaciones':
      totals.vacaciones += amount;
      break;
    case 'faltas':
      totals.faltas += amount;
      break;
    case 'descanso_medico':
      totals.descansoMedico += amount;
      break;
    case 'licencia_sin_goce':
      totals.licenciaSinGoce += amount;
      break;
    case 'licencia_con_goce':
      totals.licenciaConGoce += amount;
      break;
    case 'licencia_maternidad':
      totals.licenciaMaternidad += amount;
      break;
    case 'lgc_fallecimiento':
      totals.lgcFallecimiento += amount;
      break;
    case 'bono_nocturno':
      totals.bonoNocturno += amount;
      break;
    case 'descansos_dom_feriado':
      totals.descansosDomFeriado += amount;
      break;
    case 'he_d_25':
      totals.heD25 += amount;
      break;
    case 'he_d_35':
      totals.heD35 += amount;
      break;
    case 'he_n_25':
      totals.heN25 += amount;
      break;
    case 'he_n_35':
      totals.heN35 += amount;
      break;
    case 'ht':
      totals.ht += amount;
      break;
    default:
      break;
  }
}

function applyKeyToTotals(totals: TareoWorkerTotals, key: AttendanceTareoKey, hoursValue: number | null) {
  if (key.valueKind === 'hours') {
    addToPayrollField(totals, key.payrollField, Number(hoursValue || 0));
    return;
  }
  const amount = Number(key.valueAmount || 0);
  if (key.countsAsPresentismo) totals.presentismo += amount;
  addToPayrollField(totals, key.payrollField, amount);
}

export function activePersonnelSorted(unit: Unit): Resource[] {
  return (unit.resources || [])
    .filter((r) => isPersonnelActiveForUnitView(r))
    .sort((a, b) => (a.name || '').localeCompare(b.name || '', 'es', { sensitivity: 'base' }));
}

/** Activos del periodo y quien cesó dentro de él, para ver sus faltas y su cese. Los archivados no entran. */
export function personnelForTareoRange(
  unit: Unit,
  dateFrom: string,
  dateTo: string,
  novedades: { resourceId: string }[] = []
): Resource[] {
  const marked = new Set(novedades.map((row) => row.resourceId));
  return (unit.resources || [])
    .filter((resource) => {
      if (resource.type !== ResourceType.PERSONNEL) return false;
      if (resource.archived === true || resource.personnelStatus === 'archivado') return false;
      if (isPersonnelActiveForUnitView(resource)) return true;
      if (resource.personnelStatus !== 'cesado') return false;
      if (marked.has(resource.id)) return true;
      const start = (resource.startDate || '').slice(0, 10);
      const end = (resource.endDate || '').slice(0, 10);
      if (start && dateTo && start > dateTo) return false;
      return !end || end >= dateFrom;
    })
    .sort((a, b) => (a.name || '').localeCompare(b.name || '', 'es', { sensitivity: 'base' }));
}

export function eachDateInRange(dateFrom: string, dateTo: string): string[] {
  if (!dateFrom || !dateTo || dateFrom > dateTo) return [];
  const out: string[] = [];
  const cur = new Date(`${dateFrom}T12:00:00`);
  const end = new Date(`${dateTo}T12:00:00`);
  while (cur <= end) {
    out.push(cur.toISOString().slice(0, 10));
    cur.setDate(cur.getDate() + 1);
  }
  return out;
}

export function suggestOkKeyCodeForShift(assignedShift?: string): string {
  const s = (assignedShift || '').toLowerCase();
  if (s.includes('noc') || s.includes('night')) return 'OK_TN';
  if (s.includes('tar') || s.includes('aft') || s.includes('afternoon')) return 'OK_TT';
  return 'OK_TM';
}

function formatDateDdMmYyyy(iso?: string | null): string {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return '';
  const [y, m, d] = iso.split('-');
  return `${d}/${m}/${y}`;
}

export function totalsToExportRow(
  w: Resource,
  t: TareoWorkerTotals,
  meta: { empresa: string; unidad: string; tipoTareo: string }
): Record<string, string | number> {
  return {
    EMPRESA: meta.empresa,
    UNIDAD: meta.unidad,
    'TIPO DE TAREO': meta.tipoTareo,
    'FECHA INGRESO': formatDateDdMmYyyy(w.startDate),
    'FECHA DE CESE': formatDateDdMmYyyy(w.endDate),
    'TIPO DOC.': 'DNI',
    'NRO DOC.': w.dni || '',
    'APELLIDOS Y NOMBRES': w.name || '',
    'BONO NOCTURNO': t.bonoNocturno,
    'Presentismo Consolidado': t.presentismo,
    'Turnos TM': t.turnosTm,
    'Turnos TT': t.turnosTt,
    'Turnos TN': t.turnosTn,
    'Descansos Domingos y Días no laborables': t.descansosDomFeriado,
    'Licencia Maternidad/Paternidad LM': t.licenciaMaternidad,
    'Vacaciones V': t.vacaciones,
    'Licencia sin Goce LSG': t.licenciaSinGoce,
    'HE D 25% Horas Extras Diurnas al 25%': t.heD25,
    'HE D 35% Horas Extras Diurnas al 35%': t.heD35,
    'HE N 25% Horas Extras Nocturnas al 25%': t.heN25,
    'HE N 35% Horas Extras Nocturnas al 35%': t.heN35,
    'Faltas F': t.faltas,
    'Descansos Médicos DM': t.descansoMedico,
    'Licencia con goce': t.licenciaConGoce,
    'LGC por fallecimiento de familiar': t.lgcFallecimiento,
    'Total horas de trabajo en descansos o feriados HT': t.ht,
  };
}

async function listIncidentDays(unitId: string, dateFrom: string, dateTo: string): Promise<Set<string>> {
  const days = new Set<string>();
  const pageSize = 1000;
  for (let from = 0; ; from += pageSize) {
    const { data, error } = await supabase
      .from('payroll_attendance_incidents')
      .select('employee_id, incident_date')
      .eq('unit_id', unitId)
      .gte('incident_date', dateFrom)
      .lte('incident_date', dateTo)
      .range(from, from + pageSize - 1);
    if (error) throw error;
    const rows = data || [];
    for (const row of rows) {
      const employeeId = String((row as { employee_id?: string }).employee_id || '');
      const day = String((row as { incident_date?: string }).incident_date || '').slice(0, 10);
      if (employeeId && day) days.add(cellToken(employeeId, day));
    }
    if (rows.length < pageSize) break;
  }
  return days;
}

export const attendanceTareoService = {
  async listKeys(includeInactive = false): Promise<AttendanceTareoKey[]> {
    let q = supabase
      .from('attendance_tareo_keys')
      .select('id, code, name, icon, color, value_kind, value_amount, counts_as_presentismo, payroll_field, sort_order, is_active, is_system')
      .order('sort_order', { ascending: true });
    if (!includeInactive) q = q.eq('is_active', true);
    const { data, error } = await q;
    if (error) throw error;
    return ((data || []) as any[]).map(mapKey);
  },

  async createKey(input: {
    code: string;
    name: string;
    icon?: string;
    color?: string;
    valueKind?: TareoValueKind;
    valueAmount?: number;
    countsAsPresentismo?: boolean;
    payrollField?: TareoPayrollField;
    sortOrder?: number;
  }): Promise<AttendanceTareoKey> {
    const code = input.code.trim().toUpperCase().replace(/\s+/g, '_');
    const { data, error } = await supabase
      .from('attendance_tareo_keys')
      .insert({
        code,
        name: input.name.trim(),
        icon: input.icon || 'circle',
        color: input.color || '#64748b',
        value_kind: input.valueKind || 'day',
        value_amount: input.valueAmount ?? 1,
        counts_as_presentismo: !!input.countsAsPresentismo,
        payroll_field: input.payrollField || 'none',
        sort_order: input.sortOrder ?? 200,
        is_active: true,
        is_system: false,
        updated_at: new Date().toISOString(),
      })
      .select('*')
      .single();
    if (error) throw error;
    return mapKey(data as any);
  },

  async updateKey(
    id: string,
    patch: Partial<{
      name: string;
      icon: string;
      color: string;
      valueKind: TareoValueKind;
      valueAmount: number;
      countsAsPresentismo: boolean;
      payrollField: TareoPayrollField;
      sortOrder: number;
      isActive: boolean;
    }>
  ): Promise<AttendanceTareoKey> {
    const row: Record<string, unknown> = { updated_at: new Date().toISOString() };
    if (patch.name !== undefined) row.name = patch.name.trim();
    if (patch.icon !== undefined) row.icon = patch.icon;
    if (patch.color !== undefined) row.color = patch.color;
    if (patch.valueKind !== undefined) row.value_kind = patch.valueKind;
    if (patch.valueAmount !== undefined) row.value_amount = patch.valueAmount;
    if (patch.countsAsPresentismo !== undefined) row.counts_as_presentismo = patch.countsAsPresentismo;
    if (patch.payrollField !== undefined) row.payroll_field = patch.payrollField;
    if (patch.sortOrder !== undefined) row.sort_order = patch.sortOrder;
    if (patch.isActive !== undefined) row.is_active = patch.isActive;

    const { data, error } = await supabase
      .from('attendance_tareo_keys')
      .update(row)
      .eq('id', id)
      .select('*')
      .single();
    if (error) throw error;
    return mapKey(data as any);
  },

  async deleteKey(id: string): Promise<void> {
    const { data: existing, error: readErr } = await supabase
      .from('attendance_tareo_keys')
      .select('is_system')
      .eq('id', id)
      .single();
    if (readErr) throw readErr;
    if ((existing as { is_system?: boolean } | null)?.is_system) {
      throw new Error('Las claves de sistema no se eliminan; desactívalas si no las usas.');
    }
    const { error } = await supabase.from('attendance_tareo_keys').delete().eq('id', id);
    if (error) throw error;
  },

  async listNovedades(unitId: string, dateFrom: string, dateTo: string): Promise<AttendanceTareoNovedad[]> {
    const keys = await this.listKeys(true);
    const keyById = new Map<string, AttendanceTareoKey>(keys.map((k) => [k.id, k]));
    const select =
      'id, unit_id, resource_id, day, day_key_id, hours_key_id, hours_value, hour_lines, comment, source, updated_by';
    const first = await supabase
      .from('attendance_tareo_novedades')
      .select(select)
      .eq('unit_id', unitId)
      .gte('day', dateFrom)
      .lte('day', dateTo)
      .order('day', { ascending: true });
    let data = first.data;
    let error = first.error;
    if (error && /hour_lines/i.test(`${error.message || ''}`)) {
      const retry = await supabase
        .from('attendance_tareo_novedades')
        .select('id, unit_id, resource_id, day, day_key_id, hours_key_id, hours_value, comment, source, updated_by')
        .eq('unit_id', unitId)
        .gte('day', dateFrom)
        .lte('day', dateTo)
        .order('day', { ascending: true });
      data = retry.data;
      error = retry.error;
    }
    if (error) throw error;
    return ((data || []) as any[]).map((r) => mapNovedad(r, keyById));
  },

  async upsertNovedad(input: {
    unitId: string;
    resourceId: string;
    day: string;
    dayKeyId?: string | null;
    hoursKeyId?: string | null;
    hoursValue?: number | null;
    hourLines?: TareoHourLine[] | null;
    comment?: string | null;
    source?: 'manual' | 'suggested' | 'sia';
    updatedBy?: string | null;
  }): Promise<AttendanceTareoNovedad> {
    const dayKeyId = input.dayKeyId || null;
    const passedLines = Array.isArray(input.hourLines)
      ? input.hourLines.filter((line) => line.keyId && Number.isFinite(line.hours) && line.hours >= 0)
      : null;
    const hoursKeyId = passedLines ? passedLines[0]?.keyId || null : input.hoursKeyId || null;
    const hoursValue = passedLines
      ? passedLines[0]
        ? passedLines[0].hours
        : null
      : hoursKeyId != null
        ? (input.hoursValue ?? 0)
        : null;
    const hourLines = passedLines && passedLines.length > 1 ? passedLines : null;

    if (!dayKeyId && !hoursKeyId) {
      await this.clearNovedad(input.unitId, input.resourceId, input.day);
      return {
        id: '',
        unitId: input.unitId,
        resourceId: input.resourceId,
        day: input.day,
        dayKeyId: null,
        hoursKeyId: null,
        hoursValue: null,
        hourLines: null,
        comment: null,
        source: 'manual',
        updatedBy: null,
      };
    }

    const payload = {
      unit_id: input.unitId,
      resource_id: input.resourceId,
      day: input.day,
      day_key_id: dayKeyId,
      hours_key_id: hoursKeyId,
      hours_value: hoursValue,
      hour_lines: hourLines,
      comment: input.comment?.trim() || null,
      source: input.source || 'manual',
      updated_by: input.updatedBy || null,
      updated_at: new Date().toISOString(),
    };
    const { data, error } = await supabase
      .from('attendance_tareo_novedades')
      .upsert(payload, { onConflict: 'unit_id,resource_id,day' })
      .select('*')
      .single();
    if (error) throw error;
    const keys = await this.listKeys(true);
    const keyById = new Map<string, AttendanceTareoKey>(keys.map((k) => [k.id, k]));
    return mapNovedad(data as any, keyById);
  },

  async clearNovedad(unitId: string, resourceId: string, day: string): Promise<void> {
    const { error } = await supabase
      .from('attendance_tareo_novedades')
      .delete()
      .eq('unit_id', unitId)
      .eq('resource_id', resourceId)
      .eq('day', day);
    if (error) throw error;
  },

  /**
   * Quita, en el rango, las marcas de asistencia que salieron de la importación
   * (autocompletar o carga a mano). Un día reportado en Mattermost no se borra.
   * Vacaciones y el resto de novedades quedan igual.
   */
  async planClearRange(unitId: string, dateFrom: string, dateTo: string): Promise<ClearRangePlan> {
    const [novedades, incidentDays] = await Promise.all([
      this.listNovedades(unitId, dateFrom, dateTo),
      listIncidentDays(unitId, dateFrom, dateTo),
    ]);

    const plan: ClearRangePlan = { clearIds: [], stripDayIds: [], keptMattermost: 0, keptSia: 0, keptOther: 0 };
    for (const novedad of novedades) {
      if (!novedad.id || (!novedad.dayKeyId && !novedad.hoursKeyId)) continue;
      const token = cellToken(novedad.resourceId, novedad.day);
      if (novedad.source !== 'manual' && novedadComesFromSia(novedad.source, novedad.comment)) {
        plan.keptSia += 1;
        continue;
      }
      if (mattermostOwnsCell(novedad.comment) || incidentDays.has(token)) {
        plan.keptMattermost += 1;
        continue;
      }
      if (!isImportedAttendanceMark(novedad.dayKey)) {
        plan.keptOther += 1;
        continue;
      }
      if (novedad.hoursKeyId) plan.stripDayIds.push(novedad.id);
      else plan.clearIds.push(novedad.id);
    }
    return plan;
  },

  async applyClearRange(unitId: string, dateFrom: string, dateTo: string, plan: ClearRangePlan): Promise<void> {
    const chunkSize = 100;
    for (let i = 0; i < plan.clearIds.length; i += chunkSize) {
      const ids = plan.clearIds.slice(i, i + chunkSize);
      const { error } = await supabase.from('attendance_tareo_novedades').delete().in('id', ids);
      if (error) throw error;
    }
    for (let i = 0; i < plan.stripDayIds.length; i += chunkSize) {
      const ids = plan.stripDayIds.slice(i, i + chunkSize);
      const { error } = await supabase
        .from('attendance_tareo_novedades')
        .update({ day_key_id: null, comment: null, updated_at: new Date().toISOString() })
        .in('id', ids);
      if (error) throw error;
    }
    await attendanceReportService.deleteOrphanMarks(unitId, dateFrom, dateTo);
  },

  async suggestFromConsolidated(
    unit: Unit,
    dateFrom: string,
    dateTo: string,
    updatedBy?: string | null
  ): Promise<number> {
    const [keys, existing, history, papeletas, dayEntries] = await Promise.all([
      this.listKeys(false),
      this.listNovedades(unit.id, dateFrom, dateTo),
      attendanceReportService.getUnitAttendanceRowsWithMeta(unit.id, dateFrom, dateTo),
      vacationService.getPapeletas(undefined, unit.id, { from: dateFrom, to: dateTo }),
      vacationService.getDayEntries(undefined, unit.id, { from: dateFrom, to: dateTo }),
    ]);

    const keyByCode = new Map<string, AttendanceTareoKey>(keys.map((k) => [k.code, k]));
    const vacationKey = keyByCode.get('V');
    /** Celda ocupada = ya tiene novedad (clave de días y/o horas). El tareo cargado prevalece. */
    const occupiedCells = new Set(
      existing
        .filter((n) => !!(n.dayKeyId || n.hoursKeyId || n.hourLines?.length))
        .map((n) => `${n.resourceId}|${n.day}`)
    );

    const workers = new Map<string, Resource>(
      (unit.resources || []).filter((r) => r.type === ResourceType.PERSONNEL).map((r) => [r.id, r])
    );
    const activeIds = new Set(workers.keys());

    /** Vacaciones otorgadas: papeletas emitidas + días a cuenta no anulados. */
    const vacationDays = new Set<string>();
    for (const p of papeletas) {
      if (p.status === 'cancelled' || p.status === 'draft') continue;
      if (!activeIds.has(p.resourceId)) continue;
      for (const day of eachDateInRange(p.startDate, p.endDate)) {
        if (day < dateFrom || day > dateTo) continue;
        vacationDays.add(`${p.resourceId}|${day}`);
      }
    }
    for (const d of dayEntries) {
      if (d.status === 'cancelled') continue;
      if (!activeIds.has(d.resourceId)) continue;
      if (d.vacationDate < dateFrom || d.vacationDate > dateTo) continue;
      vacationDays.add(`${d.resourceId}|${d.vacationDate}`);
    }

    const matched = filterRowsMatchedActivePersonnel(unit, history) as AttendanceRowWithImportMeta[];
    const latestByWorkerDay = new Map<string, AttendanceRowWithImportMeta>();
    for (const r of matched) {
      if (!r.matched_resource_id || !r.import_id) continue;
      const d = effectiveAttendanceDate(r, r.import_report_date);
      if (d < dateFrom || d > dateTo) continue;
      const k = `${r.matched_resource_id}|${d}`;
      const prev = latestByWorkerDay.get(k);
      if (!prev || (r.uploaded_at || '').localeCompare(prev.uploaded_at || '') > 0) {
        latestByWorkerDay.set(k, r);
      }
    }

    const upsertSuggested = async (resourceId: string, day: string, dayKeyId: string) => {
      const cell = `${resourceId}|${day}`;
      // Nunca pisar tareo ya cargado: solo celdas vacías
      if (occupiedCells.has(cell)) return false;
      await this.upsertNovedad({
        unitId: unit.id,
        resourceId,
        day,
        dayKeyId,
        hoursKeyId: null,
        hoursValue: null,
        comment: null,
        source: 'suggested',
        updatedBy: updatedBy || null,
      });
      occupiedCells.add(cell);
      return true;
    };

    let created = 0;

    // 1) Vacaciones otorgadas tienen prioridad (solo celdas vacías)
    if (vacationKey) {
      for (const cell of vacationDays) {
        const [resourceId, day] = cell.split('|');
        if (await upsertSuggested(resourceId, day, vacationKey.id)) created += 1;
      }
    }

    // 2) Asistencia: marcación completa O al menos ingreso → OK del turno (solo vacías)
    for (const [cell, row] of latestByWorkerDay) {
      if (occupiedCells.has(cell)) continue;
      if (vacationDays.has(cell)) continue; // vacaciones ya se resolvieron arriba (o no hay clave V)
      if (!isAttendancePresentForTareo(row)) continue;
      const [resourceId, day] = cell.split('|');
      const worker = workers.get(resourceId);
      const code = suggestOkKeyCodeForShift(worker?.assignedShift);
      const key = keyByCode.get(code) || keyByCode.get('OK_TM');
      if (!key) continue;
      if (await upsertSuggested(resourceId, day, key.id)) created += 1;
    }

    return created;
  },

  aggregateTotals(
    workers: Resource[],
    novedades: AttendanceTareoNovedad[],
    keys: AttendanceTareoKey[]
  ): Map<string, TareoWorkerTotals> {
    const keyById = new Map(keys.map((k) => [k.id, k]));
    const map = new Map<string, TareoWorkerTotals>();
    for (const w of workers) map.set(w.id, emptyTotals(w.id));

    for (const n of novedades) {
      let totals = map.get(n.resourceId);
      if (!totals) {
        totals = emptyTotals(n.resourceId);
        map.set(n.resourceId, totals);
      }
      const dayKey = n.dayKey || (n.dayKeyId ? keyById.get(n.dayKeyId) : undefined);
      if (dayKey) applyKeyToTotals(totals, dayKey, null);
      for (const line of hourLinesOf(n)) {
        const hoursKey = keyById.get(line.keyId);
        if (hoursKey) applyKeyToTotals(totals, hoursKey, line.hours);
      }
    }
    return map;
  },

  async exportNominaTareo(options: {
    unit: Unit;
    dateFrom: string;
    dateTo: string;
    tipoTareo?: string;
    empresaOverride?: string;
  }): Promise<void> {
    const { unit, dateFrom, dateTo } = options;
    const tipoTareo = (options.tipoTareo || 'MENSUAL').trim() || 'MENSUAL';
    const empresa = (options.empresaOverride || unit.clientName || '').trim();

    const [keys, novedades] = await Promise.all([
      this.listKeys(true),
      this.listNovedades(unit.id, dateFrom, dateTo),
    ]);
    const workers = personnelForTareoRange(unit, dateFrom, dateTo, novedades);
    const totalsMap = this.aggregateTotals(workers, novedades, keys);

    const rows = workers.map((w) =>
      totalsToExportRow(w, totalsMap.get(w.id) || emptyTotals(w.id), {
        empresa,
        unidad: unit.name,
        tipoTareo,
      })
    );

    const safeUnit = (unit.name || 'unidad').replace(/[^\w\-]+/g, '_').slice(0, 40);
    await excelService.exportToExcel(rows, [...TAREO_EXPORT_HEADERS], {
      filename: `tareo_nomina_${safeUnit}_${dateFrom}_${dateTo}.xlsx`,
      sheetName: 'Tareo',
    });
  },

  /**
   * Exporta las novedades del período: Matriz (trabajador × día con emoticonos
   * + totales diarios por tipo de marca), Detalle y Leyenda.
   */
  async exportNovedades(options: {
    unit: Unit;
    dateFrom: string;
    dateTo: string;
  }): Promise<void> {
    const { unit, dateFrom, dateTo } = options;
    const [keys, novedades] = await Promise.all([
      this.listKeys(true),
      this.listNovedades(unit.id, dateFrom, dateTo),
    ]);
    const keyById = new Map<string, AttendanceTareoKey>(keys.map((k) => [k.id, k]));
    const workers = personnelForTareoRange(unit, dateFrom, dateTo, novedades);
    const dates = eachDateInRange(dateFrom, dateTo);
    const novedadMap = new Map<string, AttendanceTareoNovedad>(
      novedades.map((n) => [`${n.resourceId}|${n.day}`, n])
    );

    const formatDay = (iso: string) => {
      const m = iso.match(/^(\d{4})-(\d{2})-(\d{2})$/);
      return m ? `${m[3]}/${m[2]}/${m[1]}` : iso;
    };

    const detailHeaders = [
      'UNIDAD',
      'TRABAJADOR',
      'DNI',
      'FECHA',
      'CLAVE_DIAS',
      'NOMBRE_CLAVE_DIAS',
      'VALOR_DIAS',
      'CLAVE_HORAS',
      'NOMBRE_CLAVE_HORAS',
      'HORAS',
      'COMENTARIO',
      'ORIGEN',
    ];

    const detailRows = novedades
      .slice()
      .sort((a, b) => {
        const na = workers.find((w) => w.id === a.resourceId)?.name || '';
        const nb = workers.find((w) => w.id === b.resourceId)?.name || '';
        const byName = na.localeCompare(nb, 'es', { sensitivity: 'base' });
        if (byName !== 0) return byName;
        return a.day.localeCompare(b.day);
      })
      .filter((n) => n.dayKeyId || n.hoursKeyId)
      .map((n) => {
        const w = workers.find((r) => r.id === n.resourceId);
        const dayKey = n.dayKey || (n.dayKeyId ? keyById.get(n.dayKeyId) : undefined);
        const lines = hourLinesOf(n);
        const hoursLabel = lines
          .map((line) => {
            const key = keyById.get(line.keyId);
            return key ? `${key.code} ${line.hours}` : '';
          })
          .filter(Boolean)
          .join(' + ');
        const hoursNames = lines
          .map((line) => keyById.get(line.keyId)?.name || '')
          .filter(Boolean)
          .join(' + ');
        return {
          UNIDAD: unit.name,
          TRABAJADOR: w?.name || '',
          DNI: w?.dni || '',
          FECHA: formatDay(n.day),
          CLAVE_DIAS: dayKey?.code || '',
          NOMBRE_CLAVE_DIAS: dayKey?.name || '',
          VALOR_DIAS: dayKey ? dayKey.valueAmount : '',
          CLAVE_HORAS: lines.map((line) => keyById.get(line.keyId)?.code || '').filter(Boolean).join(' + '),
          NOMBRE_CLAVE_HORAS: hoursNames,
          HORAS: hoursLabel,
          COMENTARIO: n.comment || '',
          ORIGEN:
            n.source === 'sia' ? 'SIA' : n.source === 'suggested' ? 'Sugerido' : 'Manual',
        };
      });

    const matrixHeaders = ['TRABAJADOR', 'DNI', ...dates.map(formatDay)];
    const workerRows = workers.map((w) => {
      const row: Record<string, string | number> = {
        TRABAJADOR: w.name || '',
        DNI: w.dni || '',
      };
      for (const day of dates) {
        const n = novedadMap.get(`${w.id}|${day}`);
        const dayKey = n?.dayKeyId ? keyById.get(n.dayKeyId) : undefined;
        const lineIcons = hourLinesOf(n || {}).map((line) => {
          const key = keyById.get(line.keyId);
          return key ? { icon: key.icon, hours: line.hours } : null;
        }).filter((line): line is { icon: string; hours: number } => !!line);
        row[formatDay(day)] = formatNovedadMatrixCell(dayKey, null, null, lineIcons);
      }
      return row;
    });

    // Claves que aparecen en el cuadro (mismo orden que la leyenda).
    const usedKeyIds = new Set<string>();
    for (const n of novedades) {
      if (n.dayKeyId) usedKeyIds.add(n.dayKeyId);
      for (const line of hourLinesOf(n)) usedKeyIds.add(line.keyId);
    }
    const keysForTotals = keys
      .filter((k) => k.isActive && usedKeyIds.has(k.id))
      .sort((a, b) => a.sortOrder - b.sortOrder || a.code.localeCompare(b.code, 'es'));

    const totalRows = keysForTotals.map((k) => {
      const isHours = k.valueKind === 'hours';
      const row: Record<string, string | number> = {
        TRABAJADOR: `${resolveKeyEmoji(k.icon)} ${k.name}`,
        DNI: isHours ? 'Σ horas' : 'Total',
      };
      for (const day of dates) {
        let total = 0;
        for (const w of workers) {
          const n = novedadMap.get(`${w.id}|${day}`);
          if (!n) continue;
          if (n.dayKeyId === k.id) total += 1;
          for (const line of hourLinesOf(n)) {
            if (line.keyId === k.id) total += isHours ? Number(line.hours) : 1;
          }
        }
        // Vacío si no hay esa marca ese día (más legible en el cuadro).
        row[formatDay(day)] = total > 0 ? total : '';
      }
      return row;
    });

    const matrixRows =
      totalRows.length > 0
        ? [
            ...workerRows,
            (() => {
              const sep: Record<string, string | number> = {
                TRABAJADOR: '— TOTALES POR MARCA —',
                DNI: '',
              };
              for (const day of dates) sep[formatDay(day)] = '';
              return sep;
            })(),
            ...totalRows,
          ]
        : workerRows;

    const legendHeaders = ['CODIGO', 'NOMBRE', 'EMOJI', 'TIPO', 'VALOR', 'COLUMNA_TAREO', 'PRESENTISMO'];
    const legendRows = keys
      .filter((k) => k.isActive)
      .map((k) => ({
        CODIGO: k.code,
        NOMBRE: k.name,
        EMOJI: resolveKeyEmoji(k.icon),
        TIPO: k.valueKind === 'hours' ? 'Horas' : k.valueKind === 'day' ? 'Días' : 'Marca',
        VALOR: k.valueKind === 'hours' ? '' : k.valueAmount,
        COLUMNA_TAREO: k.payrollField,
        PRESENTISMO: k.countsAsPresentismo ? 'Sí' : 'No',
      }));

    const safeUnit = (unit.name || 'unidad').replace(/[^\w\-]+/g, '_').slice(0, 40);
    await excelService.exportMultipleSheets(
      [
        { name: 'Matriz', headers: matrixHeaders, data: matrixRows },
        { name: 'Detalle', headers: detailHeaders, data: detailRows },
        { name: 'Leyenda', headers: legendHeaders, data: legendRows },
      ],
      `novedades_tareo_${safeUnit}_${dateFrom}_${dateTo}.xlsx`
    );
  },
};
