import {
  DailyShift,
  Resource,
  RosterWorkShiftType,
  ShiftHourBand,
  ShiftTimeWindow,
  ShiftType,
  UnitShiftDefinition,
} from '../types';
import {
  isUnitShiftWindow,
  matchAssignedShiftToUnit,
  pickShiftForBand,
} from './unitShifts';

export const ROSTER_HOURS = Array.from({ length: 24 }, (_, hour) => hour);

export const ROSTER_WORK_SHIFTS: RosterWorkShiftType[] = ['Day', 'Afternoon', 'Night'];
export const SHIFT_HOUR_BANDS: ShiftHourBand[] = [8, 12];

export const DEFAULT_UNIT_SHIFT_HOURS: UnitShiftHours = {
  Day: {
    8: { startTime: '06:00', endTime: '14:00' },
    12: { startTime: '06:00', endTime: '18:00' },
  },
  Afternoon: {
    8: { startTime: '14:00', endTime: '22:00' },
    12: { startTime: '14:00', endTime: '02:00' },
  },
  Night: {
    8: { startTime: '22:00', endTime: '06:00' },
    12: { startTime: '18:00', endTime: '06:00' },
  },
};

const DEFAULT_WINDOWS = DEFAULT_UNIT_SHIFT_HOURS;

export const SHIFT_HOUR_LABELS: Record<RosterWorkShiftType, string> = {
  Day: 'Día',
  Afternoon: 'Tarde',
  Night: 'Noche',
};

export function isRosterWorkShift(type?: string): type is 'Day' | 'Afternoon' | 'Night' {
  return type === 'Day' || type === 'Afternoon' || type === 'Night';
}

export function workTypeFromAssignedShift(
  assignedShift?: string,
  unitShifts?: UnitShiftDefinition[] | null
): 'Day' | 'Afternoon' | 'Night' {
  const matched = matchAssignedShiftToUnit(assignedShift, unitShifts);
  if (matched) return matched.band;
  const shift = (assignedShift || '').trim().toLowerCase();
  if (shift.includes('tarde') || shift === 'afternoon') return 'Afternoon';
  if (shift.includes('nocturno') || shift === 'night' || shift.includes('noche')) return 'Night';
  return 'Day';
}

function windowMatches(
  startTime: string,
  endTime: string,
  window: ShiftTimeWindow
): boolean {
  return window.startTime === startTime && window.endTime === endTime;
}

function isKnownBandWindow(
  startTime: string,
  endTime: string,
  unitShifts?: UnitShiftDefinition[] | null,
  type?: RosterWorkShiftType
): boolean {
  if (isUnitShiftWindow(startTime, endTime, unitShifts)) return true;
  const types = type ? [type] : ROSTER_WORK_SHIFTS;
  return types.some((shift) =>
    SHIFT_HOUR_BANDS.some((band) => windowMatches(startTime, endTime, DEFAULT_WINDOWS[shift][band]))
  );
}

/** Marca en el roster los días de una papeleta emitida y quita Vac que no tengan papeleta. */
export function applyVacationDatesToSchedule(
  schedule: DailyShift[] | undefined,
  vacationDates: Iterable<string>,
  worker?: Pick<Resource, 'assignedShift' | 'entryTime' | 'exitTime'>,
  unitShifts?: UnitShiftDefinition[] | null
): DailyShift[] {
  const normalizeDate = (value?: string) => String(value || '').split('T')[0].split(' ')[0].slice(0, 10);
  const authorized = new Set(
    [...vacationDates].map((date) => normalizeDate(date)).filter(Boolean)
  );
  const byDate = new Map<string, DailyShift>();
  for (const shift of schedule || []) {
    const date = normalizeDate(shift.date);
    if (!date) continue;
    if (shift.type === 'Vacation' && !authorized.has(date)) {
      byDate.set(date, buildShiftForType(date, workTypeFromAssignedShift(worker?.assignedShift, unitShifts), worker, undefined, unitShifts));
      continue;
    }
    byDate.set(date, { ...shift, date });
  }
  for (const raw of vacationDates) {
    const date = normalizeDate(raw);
    if (!date) continue;
    const existing = byDate.get(date);
    if (existing?.type === 'Vacation') continue;
    byDate.set(date, { date, type: 'Vacation', hours: 0, hasCoverage: false });
  }
  return [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date));
}

export function overlayVacationDatesOnResources<T extends { id: string; workSchedule?: DailyShift[]; assignedShift?: string; entryTime?: string; exitTime?: string }>(
  resources: T[],
  datesByResource: Map<string, string[]> | null | undefined,
  unitShifts?: UnitShiftDefinition[] | null
): T[] {
  if (!datesByResource) return resources;
  return resources.map((resource) => {
    const dates = datesByResource.get(resource.id) || [];
    const hasPhantomVacation = resource.workSchedule?.some((shift) => shift.type === 'Vacation');
    if (!dates.length && !hasPhantomVacation) return resource;
    return {
      ...resource,
      workSchedule: applyVacationDatesToSchedule(resource.workSchedule, dates, resource, unitShifts),
    };
  });
}

export function isVacationWithCoverage(
  shift?: Pick<DailyShift, 'type' | 'hours' | 'startTime' | 'endTime' | 'hasCoverage'>
): boolean {
  if (shift?.type !== 'Vacation') return false;
  if (shift.hasCoverage === false) return false;
  if (shift.hasCoverage === true) return true;
  return (Number(shift.hours) || 0) > 0;
}

export function normalizeShiftTime(value: unknown): string | undefined {
  if (value == null || value === '') return undefined;
  const raw = String(value).trim();
  const match = raw.match(/^(\d{1,2}):(\d{2})/);
  if (!match) return undefined;
  const hour = Math.min(23, Math.max(0, Number(match[1])));
  const minute = Math.min(59, Math.max(0, Number(match[2])));
  return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
}

export function minutesFromTime(value: string): number {
  const normalized = normalizeShiftTime(value);
  if (!normalized) return 0;
  const [hour, minute] = normalized.split(':').map(Number);
  return hour * 60 + minute;
}

export function timeFromMinutes(total: number): string {
  const wrapped = ((total % (24 * 60)) + 24 * 60) % (24 * 60);
  const hour = Math.floor(wrapped / 60);
  const minute = wrapped % 60;
  return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
}

export function addHoursToTime(startTime: string, hours: number): string {
  return timeFromMinutes(minutesFromTime(startTime) + Math.round(hours * 60));
}

export function durationHours(startTime?: string, endTime?: string): number {
  const start = normalizeShiftTime(startTime);
  const end = normalizeShiftTime(endTime);
  if (!start || !end) return 0;
  let minutes = minutesFromTime(end) - minutesFromTime(start);
  if (minutes <= 0) minutes += 24 * 60;
  return Math.round((minutes / 60) * 100) / 100;
}

export function formatShiftTimeRange(startTime?: string, endTime?: string): string {
  const start = normalizeShiftTime(startTime);
  const end = normalizeShiftTime(endTime);
  if (!start || !end) return '';
  return `${start}–${end}`;
}

export function isGenericBandWindow(
  type: ShiftType | undefined,
  startTime?: string,
  endTime?: string,
  unitShifts?: UnitShiftDefinition[] | null
): boolean {
  if (!isRosterWorkShift(type)) return false;
  const start = normalizeShiftTime(startTime);
  const end = normalizeShiftTime(endTime);
  if (!start || !end) return false;
  return isKnownBandWindow(start, end, unitShifts, type);
}

export function defaultWindowForShift(
  type: ShiftType,
  hours: 8 | 12 = 8,
  worker?: Pick<Resource, 'entryTime' | 'exitTime' | 'assignedShift'>,
  unitShifts?: UnitShiftDefinition[] | null
): { startTime?: string; endTime?: string; hours: number } {
  if (!isRosterWorkShift(type)) return { hours: 0 };

  const workerStart = normalizeShiftTime(worker?.entryTime);
  const workerEnd = normalizeShiftTime(worker?.exitTime);
  const workerHoursAreCustom =
    !!workerStart &&
    !!workerEnd &&
    !isKnownBandWindow(workerStart, workerEnd, unitShifts);

  if (workerHoursAreCustom && workerStart && workerEnd) {
    return {
      startTime: workerStart,
      endTime: workerEnd,
      hours: durationHours(workerStart, workerEnd) || hours,
    };
  }

  const preset = pickShiftForBand(unitShifts, type, hours, worker?.assignedShift);
  return {
    startTime: preset.startTime,
    endTime: preset.endTime,
    hours: durationHours(preset.startTime, preset.endTime) || hours,
  };
}

export function resolveShiftWindow(
  shift?: Pick<DailyShift, 'type' | 'hours' | 'startTime' | 'endTime' | 'hasCoverage'>,
  worker?: Pick<Resource, 'entryTime' | 'exitTime' | 'assignedShift'>,
  unitShifts?: UnitShiftDefinition[] | null
): { startTime: string; endTime: string; hours: number } | null {
  if (shift?.type === 'Vacation') {
    if (!isVacationWithCoverage(shift)) return null;
    const startTime = normalizeShiftTime(shift.startTime);
    const endTime = normalizeShiftTime(shift.endTime);
    if (startTime && endTime) {
      return { startTime, endTime, hours: durationHours(startTime, endTime) || Number(shift.hours) || 8 };
    }
    const workerWindow = defaultWindowForShift(workTypeFromAssignedShift(worker?.assignedShift, unitShifts), 8, worker, unitShifts);
    if (workerWindow.startTime && workerWindow.endTime) {
      return { startTime: workerWindow.startTime, endTime: workerWindow.endTime, hours: workerWindow.hours };
    }
    return null;
  }

  if (!isRosterWorkShift(shift?.type)) return null;
  const startTime = normalizeShiftTime(shift?.startTime);
  const endTime = normalizeShiftTime(shift?.endTime);
  const requestedHours = Number(shift?.hours) === 12 ? 12 : 8;
  const workerWindow = defaultWindowForShift(shift.type, requestedHours, worker, unitShifts);
  const storedIsGeneric = isGenericBandWindow(shift.type, startTime, endTime, unitShifts);
  const workerStart = normalizeShiftTime(worker?.entryTime);
  const workerEnd = normalizeShiftTime(worker?.exitTime);
  const hasCustomWorkerHours =
    !!workerStart &&
    !!workerEnd &&
    !isKnownBandWindow(workerStart, workerEnd, unitShifts);

  if (startTime && endTime && !(storedIsGeneric && hasCustomWorkerHours)) {
    if (storedIsGeneric && workerWindow.startTime && workerWindow.endTime) {
      return { startTime: workerWindow.startTime, endTime: workerWindow.endTime, hours: workerWindow.hours };
    }
    return { startTime, endTime, hours: durationHours(startTime, endTime) || Number(shift?.hours) || 8 };
  }
  if (workerWindow.startTime && workerWindow.endTime) {
    return { startTime: workerWindow.startTime, endTime: workerWindow.endTime, hours: workerWindow.hours };
  }
  return null;
}

/** Hour H (0-23) is covered if the person is present during [H:00, H+1:00). */
export function shiftCoversHour(
  startTime: string,
  endTime: string,
  hour: number
): boolean {
  const start = minutesFromTime(startTime);
  let end = minutesFromTime(endTime);
  const hourStart = hour * 60;
  if (end <= start) end += 24 * 60;
  const candidates = [hourStart, hourStart + 24 * 60];
  return candidates.some((value) => value >= start && value < end);
}

export function coveredHours(startTime: string, endTime: string): number[] {
  return ROSTER_HOURS.filter((hour) => shiftCoversHour(startTime, endTime, hour));
}

export function buildVacationShift(
  date: string,
  withCoverage: boolean,
  worker?: Pick<Resource, 'entryTime' | 'exitTime' | 'assignedShift'>,
  previous?: Pick<DailyShift, 'type' | 'hours' | 'startTime' | 'endTime'>,
  unitShifts?: UnitShiftDefinition[] | null
): DailyShift {
  if (!withCoverage) {
    return { date, type: 'Vacation', hours: 0, hasCoverage: false };
  }

  const prevStart = normalizeShiftTime(previous?.startTime);
  const prevEnd = normalizeShiftTime(previous?.endTime);
  if (prevStart && prevEnd && (isRosterWorkShift(previous?.type) || previous?.type === 'Vacation')) {
    return {
      date,
      type: 'Vacation',
      hours: durationHours(prevStart, prevEnd) || Number(previous?.hours) || 8,
      startTime: prevStart,
      endTime: prevEnd,
      hasCoverage: true,
    };
  }

  const workType = isRosterWorkShift(previous?.type)
    ? previous.type
    : workTypeFromAssignedShift(worker?.assignedShift, unitShifts);
  const window = defaultWindowForShift(workType, 8, worker, unitShifts);
  return {
    date,
    type: 'Vacation',
    hours: window.hours || 8,
    startTime: window.startTime,
    endTime: window.endTime,
    hasCoverage: true,
  };
}

export function buildShiftForType(
  date: string,
  type: ShiftType,
  worker?: Pick<Resource, 'entryTime' | 'exitTime' | 'assignedShift'>,
  previous?: Pick<DailyShift, 'type' | 'hours' | 'startTime' | 'endTime'>,
  unitShifts?: UnitShiftDefinition[] | null
): DailyShift {
  if (type === 'Vacation') {
    return buildVacationShift(date, false, worker, previous, unitShifts);
  }
  if (!isRosterWorkShift(type)) {
    return { date, type, hours: 0 };
  }

  const prevStart = normalizeShiftTime(previous?.startTime);
  const prevEnd = normalizeShiftTime(previous?.endTime);
  const prevIsGeneric =
    !!previous &&
    isRosterWorkShift(previous.type) &&
    isGenericBandWindow(previous.type, prevStart, prevEnd, unitShifts);

  if (prevStart && prevEnd && isRosterWorkShift(previous?.type) && !prevIsGeneric) {
    return {
      date,
      type,
      hours: durationHours(prevStart, prevEnd) || Number(previous?.hours) || 8,
      startTime: prevStart,
      endTime: prevEnd,
    };
  }

  const window = defaultWindowForShift(type, 8, worker, unitShifts);
  return {
    date,
    type,
    hours: window.hours || 8,
    startTime: window.startTime,
    endTime: window.endTime,
  };
}
