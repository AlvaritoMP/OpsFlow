/**
 * Informe asistencial de SIA (REPORTE_OPALO): matriz de trabajadores × días.
 * Cada celda es un CODIGO TIPO MARCA, sin hora de marcación.
 */

export interface SiaTareoMark {
  day: string;
  code: string;
}

export interface SiaTareoWorkerRow {
  rowIndex: number;
  unitName: string;
  name: string;
  dni: string;
  marks: SiaTareoMark[];
}

export interface ParsedSiaTareoReport {
  sheetName: string;
  stationLabel: string;
  periodFrom: string | null;
  periodTo: string | null;
  days: string[];
  workers: SiaTareoWorkerRow[];
  codeCounts: { code: string; count: number }[];
}

export function normalizeSiaCode(value: unknown): string {
  if (value == null) return '';
  if (typeof value === 'number' && Number.isFinite(value)) return String(Math.trunc(value));
  const raw = String(value).replace(/\s+/g, '').trim();
  if (!raw || raw === '-' || raw === '—') return '';
  if (/^\d+(\.0+)?$/.test(raw)) {
    const n = Number(raw);
    if (Number.isFinite(n)) return String(Math.trunc(n));
  }
  return raw.toUpperCase();
}

export function siaMarkCode(comment: string | null | undefined): string | null {
  const match = /\[sia:([^\]]+)\]/i.exec(comment || '');
  return match?.[1] ?? null;
}

export function novedadComesFromSia(
  source: string | null | undefined,
  comment: string | null | undefined
): boolean {
  return source === 'sia' || siaMarkCode(comment) != null;
}

export function siaCommentForCode(code: string): string {
  return `[sia:${normalizeSiaCode(code)}]`;
}

function normHeader(value: unknown): string {
  return String(value ?? '')
    .replace(/[\r\n]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/\.$/, '');
}

export function parseDayHeader(value: unknown): string | null {
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    const y = value.getFullYear();
    const m = String(value.getMonth() + 1).padStart(2, '0');
    const d = String(value.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }
  const text = String(value ?? '')
    .replace(/[\r\n]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const match = text.match(/(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  if (!match) return null;
  const day = Number(match[1]);
  const month = Number(match[2]);
  const year = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31 || year < 1990 || year > 2100) return null;
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function parsePeriodLine(text: string): { from: string | null; to: string | null; label: string } {
  const flat = text.replace(/\s+/g, ' ').trim();
  const match = flat.match(/(\d{1,2}\/\d{1,2}\/\d{4})\s+al\s+(\d{1,2}\/\d{1,2}\/\d{4})/i);
  if (!match) return { from: null, to: null, label: '' };
  const from = parseDayHeader(match[1]);
  const to = parseDayHeader(match[2]);
  const at = flat.toLowerCase().indexOf(match[1].toLowerCase());
  const label = (at > 0 ? flat.slice(0, at) : '')
    .trim()
    .replace(/[\s\-–—:]+$/g, '')
    .trim();
  return { from, to, label };
}

function compareIso(a: string, b: string): number {
  return a.localeCompare(b);
}

export function parseSiaTareoMatrix(sheetName: string, matrix: unknown[][]): ParsedSiaTareoReport {
  let headerIdx = -1;
  let dayCols: { index: number; iso: string }[] = [];
  let dniCol = -1;
  let nameCol = -1;
  let unitCol = -1;

  const scanUntil = Math.min(matrix.length, 40);
  for (let r = 0; r < scanUntil; r++) {
    const line = matrix[r] || [];
    const headers = line.map((cell) => normHeader(cell));
    const days: { index: number; iso: string }[] = [];
    const seen = new Set<string>();
    line.forEach((cell, index) => {
      const iso = parseDayHeader(cell);
      if (!iso || seen.has(iso)) return;
      seen.add(iso);
      days.push({ index, iso });
    });
    if (days.length < 2) continue;
    const dni = headers.findIndex((h) => h === 'nro doc' || h === 'dni' || h.includes('nro doc') || h === 'documento');
    const name = headers.findIndex((h) => h.includes('apellido') || h.includes('nombres'));
    if (dni < 0 || name < 0) continue;
    headerIdx = r;
    dayCols = days;
    dniCol = dni;
    nameCol = name;
    unitCol = headers.findIndex((h) => h === 'unidad');
    break;
  }

  if (headerIdx < 0 || dniCol < 0 || nameCol < 0) {
    throw new Error(
      'No reconocí el informe asistencial de SIA. Se espera una matriz con NRO DOC., apellidos y una columna por día (dd/mm/aaaa) cuyo valor es el código de tipo de marca.'
    );
  }

  let stationLabel = '';
  let periodFrom: string | null = null;
  let periodTo: string | null = null;
  for (let r = 0; r < headerIdx; r++) {
    const text = (matrix[r] || []).map((cell) => String(cell ?? '')).join(' ');
    const period = parsePeriodLine(text);
    if (period.from && period.to) {
      periodFrom = period.from;
      periodTo = period.to;
      stationLabel = period.label;
      break;
    }
  }

  const days = dayCols.map((col) => col.iso).sort(compareIso);
  const workers: SiaTareoWorkerRow[] = [];
  const counts = new Map<string, number>();

  for (let r = headerIdx + 1; r < matrix.length; r++) {
    const line = matrix[r] || [];
    const name = String(line[nameCol] ?? '').replace(/\s+/g, ' ').trim();
    const dni = String(line[dniCol] ?? '').trim();
    const unitName = unitCol >= 0 ? String(line[unitCol] ?? '').replace(/\s+/g, ' ').trim() : '';
    if (!name && !dni) continue;

    const marks: SiaTareoMark[] = [];
    for (const col of dayCols) {
      const code = normalizeSiaCode(line[col.index]);
      if (!code) continue;
      marks.push({ day: col.iso, code });
      counts.set(code, (counts.get(code) || 0) + 1);
    }
    workers.push({ rowIndex: r + 1, unitName, name, dni, marks });
  }

  if (workers.length === 0) {
    throw new Error('El informe no tiene filas de trabajadores.');
  }

  const codeCounts = [...counts.entries()]
    .map(([code, count]) => ({ code, count }))
    .sort((a, b) => compareSiaCodes(a.code, b.code));

  return {
    sheetName,
    stationLabel,
    periodFrom: periodFrom || days[0] || null,
    periodTo: periodTo || days[days.length - 1] || null,
    days,
    workers,
    codeCounts,
  };
}

export function compareSiaCodes(a: string, b: string): number {
  const aNum = /^\d+$/.test(a);
  const bNum = /^\d+$/.test(b);
  if (aNum && bNum && a !== b) return Number(a) - Number(b);
  if (aNum && !bNum) return -1;
  if (!aNum && bNum) return 1;
  return a.localeCompare(b, 'es');
}

export async function parseSiaTareoFile(file: File): Promise<ParsedSiaTareoReport> {
  const XLSX = await import('xlsx');
  const workbook = XLSX.read(await file.arrayBuffer(), { type: 'array', cellDates: false });
  if (!workbook.SheetNames.length) throw new Error('El archivo no tiene hojas.');

  const preferred = [
    ...workbook.SheetNames.filter((name) => /asistencia/i.test(name)),
    ...workbook.SheetNames.filter((name) => !/asistencia/i.test(name)),
  ];
  let lastError: Error | null = null;
  for (const sheetName of preferred) {
    const sheet = workbook.Sheets[sheetName];
    if (!sheet) continue;
    const matrix = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
      header: 1,
      defval: '',
      raw: false,
    }) as unknown[][];
    try {
      return parseSiaTareoMatrix(sheetName, matrix);
    } catch (error) {
      lastError = error instanceof Error ? error : new Error('No se pudo leer la hoja.');
    }
  }
  throw lastError || new Error('No se pudo leer el informe de SIA.');
}
