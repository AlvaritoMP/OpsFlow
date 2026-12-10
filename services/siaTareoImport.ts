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

export interface SiaCodeMapping {
  id: string;
  code: string;
  name: string;
  tareoKeyId: string | null;
  treatAsEmpty: boolean;
}

export interface SiaResolution {
  code: string;
  name: string;
  tareoKeyId: string | null;
  treatAsEmpty: boolean;
}

export interface SiaWorkerIssue {
  name: string;
  dni: string;
  reason: string;
}

export interface SiaImportPlan {
  writes: {
    resourceId: string;
    day: string;
    dayKeyId: string;
    hoursKeyId: string | null;
    hoursValue: number | null;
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
  treat_as_empty?: boolean | null;
}): SiaCodeMapping {
  return {
    id: row.id,
    code: normalizeSiaCode(row.code),
    name: String(row.name || ''),
    tareoKeyId: row.tareo_key_id || null,
    treatAsEmpty: !!row.treat_as_empty,
  };
}

export function migrationError(error: { message?: string; code?: string } | null | undefined): Error | null {
  const text = `${error?.message || ''} ${error?.code || ''}`;
  if (/attendance_tareo_sia_codes|42P01|schema cache/i.test(text) && /does not exist|schema cache|42P01|could not find/i.test(text)) {
    return new Error(`Hay que aplicar ${SIA_TAREO_MIGRATION} en Supabase antes de importar SIA.`);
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

  for (const { row, resourceId } of matchedRows) {
    for (const mark of row.marks) {
      const code = normalizeSiaCode(mark.code);
      const resolution = resolutionByCode.get(code);
      const cell = `${resourceId}|${mark.day}`;
      const existing = novedadByCell.get(cell);
      const occupied = !!(existing && (existing.dayKeyId || existing.hoursKeyId));

      if (!resolution || (!resolution.treatAsEmpty && !resolution.tareoKeyId)) {
        noteUnresolved(code, 'Sin clave de OpsFlow');
        continue;
      }
      if (resolution.treatAsEmpty) {
        if (
          existing?.id &&
          existing.dayKeyId &&
          existing.source !== 'manual' &&
          novedadComesFromSia(existing.source, existing.comment)
        ) {
          if (existing.hoursKeyId) stripDayIds.push(existing.id);
          else clearIds.push(existing.id);
        }
        continue;
      }

      const key = resolution.tareoKeyId ? keyById.get(resolution.tareoKeyId) : undefined;
      if (!key || !key.isActive) {
        noteUnresolved(code, 'La clave de OpsFlow no está activa');
        continue;
      }
      if (key.valueKind === 'hours') {
        noteUnresolved(code, 'Esa clave es de horas y el informe no trae cantidad');
        continue;
      }
      if (occupied && existing && existing.source === 'manual') {
        skippedOccupied += 1;
        continue;
      }
      if (
        existing &&
        existing.dayKeyId === key.id &&
        novedadComesFromSia(existing.source, existing.comment) &&
        !existing.hoursKeyId
      ) {
        unchanged += 1;
        continue;
      }
      writes.set(cell, {
        resourceId,
        day: mark.day,
        dayKeyId: key.id,
        hoursKeyId: existing?.hoursKeyId ?? null,
        hoursValue: existing?.hoursKeyId ? existing.hoursValue : null,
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
    const { data, error } = await supabase
      .from('attendance_tareo_sia_codes')
      .select('id, code, name, tareo_key_id, treat_as_empty')
      .order('code', { ascending: true });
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
      return {
        code,
        name: resolution.name.trim(),
        tareo_key_id: treatAsEmpty ? null : resolution.tareoKeyId,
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
