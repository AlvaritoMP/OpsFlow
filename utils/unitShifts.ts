import type { RosterWorkShiftType, UnitShiftDefinition, UnitShiftHours } from '../types';

function normalizeShiftTime(value: unknown): string | undefined {
  if (value == null || value === '') return undefined;
  const raw = String(value).trim();
  const match = raw.match(/^(\d{1,2}):(\d{2})/);
  if (!match) return undefined;
  const hour = Math.min(23, Math.max(0, Number(match[1])));
  const minute = Math.min(59, Math.max(0, Number(match[2])));
  return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
}

function durationHours(startTime?: string, endTime?: string): number {
  const start = normalizeShiftTime(startTime);
  const end = normalizeShiftTime(endTime);
  if (!start || !end) return 0;
  const [startHour, startMinute] = start.split(':').map(Number);
  const [endHour, endMinute] = end.split(':').map(Number);
  let minutes = endHour * 60 + endMinute - (startHour * 60 + startMinute);
  if (minutes <= 0) minutes += 24 * 60;
  return Math.round((minutes / 60) * 100) / 100;
}

export const UNIT_SHIFT_BANDS: { value: RosterWorkShiftType; label: string }[] = [
  { value: 'Day', label: 'Día' },
  { value: 'Afternoon', label: 'Tarde' },
  { value: 'Night', label: 'Noche' },
];

export const DEFAULT_UNIT_SHIFTS: UnitShiftDefinition[] = [
  { id: 'default-day', name: 'Diurno', band: 'Day', startTime: '06:00', endTime: '14:00' },
  { id: 'default-afternoon', name: 'Tarde', band: 'Afternoon', startTime: '14:00', endTime: '22:00' },
  { id: 'default-night', name: 'Nocturno', band: 'Night', startTime: '22:00', endTime: '06:00' },
];

const LEGACY_BAND_NAMES: Record<RosterWorkShiftType, string> = {
  Day: 'Diurno',
  Afternoon: 'Tarde',
  Night: 'Nocturno',
};

export function newUnitShiftId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `shift-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export function emptyUnitShift(band: RosterWorkShiftType = 'Day'): UnitShiftDefinition {
  const fallback = DEFAULT_UNIT_SHIFTS.find((shift) => shift.band === band) || DEFAULT_UNIT_SHIFTS[0];
  return {
    id: newUnitShiftId(),
    name: '',
    band,
    startTime: fallback.startTime,
    endTime: fallback.endTime,
  };
}

function cloneShift(shift: UnitShiftDefinition): UnitShiftDefinition {
  return { ...shift };
}

function readBand(value: unknown): RosterWorkShiftType | undefined {
  const raw = String(value || '').trim().toLowerCase();
  if (raw === 'day' || raw === 'diurno' || raw === 'mañana' || raw === 'manana') return 'Day';
  if (raw === 'afternoon' || raw === 'tarde') return 'Afternoon';
  if (raw === 'night' || raw === 'nocturno' || raw === 'noche') return 'Night';
  return undefined;
}

function readDefinition(raw: unknown, index: number): UnitShiftDefinition | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const value = raw as Record<string, unknown>;
  const name = String(value.name || '').trim();
  const startTime = normalizeShiftTime(value.startTime ?? value.start_time);
  const endTime = normalizeShiftTime(value.endTime ?? value.end_time);
  const band = readBand(value.band) || readBand(name) || 'Day';
  if (!name || !startTime || !endTime) return undefined;
  return {
    id: String(value.id || `shift-${index + 1}`),
    name,
    band,
    startTime,
    endTime,
  };
}

function fromLegacyHours(raw: Record<string, unknown>): UnitShiftDefinition[] {
  const hours = raw as unknown as UnitShiftHours;
  const shifts: UnitShiftDefinition[] = [];
  (['Day', 'Afternoon', 'Night'] as RosterWorkShiftType[]).forEach((band) => {
    const bandHours = hours[band];
    if (!bandHours) return;
    const eight = bandHours[8] || bandHours['8' as unknown as 8];
    const twelve = bandHours[12] || bandHours['12' as unknown as 12];
    const start8 = normalizeShiftTime(eight?.startTime);
    const end8 = normalizeShiftTime(eight?.endTime);
    if (start8 && end8) {
      shifts.push({
        id: `legacy-${band}-8`,
        name: LEGACY_BAND_NAMES[band],
        band,
        startTime: start8,
        endTime: end8,
      });
    }
    const start12 = normalizeShiftTime(twelve?.startTime);
    const end12 = normalizeShiftTime(twelve?.endTime);
    if (start12 && end12 && (start12 !== start8 || end12 !== end8)) {
      shifts.push({
        id: `legacy-${band}-12`,
        name: `${LEGACY_BAND_NAMES[band]} 12 horas`,
        band,
        startTime: start12,
        endTime: end12,
      });
    }
  });
  return shifts;
}

export function normalizeUnitShifts(raw?: unknown): UnitShiftDefinition[] {
  if (raw == null || raw === '') return DEFAULT_UNIT_SHIFTS.map(cloneShift);

  let source: unknown = raw;
  if (typeof raw === 'string') {
    try {
      source = JSON.parse(raw);
    } catch {
      return DEFAULT_UNIT_SHIFTS.map(cloneShift);
    }
  }

  if (Array.isArray(source)) {
    const shifts = source.map(readDefinition).filter((shift): shift is UnitShiftDefinition => !!shift);
    return shifts.length > 0 ? shifts : DEFAULT_UNIT_SHIFTS.map(cloneShift);
  }

  if (source && typeof source === 'object') {
    const value = source as Record<string, unknown>;
    if (Array.isArray(value.shifts)) {
      const shifts = value.shifts.map(readDefinition).filter((shift): shift is UnitShiftDefinition => !!shift);
      return shifts.length > 0 ? shifts : DEFAULT_UNIT_SHIFTS.map(cloneShift);
    }
    if (value.Day || value.Afternoon || value.Night) {
      const shifts = fromLegacyHours(value);
      return shifts.length > 0 ? shifts : DEFAULT_UNIT_SHIFTS.map(cloneShift);
    }
  }

  return DEFAULT_UNIT_SHIFTS.map(cloneShift);
}

export function parseUnitShifts(raw: unknown): UnitShiftDefinition[] | undefined {
  if (raw == null || raw === '') return undefined;
  return normalizeUnitShifts(raw);
}

export function serializeUnitShifts(shifts: UnitShiftDefinition[]): { shifts: UnitShiftDefinition[] } {
  return {
    shifts: normalizeUnitShifts(shifts).map((shift) => ({
      ...shift,
      name: shift.name.trim(),
      startTime: normalizeShiftTime(shift.startTime) || shift.startTime,
      endTime: normalizeShiftTime(shift.endTime) || shift.endTime,
    })),
  };
}

export function unitShiftsError(shifts: UnitShiftDefinition[]): string | null {
  if (!shifts.length) return 'Agregue al menos un turno para esta unidad.';
  const names = new Set<string>();
  for (const shift of shifts) {
    const name = shift.name.trim();
    if (!name) return 'Cada turno necesita un nombre.';
    const key = name.toLocaleLowerCase('es-PE');
    if (names.has(key)) return `El turno "${name}" está repetido. Use un nombre distinto para cada rango horario.`;
    names.add(key);
    const startTime = normalizeShiftTime(shift.startTime);
    const endTime = normalizeShiftTime(shift.endTime);
    if (!startTime || !endTime) return `Complete el horario del turno ${name}.`;
    if (startTime === endTime) return `La entrada y la salida del turno ${name} no pueden ser iguales.`;
  }
  return null;
}

export function findUnitShiftByName(
  shifts: UnitShiftDefinition[] | null | undefined,
  assignedShift?: string
): UnitShiftDefinition | undefined {
  const name = (assignedShift || '').trim().toLocaleLowerCase('es-PE');
  if (!name) return undefined;
  return normalizeUnitShifts(shifts).find((shift) => shift.name.trim().toLocaleLowerCase('es-PE') === name);
}

export function bandFromAssignedShiftName(assignedShift?: string): RosterWorkShiftType | undefined {
  return readBand(assignedShift) || (
    (assignedShift || '').toLowerCase().includes('tarde')
      ? 'Afternoon'
      : (assignedShift || '').toLowerCase().includes('noche') || (assignedShift || '').toLowerCase().includes('nocturno')
        ? 'Night'
        : (assignedShift || '').toLowerCase().includes('diurno') || (assignedShift || '').toLowerCase().includes('día') || (assignedShift || '').toLowerCase().includes('dia')
          ? 'Day'
          : undefined
  );
}

export function matchAssignedShiftToUnit(
  assignedShift: string | undefined,
  shifts: UnitShiftDefinition[] | null | undefined
): UnitShiftDefinition | undefined {
  const catalog = normalizeUnitShifts(shifts);
  const exact = findUnitShiftByName(catalog, assignedShift);
  if (exact) return exact;
  const band = bandFromAssignedShiftName(assignedShift);
  if (!band) return undefined;
  return catalog.find((shift) => shift.band === band);
}

export function unitShiftSelectOptions(
  shifts: UnitShiftDefinition[] | null | undefined
): { value: string; label: string }[] {
  return normalizeUnitShifts(shifts).map((shift) => ({
    value: shift.name,
    label: `${shift.name} · ${shift.startTime}–${shift.endTime}`,
  }));
}

export function hoursForUnitShift(shift: UnitShiftDefinition): number {
  return durationHours(shift.startTime, shift.endTime) || 8;
}

export function shiftsForBand(
  shifts: UnitShiftDefinition[] | null | undefined,
  band: RosterWorkShiftType
): UnitShiftDefinition[] {
  return normalizeUnitShifts(shifts).filter((shift) => shift.band === band);
}

export function pickShiftForBand(
  shifts: UnitShiftDefinition[] | null | undefined,
  band: RosterWorkShiftType,
  hours: 8 | 12 = 8,
  assignedShift?: string
): UnitShiftDefinition {
  const catalog = normalizeUnitShifts(shifts);
  const assigned = matchAssignedShiftToUnit(assignedShift, catalog);
  if (assigned && assigned.band === band) return assigned;
  const ofBand = catalog.filter((shift) => shift.band === band);
  const byHours = ofBand.find((shift) => Math.round(hoursForUnitShift(shift)) === hours);
  return byHours || ofBand[0] || catalog[0] || DEFAULT_UNIT_SHIFTS[0];
}

export function isUnitShiftWindow(
  startTime: string,
  endTime: string,
  shifts?: UnitShiftDefinition[] | null
): boolean {
  return normalizeUnitShifts(shifts).some(
    (shift) => shift.startTime === startTime && shift.endTime === endTime
  );
}
