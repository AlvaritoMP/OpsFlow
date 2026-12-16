import { supabase } from './supabase';
import { Resource, ResourceType, Unit } from '../types';
import { normalizeDocumentNumber } from '../utils/documentNumber';
import { isPersonnelActiveForUnitView } from './attendanceReportService';
import {
  attendanceTareoService,
  AttendanceTareoKey,
  AttendanceTareoNovedad,
} from './attendanceTareoService';
import {
  compareSiaCodes,
  normalizeSiaCode,
  novedadComesFromSia,
  ParsedSiaTareoReport,
  siaCommentForCode,
  SiaTareoWorkerRow,
} from './siaTareoParser';

export const SIA_TAREO_MIGRATION = 'database/migrations/create_attendance_tareo_sia_codes.sql';

/**
 * overtime4: turno de 8 h más 4 h extra ya interpretadas (2 al 25% y 2 al 35%).
 * rest_double_12: lo mismo en feriado, más 8 h en HT. El turno decide si las extras son diurnas o nocturnas.
 * La entrada y la salida no calculan esas horas: solo confirman que la marca está completa.
 */
export type SiaHoursRule = 'overtime4' | 'rest_double_12';

export interface SiaCodeMapping {
  id: string;
  code: string;
  name: string;
  tareoKeyId: string | null;
  hoursKeyId: string | null;
  hoursAmount: number | null;
  hoursRule: SiaHoursRule | null;
  treatAsEmpty: boolean;
}

export interface SiaResolution {
  code: string;
  name: string;
  tareoKeyId: string | null;
  hoursKeyId: string | null;
  hoursAmount: number | null;
  hoursRule: SiaHoursRule | null;
  treatAsEmpty: boolean;
}

/**
 * El informe trae el código como número: 07 llega como 7 y 00 como 0.
 * Los 00 no tienen marca en SIA y no se traducen.
 * El 1 es falta. El 7 es cese.
 */
export const SIA_HOMOLOGATION: {
  code: string;
  name: string;
  dayKeyCode: string | null;
  hoursKeyCode: string | null;
  hoursAmount: number | null;
  hoursRule: SiaHoursRule | null;
  treatAsEmpty: boolean;
}[] = [
  { code: '0', name: 'Sin marca asignada', dayKeyCode: null, hoursKeyCode: null, hoursAmount: null, hoursRule: null, treatAsEmpty: true },
  { code: '7', name: '07 Cese', dayKeyCode: '7', hoursKeyCode: null, hoursAmount: null, hoursRule: null, treatAsEmpty: false },
  { code: '3', name: '03 Falta justificada', dayKeyCode: 'LSG', hoursKeyCode: null, hoursAmount: null, hoursRule: null, treatAsEmpty: false },
  { code: '67', name: '67 Descanso médico', dayKeyCode: 'DM', hoursKeyCode: null, hoursAmount: null, hoursRule: null, treatAsEmpty: false },
  { code: '113', name: '113 Falta cubierta por reten', dayKeyCode: 'F_RET', hoursKeyCode: null, hoursAmount: null, hoursRule: null, treatAsEmpty: false },
  { code: '2302', name: '2302 Asistencia TM, más 1 h extra aparte', dayKeyCode: 'OK_TM', hoursKeyCode: 'HE_D_25', hoursAmount: 1, hoursRule: null, treatAsEmpty: false },
  { code: '4', name: '4 Turno mañana de 8 horas', dayKeyCode: 'OK_TM', hoursKeyCode: null, hoursAmount: null, hoursRule: null, treatAsEmpty: false },
  { code: '11', name: '11 Descanso', dayKeyCode: 'DS', hoursKeyCode: null, hoursAmount: null, hoursRule: null, treatAsEmpty: false },
  { code: '77', name: '77 Vacaciones', dayKeyCode: 'V', hoursKeyCode: null, hoursAmount: null, hoursRule: null, treatAsEmpty: false },
  { code: '89', name: '89 Turno noche de 8 h más 4 h extra nocturna', dayKeyCode: 'OK_TN', hoursKeyCode: null, hoursAmount: null, hoursRule: 'overtime4', treatAsEmpty: false },
  { code: '90', name: '90 Turno mañana de 8 h más 4 h extra diurna', dayKeyCode: 'OK_TM', hoursKeyCode: null, hoursAmount: null, hoursRule: 'overtime4', treatAsEmpty: false },
  { code: '135', name: '135 Turno mañana de 8 h más 4 h extra en domingo o feriado', dayKeyCode: 'OK_TM', hoursKeyCode: null, hoursAmount: null, hoursRule: 'rest_double_12', treatAsEmpty: false },
  { code: '10', name: '010 Turno noche de 8 h más 4 h extra en descanso o feriado', dayKeyCode: 'OK_TN', hoursKeyCode: null, hoursAmount: null, hoursRule: 'rest_double_12', treatAsEmpty: false },
  { code: '85', name: '85 Trabajo en feriado, turno mañana', dayKeyCode: 'OK_TM', hoursKeyCode: 'HT', hoursAmount: 8, hoursRule: null, treatAsEmpty: false },
  { code: '87', name: '87 Trabajo en feriado, turno tarde', dayKeyCode: 'OK_TT', hoursKeyCode: 'HT', hoursAmount: 8, hoursRule: null, treatAsEmpty: false },
  { code: '88', name: '88 Trabajo en feriado, turno noche', dayKeyCode: 'OK_TN', hoursKeyCode: 'HT', hoursAmount: 8, hoursRule: null, treatAsEmpty: false },
  { code: '8', name: '08 Cambio de unidad', dayKeyCode: null, hoursKeyCode: null, hoursAmount: null, hoursRule: null, treatAsEmpty: false },
  { code: '6', name: '06 Cesado - sin ingreso', dayKeyCode: null, hoursKeyCode: null, hoursAmount: null, hoursRule: null, treatAsEmpty: false },
  { code: '13', name: '00013 Dobleteo TM-TT', dayKeyCode: null, hoursKeyCode: null, hoursAmount: null, hoursRule: null, treatAsEmpty: false },
  { code: '12', name: '00012 Dobleteo TN', dayKeyCode: null, hoursKeyCode: null, hoursAmount: null, hoursRule: null, treatAsEmpty: false },
  {
    code: '1',
    name: '01 Falta',
    dayKeyCode: 'F',
    hoursKeyCode: null,
    hoursAmount: null,
    hoursRule: null,
    treatAsEmpty: false,
  },
];

export interface SiaWorkerIssue {
  name: string;
  dni: string;
  reason: string;
}

export interface SiaImportPlan {
  writes: {
    resourceId: string;
    day: string;
    dayKeyId: string | null;
    hoursKeyId: string | null;
    hoursValue: number | null;
    hourLines: { keyId: string; hours: number }[] | null;
    comment: string;
  }[];
  clearIds: string[];
  stripDayIds: string[];
  skippedOccupied: number;
  unchanged: number;
  unresolvedCodes: { code: string; reason: string }[];
  matchedWorkers: number;
  unmatchedWorkers: SiaWorkerIssue[];
  ambiguousWorkers: SiaWorkerIssue[];
  /** Personas a las que no se les escribió el día: la ficha no sostiene la marca, o no dice el turno. */
  scheduleGaps: SiaWorkerIssue[];
}

export interface SiaImportResult extends SiaImportPlan {
  written: number;
  cleared: number;
  periodFrom: string;
  periodTo: string;
  stationLabel: string;
}

function mapMapping(row: {
  id: string;
  code: string;
  name?: string | null;
  tareo_key_id?: string | null;
  hours_key_id?: string | null;
  hours_amount?: number | string | null;
  hours_rule?: string | null;
  treat_as_empty?: boolean | null;
}): SiaCodeMapping {
  return {
    id: row.id,
    code: normalizeSiaCode(row.code),
    name: String(row.name || ''),
    tareoKeyId: row.tareo_key_id || null,
    hoursKeyId: row.hours_key_id || null,
    hoursAmount: row.hours_amount != null && row.hours_amount !== '' ? Number(row.hours_amount) : null,
    hoursRule: row.hours_rule === 'overtime4' || row.hours_rule === 'rest_double_12' ? row.hours_rule : null,
    treatAsEmpty: !!row.treat_as_empty,
  };
}

export function catalogHoursRule(code: string): SiaHoursRule | null {
  const item = SIA_HOMOLOGATION.find((row) => row.code === normalizeSiaCode(code));
  return item?.hoursRule ?? null;
}

export function homologatedResolutions(saved: SiaCodeMapping[], keys: AttendanceTareoKey[]): SiaResolution[] {
  const byCode = new Map<string, SiaResolution>(
    saved.map((row) => [
      row.code,
      {
        code: row.code,
        name: row.name,
        tareoKeyId: row.tareoKeyId,
        hoursKeyId: row.hoursKeyId,
        hoursAmount: row.hoursAmount,
        hoursRule: row.hoursRule,
        treatAsEmpty: row.treatAsEmpty,
      },
    ])
  );
  const keyByCode = new Map(keys.map((key) => [key.code, key]));
  for (const item of SIA_HOMOLOGATION) {
    const day = item.dayKeyCode ? keyByCode.get(item.dayKeyCode) : undefined;
    const hours = item.hoursKeyCode ? keyByCode.get(item.hoursKeyCode) : undefined;
    const preset: SiaResolution = {
      code: item.code,
      name: item.name,
      tareoKeyId: day && day.valueKind !== 'hours' ? day.id : null,
      hoursKeyId: hours && hours.valueKind === 'hours' ? hours.id : null,
      hoursAmount: hours && hours.valueKind === 'hours' ? item.hoursAmount : null,
      hoursRule: item.hoursRule,
      treatAsEmpty: item.treatAsEmpty,
    };
    const saved = byCode.get(item.code);
    if (!saved) {
      byCode.set(item.code, preset);
      continue;
    }
    const stillOpen = !saved.treatAsEmpty && !saved.tareoKeyId && !saved.hoursKeyId && !saved.hoursRule;
    if (stillOpen) {
      byCode.set(item.code, { ...preset, name: saved.name.trim() || preset.name });
    }
  }
  return [...byCode.values()];
}

export function migrationError(error: { message?: string; code?: string } | null | undefined): Error | null {
  const text = `${error?.message || ''} ${error?.code || ''}`;
  if (/hour_lines/i.test(text)) {
    return new Error('Hay que aplicar database/migrations/add_tareo_novedad_hour_lines.sql en Supabase.');
  }
  if (/hours_rule/i.test(text)) {
    return new Error('Hay que aplicar database/migrations/seed_attendance_tareo_sia_homologation.sql en Supabase.');
  }
  if (/attendance_tareo_sia_codes|42P01|schema cache/i.test(text) && /does not exist|schema cache|42P01|could not find/i.test(text)) {
    return new Error(`Hay que aplicar ${SIA_TAREO_MIGRATION} en Supabase antes de importar SIA.`);
  }
  if (/hours_key_id|hours_amount/i.test(text)) {
    return new Error('Hay que aplicar database/migrations/seed_attendance_tareo_sia_homologation.sql en Supabase.');
  }
  if (/attendance_tareo_novedades_source_check|source_check/i.test(text)) {
    return new Error(`Hay que aplicar ${SIA_TAREO_MIGRATION} en Supabase para registrar el origen SIA.`);
  }
  return null;
}

/** Clave estable para cruzar DNI. Solo rellena ceros a la izquierda en documentos de 7 u 8 dígitos. */
export function looseDocumentKey(dni: string | null | undefined): string {
  const normalized = normalizeDocumentNumber(dni);
  if (!normalized) return '';
  if (/^\d+$/.test(normalized)) {
    const significant = normalized.replace(/^0+/, '') || '0';
    if (significant.length >= 7 && significant.length <= 8) return `dni:${significant.padStart(8, '0')}`;
  }
  return `doc:${normalized}`;
}

function personnelOf(unit: Unit): Resource[] {
  return (unit.resources || []).filter((resource) => resource.type === ResourceType.PERSONNEL);
}

function pickResource(list: Resource[]): Resource | 'ambiguous' | null {
  if (list.length === 0) return null;
  const active = list.filter((resource) => isPersonnelActiveForUnitView(resource));
  const pool = active.length > 0 ? active : list;
  if (pool.length > 1) return 'ambiguous';
  return pool[0];
}

/** Hay una hora escrita. No se usa para medir la jornada: solo para saber si la marca está completa. */
function hasClock(value: string | null | undefined): boolean {
  const match = /^(\d{1,2}):(\d{2})/.exec(String(value || '').trim());
  if (!match) return false;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  return hours <= 23 && minutes <= 59;
}

function shiftCodeFromResource(resource: Resource | undefined): 'OK_TM' | 'OK_TT' | 'OK_TN' | null {
  const text = (resource?.assignedShift || '').toLowerCase();
  if (text.includes('noc') || text.includes('noche') || text.includes('night')) return 'OK_TN';
  if (text.includes('tar') || text.includes('aft')) return 'OK_TT';
  if (text.includes('mañ') || text.includes('manan') || text.includes('morning') || text.includes('día') || text.includes('dia')) {
    return 'OK_TM';
  }
  return null;
}

/** 4 h más allá de las 8 del turno: 2 al 25% y 2 al 35%. El turno dice si son diurnas o nocturnas. */
function extraHourParts(night: boolean): { code: string; hours: number }[] {
  return night
    ? [
        { code: 'HE_N_25', hours: 2 },
        { code: 'HE_N_35', hours: 2 },
      ]
    : [
        { code: 'HE_D_25', hours: 2 },
        { code: 'HE_D_35', hours: 2 },
      ];
}

function isSimpleFaltaKey(key: AttendanceTareoKey | undefined): boolean {
  return !!key && (key.code === 'F' || key.payrollField === 'faltas');
}

function isAttendanceKey(key: AttendanceTareoKey | undefined): boolean {
  return (
    !!key &&
    (key.code === 'OK_TM' ||
      key.code === 'OK_TT' ||
      key.code === 'OK_TN' ||
      key.payrollField === 'turnos_tm' ||
      key.payrollField === 'turnos_tt' ||
      key.payrollField === 'turnos_tn')
  );
}

function mattermostSimpleFalta(
  novedad: AttendanceTareoNovedad | undefined,
  keyById: Map<string, AttendanceTareoKey>
): boolean {
  if (!novedad || !/\[mm:[^\]]+\]/i.test(novedad.comment || '')) return false;
  const key = novedad.dayKey || (novedad.dayKeyId ? keyById.get(novedad.dayKeyId) : undefined);
  return isSimpleFaltaKey(key);
}

function hourLinesForRule(
  rule: SiaHoursRule,
  resource: Resource | undefined,
  keyByCode: Map<string, AttendanceTareoKey>,
  keyById: Map<string, AttendanceTareoKey>,
  chosenDayKeyId: string | null
): { unresolved?: string; gap?: string; dayKeyId: string | null; lines: { keyId: string; hours: number }[] } {
  let dayKeyId = chosenDayKeyId;
  if (!dayKeyId) {
    const shiftCode = shiftCodeFromResource(resource);
    const shiftKey = shiftCode ? keyByCode.get(shiftCode) : undefined;
    if (!shiftCode || !shiftKey || !shiftKey.isActive || shiftKey.valueKind === 'hours') {
      return {
        gap: shiftCode
          ? `Falta la clave ${shiftCode}.`
          : 'La ficha no dice el turno. Mañana, tarde y noche no se liquidan igual, y la entrada y la salida no eligen el turno.',
        dayKeyId: null,
        lines: [],
      };
    }
    dayKeyId = shiftKey.id;
  }

  const dayKey = keyById.get(dayKeyId);
  const night = dayKey?.code === 'OK_TN';
  const parts = rule === 'rest_double_12' ? [{ code: 'HT', hours: 8 }, ...extraHourParts(night)] : extraHourParts(night);
  const lines: { keyId: string; hours: number }[] = [];
  for (const part of parts) {
    const key = keyByCode.get(part.code);
    if (!key || !key.isActive || key.valueKind !== 'hours') {
      return { unresolved: `Falta la clave ${part.code}`, dayKeyId, lines: [] };
    }
    lines.push({ keyId: key.id, hours: part.hours });
  }
  return { dayKeyId, lines };
}

export function buildSiaImportPlan(
  unit: Unit,
  parsed: ParsedSiaTareoReport,
  resolutions: SiaResolution[],
  novedades: AttendanceTareoNovedad[],
  keys: AttendanceTareoKey[]
): SiaImportPlan {
  const resolutionByCode = new Map<string, SiaResolution>(
    resolutions.map((resolution) => [normalizeSiaCode(resolution.code), resolution])
  );
  const keyById = new Map<string, AttendanceTareoKey>(keys.map((key) => [key.id, key]));
  const keyByCode = new Map<string, AttendanceTareoKey>(keys.map((key) => [key.code, key]));
  const resourceById = new Map(personnelOf(unit).map((resource) => [resource.id, resource]));
  const novedadByCell = new Map<string, AttendanceTareoNovedad>();
  for (const novedad of novedades) {
    novedadByCell.set(`${novedad.resourceId}|${String(novedad.day).slice(0, 10)}`, novedad);
  }

  const resourcesByDoc = new Map<string, Resource[]>();
  for (const resource of personnelOf(unit)) {
    const key = looseDocumentKey(resource.dni);
    if (!key) continue;
    const list = resourcesByDoc.get(key) || [];
    list.push(resource);
    resourcesByDoc.set(key, list);
  }

  const fileGroups = new Map<string, SiaTareoWorkerRow[]>();
  const unmatchedWorkers: SiaWorkerIssue[] = [];
  const ambiguousWorkers: SiaWorkerIssue[] = [];
  const matchedRows: { row: SiaTareoWorkerRow; resourceId: string }[] = [];

  for (const row of parsed.workers) {
    const key = looseDocumentKey(row.dni);
    if (!key) {
      unmatchedWorkers.push({
        name: row.name || 'Sin nombre',
        dni: row.dni || '—',
        reason: 'Sin documento',
      });
      continue;
    }
    const group = fileGroups.get(key) || [];
    group.push(row);
    fileGroups.set(key, group);
  }

  for (const [key, group] of fileGroups) {
    if (group.length > 1) {
      for (const row of group) {
        ambiguousWorkers.push({
          name: row.name || 'Sin nombre',
          dni: row.dni || '—',
          reason: 'El documento está repetido en el archivo',
        });
      }
      continue;
    }
    const picked = pickResource(resourcesByDoc.get(key) || []);
    const row = group[0];
    if (picked === 'ambiguous') {
      ambiguousWorkers.push({
        name: row.name || 'Sin nombre',
        dni: row.dni || '—',
        reason: 'Hay más de un trabajador en la unidad con ese documento',
      });
      continue;
    }
    if (!picked) {
      unmatchedWorkers.push({
        name: row.name || 'Sin nombre',
        dni: row.dni || '—',
        reason: 'No está en el personal de esta unidad',
      });
      continue;
    }
    matchedRows.push({ row, resourceId: picked.id });
  }

  const unresolved = new Map<string, string>();
  const writes = new Map<string, SiaImportPlan['writes'][number]>();
  const clearIds: string[] = [];
  const stripDayIds: string[] = [];
  let skippedOccupied = 0;
  let unchanged = 0;

  const noteUnresolved = (code: string, reason: string) => {
    if (!unresolved.has(code)) unresolved.set(code, reason);
  };
  const scheduleGaps: SiaWorkerIssue[] = [];
  const gapSeen = new Set<string>();

  const linesMatch = (
    existing: AttendanceTareoNovedad | undefined,
    dayKeyId: string | null,
    lines: { keyId: string; hours: number }[]
  ) => {
    if (!existing || !novedadComesFromSia(existing.source, existing.comment)) return false;
    if ((existing.dayKeyId || null) !== dayKeyId) return false;
    const previous = existing.hourLines?.length
      ? existing.hourLines
      : existing.hoursKeyId
        ? [{ keyId: existing.hoursKeyId, hours: Number(existing.hoursValue || 0) }]
        : [];
    if (previous.length !== lines.length) return false;
    return previous.every(
      (line, index) => line.keyId === lines[index]?.keyId && Number(line.hours) === Number(lines[index]?.hours)
    );
  };

  for (const { row, resourceId } of matchedRows) {
    const resource = resourceById.get(resourceId);
    for (const mark of row.marks) {
      const code = normalizeSiaCode(mark.code);
      const resolution = resolutionByCode.get(code);
      const cell = `${resourceId}|${mark.day}`;
      const existing = novedadByCell.get(cell);
      const occupied = !!(existing && (existing.dayKeyId || existing.hoursKeyId || existing.hourLines?.length));

      if (
        !resolution ||
        (!resolution.treatAsEmpty && !resolution.tareoKeyId && !resolution.hoursKeyId && !resolution.hoursRule)
      ) {
        noteUnresolved(code, 'Sin clave de OpsFlow');
        continue;
      }
      if (resolution.treatAsEmpty) {
        if (
          existing?.id &&
          existing.source !== 'manual' &&
          novedadComesFromSia(existing.source, existing.comment) &&
          (existing.dayKeyId || existing.hoursKeyId || existing.hourLines?.length)
        ) {
          clearIds.push(existing.id);
        }
        continue;
      }

      let dayKey = resolution.tareoKeyId ? keyById.get(resolution.tareoKeyId) : undefined;
      let lines: { keyId: string; hours: number }[] = [];

      if (resolution.hoursRule === 'overtime4' || resolution.hoursRule === 'rest_double_12') {
        const built = hourLinesForRule(resolution.hoursRule, resource, keyByCode, keyById, resolution.tareoKeyId);
        if (built.unresolved) {
          noteUnresolved(code, built.unresolved);
          continue;
        }
        if (built.gap) {
          const gapKey = `${resourceId}|${code}`;
          if (!gapSeen.has(gapKey)) {
            gapSeen.add(gapKey);
            scheduleGaps.push({
              name: row.name || resource?.name || 'Sin nombre',
              dni: row.dni || resource?.dni || '—',
              reason: built.gap,
            });
          }
          continue;
        }
        dayKey = built.dayKeyId ? keyById.get(built.dayKeyId) : undefined;
        lines = built.lines;
      } else if (resolution.hoursKeyId) {
        const hoursKey = keyById.get(resolution.hoursKeyId);
        if (!hoursKey || !hoursKey.isActive || hoursKey.valueKind !== 'hours') {
          noteUnresolved(code, 'La clave de horas no está activa');
          continue;
        }
        if (resolution.hoursAmount == null || resolution.hoursAmount < 0) {
          noteUnresolved(code, 'Falta la cantidad de horas');
          continue;
        }
        lines = [{ keyId: hoursKey.id, hours: Number(resolution.hoursAmount) }];
      }

      if (resolution.tareoKeyId && resolution.hoursRule !== 'rest_double_12') {
        if (!dayKey || !dayKey.isActive || dayKey.valueKind === 'hours') {
          noteUnresolved(code, 'La clave del día no está activa');
          continue;
        }
      }
      if (dayKey && (dayKey.valueKind === 'hours' || !dayKey.isActive)) {
        noteUnresolved(code, 'La clave del día no está activa');
        continue;
      }
      if (!dayKey && lines.length === 0) {
        noteUnresolved(code, 'Sin clave de OpsFlow');
        continue;
      }
      const workedShift = dayKey?.code === 'OK_TM' || dayKey?.code === 'OK_TT' || dayKey?.code === 'OK_TN';
      if ((workedShift || lines.length > 0) && (!hasClock(resource?.entryTime) || !hasClock(resource?.exitTime))) {
        const gapKey = `${resourceId}|horario`;
        if (!gapSeen.has(gapKey)) {
          gapSeen.add(gapKey);
          scheduleGaps.push({
            name: row.name || resource?.name || 'Sin nombre',
            dni: row.dni || resource?.dni || '—',
            reason:
              'La ficha no tiene entrada y salida. Esas horas solo confirman que la marca está completa; no calculan el tiempo. Sin las dos, los turnos trabajados de este informe no se escriben.',
          });
        }
        continue;
      }
      const mmFalta = mattermostSimpleFalta(existing, keyById);
      const siaReplacesFalta = !!dayKey && !isSimpleFaltaKey(dayKey) && !isAttendanceKey(dayKey);
      if (occupied && existing && existing.source === 'manual' && !(mmFalta && siaReplacesFalta)) {
        skippedOccupied += 1;
        continue;
      }
      const first = lines[0];
      if (linesMatch(existing, dayKey?.id ?? null, lines)) {
        unchanged += 1;
        continue;
      }
      writes.set(cell, {
        resourceId,
        day: mark.day,
        dayKeyId: dayKey?.id ?? null,
        hoursKeyId: first?.keyId ?? null,
        hoursValue: first ? first.hours : null,
        hourLines: lines.length > 1 ? lines : null,
        comment: siaCommentForCode(code),
      });
    }
  }

  return {
    writes: [...writes.values()],
    clearIds,
    stripDayIds,
    skippedOccupied,
    unchanged,
    unresolvedCodes: [...unresolved.entries()]
      .map(([code, reason]) => ({ code, reason }))
      .sort((a, b) => compareSiaCodes(a.code, b.code)),
    matchedWorkers: matchedRows.length,
    unmatchedWorkers,
    ambiguousWorkers,
    scheduleGaps,
  };
}

function periodOf(parsed: ParsedSiaTareoReport): { from: string; to: string } {
  const days = [...parsed.days].sort();
  const from = parsed.periodFrom || days[0];
  const to = parsed.periodTo || days[days.length - 1];
  if (!from || !to) throw new Error('El informe no tiene fechas.');
  return { from, to };
}

export function formatSiaImportMessage(result: SiaImportResult, unitName: string): string {
  const parts = [
    `Se escribieron ${result.written} marca(s) de SIA con claves de OpsFlow.`,
  ];
  if (result.cleared > 0) {
    parts.push(
      `Se retiraron ${result.cleared} marca(s) de una carga SIA anterior porque ese código ahora queda vacío.`
    );
  }
  if (result.unchanged > 0) parts.push(`${result.unchanged} ya estaban igual.`);
  if (result.skippedOccupied > 0) {
    parts.push(`${result.skippedOccupied} celda(s) con tareo manual no se tocaron.`);
  }
  parts.push(
    'Donde SIA no trae novedad, la celda sigue libre o conserva lo que ya autocompletó el Consolidado.'
  );
  if (result.scheduleGaps.length > 0) {
    const sample = result.scheduleGaps
      .slice(0, 6)
      .map((worker) => `${worker.name} (${worker.dni})`)
      .join(', ');
    const extra = result.scheduleGaps.length > 6 ? ` y ${result.scheduleGaps.length - 6} más` : '';
    parts.push(`Esos días no se escribieron porque la ficha no sostiene la marca: ${sample}${extra}.`);
  }
  if (result.unmatchedWorkers.length > 0) {
    const sample = result.unmatchedWorkers
      .slice(0, 6)
      .map((worker) => `${worker.name} (${worker.dni})`)
      .join(', ');
    const extra =
      result.unmatchedWorkers.length > 6 ? ` y ${result.unmatchedWorkers.length - 6} más` : '';
    parts.push(`Sin ficha en esta unidad: ${sample}${extra}.`);
  }
  if (result.ambiguousWorkers.length > 0) {
    parts.push(`${result.ambiguousWorkers.length} fila(s) no se cargaron por documento repetido o duplicado.`);
  }
  const station = result.stationLabel.trim();
  const unit = unitName.trim();
  if (station && unit && !stationMatchesUnit(station, unit)) {
    parts.push(`El archivo indica «${station}» y esta unidad es «${unit}». El cruce fue por documento.`);
  }
  return parts.join(' ');
}

export function stationMatchesUnit(a: string, b: string): boolean {
  const norm = (value: string) =>
    value
      .normalize('NFD')
      .replace(/\p{M}/gu, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, ' ')
      .trim();
  const left = norm(a);
  const right = norm(b);
  if (!left || !right) return true;
  if (left.includes(right) || right.includes(left)) return true;
  return left
    .split(' ')
    .filter((word) => word.length > 3)
    .some((word) => right.includes(word));
}

async function throwIfMigration(error: { message?: string; code?: string } | null): Promise<void> {
  const friendly = migrationError(error);
  if (friendly) throw friendly;
  if (error) throw new Error(error.message || 'Error al guardar la nomenclatura SIA');
}

export const siaTareoImportService = {
  async listCodes(): Promise<SiaCodeMapping[]> {
    let response = await supabase
      .from('attendance_tareo_sia_codes')
      .select('id, code, name, tareo_key_id, hours_key_id, hours_amount, hours_rule, treat_as_empty')
      .order('code', { ascending: true });
    if (response.error && /hours_rule/i.test(`${response.error.message || ''}`)) {
      response = await supabase
        .from('attendance_tareo_sia_codes')
        .select('id, code, name, tareo_key_id, hours_key_id, hours_amount, treat_as_empty')
        .order('code', { ascending: true });
    }
    const { data, error } = response;
    if (error) {
      const friendly = migrationError(error);
      if (friendly) throw friendly;
      throw error;
    }
    return ((data || []) as any[]).map((row) => mapMapping(row));
  },

  async saveResolutions(resolutions: SiaResolution[]): Promise<void> {
    const now = new Date().toISOString();
    const rows = resolutions.map((resolution) => {
      const code = normalizeSiaCode(resolution.code);
      const treatAsEmpty = !!resolution.treatAsEmpty;
      const hoursKeyId = treatAsEmpty || resolution.hoursRule ? null : resolution.hoursKeyId;
      return {
        code,
        name: resolution.name.trim(),
        tareo_key_id: treatAsEmpty ? null : resolution.tareoKeyId,
        hours_key_id: hoursKeyId,
        hours_amount: hoursKeyId != null && !resolution.hoursRule ? Number(resolution.hoursAmount ?? 0) : null,
        hours_rule: treatAsEmpty ? null : resolution.hoursRule,
        treat_as_empty: treatAsEmpty,
        updated_at: now,
      };
    }).filter((row) => row.code);

    const chunkSize = 100;
    for (let i = 0; i < rows.length; i += chunkSize) {
      const chunk = rows.slice(i, i + chunkSize);
      const { error } = await supabase.from('attendance_tareo_sia_codes').upsert(chunk, { onConflict: 'code' });
      await throwIfMigration(error);
    }
  },

  async plan(
    unit: Unit,
    parsed: ParsedSiaTareoReport,
    resolutions: SiaResolution[]
  ): Promise<SiaImportPlan> {
    const { from, to } = periodOf(parsed);
    const [keys, novedades] = await Promise.all([
      attendanceTareoService.listKeys(true),
      attendanceTareoService.listNovedades(unit.id, from, to),
    ]);
    return buildSiaImportPlan(unit, parsed, resolutions, novedades, keys);
  },

  async apply(
    unit: Unit,
    parsed: ParsedSiaTareoReport,
    resolutions: SiaResolution[],
    updatedBy?: string | null
  ): Promise<SiaImportResult> {
    await this.saveResolutions(resolutions);
    const plan = await this.plan(unit, parsed, resolutions);
    if (plan.unresolvedCodes.length > 0) {
      const codes = plan.unresolvedCodes.map((item) => item.code).join(', ');
      throw new Error(`Faltan nomenclaturas de OpsFlow para los códigos SIA: ${codes}.`);
    }
    if (plan.matchedWorkers === 0) {
      throw new Error('Ningún documento del archivo coincide con el personal de esta unidad.');
    }

    const now = new Date().toISOString();
    const payload = plan.writes.map((write) => ({
      unit_id: unit.id,
      resource_id: write.resourceId,
      day: write.day,
      day_key_id: write.dayKeyId,
      hours_key_id: write.hoursKeyId,
      hours_value: write.hoursKeyId != null ? Number(write.hoursValue ?? 0) : null,
      hour_lines: write.hourLines,
      comment: write.comment,
      source: 'sia',
      updated_by: updatedBy || null,
      updated_at: now,
    }));

    const chunkSize = 200;
    for (let i = 0; i < payload.length; i += chunkSize) {
      const chunk = payload.slice(i, i + chunkSize);
      const { error } = await supabase
        .from('attendance_tareo_novedades')
        .upsert(chunk, { onConflict: 'unit_id,resource_id,day' });
      await throwIfMigration(error);
    }
    for (let i = 0; i < plan.clearIds.length; i += chunkSize) {
      const ids = plan.clearIds.slice(i, i + chunkSize);
      const { error } = await supabase.from('attendance_tareo_novedades').delete().in('id', ids);
      await throwIfMigration(error);
    }
    for (let i = 0; i < plan.stripDayIds.length; i += chunkSize) {
      const ids = plan.stripDayIds.slice(i, i + chunkSize);
      const { error } = await supabase
        .from('attendance_tareo_novedades')
        .update({ day_key_id: null, comment: null, source: 'sia', updated_at: now, updated_by: updatedBy || null })
        .in('id', ids);
      await throwIfMigration(error);
    }

    const { from, to } = periodOf(parsed);
    return {
      ...plan,
      written: plan.writes.length,
      cleared: plan.clearIds.length + plan.stripDayIds.length,
      periodFrom: from,
      periodTo: to,
      stationLabel: parsed.stationLabel,
    };
  },
};
