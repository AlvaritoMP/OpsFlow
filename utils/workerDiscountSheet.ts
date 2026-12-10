/** Planilla de descuentos por trabajador. El DNI relaciona cada monto con la liquidación. */

export interface WorkerDiscountRow {
  dni: string;
  name: string;
  amount: number;
  concept: string;
  row: number;
}

export interface WorkerDiscountSheet {
  rows: WorkerDiscountRow[];
  errors: string[];
}

export function compactDni(value: string): string {
  return value.replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
}

/** Claves de comparación: el documento tal cual y sin ceros a la izquierda. */
export function dniMatchKeys(value: string): string[] {
  const compact = compactDni(value);
  if (!compact) return [];
  const stripped = compact.replace(/^0+/, '') || '0';
  return stripped === compact ? [compact] : [compact, stripped];
}

export async function downloadWorkerDiscountTemplate(): Promise<void> {
  const XLSX = await import('xlsx');
  const headers = ['DNI', 'Nombre', 'Monto', 'Concepto'];
  const example = ['12345678', 'APELLIDO NOMBRE', 50, 'Uniforme'];
  const sheet = XLSX.utils.aoa_to_sheet([headers, example]);
  sheet['!cols'] = [{ wch: 16 }, { wch: 36 }, { wch: 14 }, { wch: 28 }];
  const instructions = XLSX.utils.aoa_to_sheet([
    ['Cómo cargar descuentos'],
    ['Escriba una fila por trabajador. El DNI es el que está en la ficha de la unidad.'],
    ['Nombre ayuda a revisar la planilla. La liquidación relaciona el monto por el DNI, no por el nombre.'],
    ['Monto es lo que se descuenta a esa persona, en soles y en positivo. Varias filas del mismo DNI se suman.'],
    ['Concepto es opcional. Si hay varios, quedan juntos en la fila de esa persona.'],
    ['Borre la fila de ejemplo antes de cargar la planilla.'],
    ['Puede repetir la carga: el monto de la planilla reemplaza el descuento de los DNI que vienen en el archivo. Quien no está en el archivo conserva el suyo.'],
  ]);
  instructions['!cols'] = [{ wch: 120 }];
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, sheet, 'Descuentos');
  XLSX.utils.book_append_sheet(book, instructions, 'Instrucciones');
  XLSX.writeFile(book, 'plantilla_descuentos_liquidacion.xlsx');
}

export async function readWorkerDiscountSheet(buffer: ArrayBuffer): Promise<WorkerDiscountSheet> {
  const XLSX = await import('xlsx');
  const book = XLSX.read(buffer, { type: 'array' });
  const sheetName = book.SheetNames[0];
  if (!sheetName) return { rows: [], errors: ['El archivo no tiene hojas.'] };
  const matrix = XLSX.utils.sheet_to_json<(string | number | null)[]>(book.Sheets[sheetName], {
    header: 1,
    defval: '',
    raw: true,
  });
  const filled = matrix
    .map((cells, index) => ({ cells: cells || [], row: index + 1 }))
    .filter((line) => line.cells.some((cell) => String(cell ?? '').trim() !== ''));
  if (filled.length === 0) return { rows: [], errors: ['La planilla está vacía.'] };

  const header = mapHeaders(filled[0].cells);
  const hasHeader = header.dni >= 0 && header.amount >= 0;
  const body = hasHeader ? filled.slice(1) : filled;
  const columns = hasHeader
    ? header
    : { dni: 0, name: 1, amount: 2, concept: 3 };
  if (!hasHeader && body.length > 0 && !looksLikeDni(body[0].cells[0])) {
    return {
      rows: [],
      errors: ['La primera fila debe tener las columnas DNI, Nombre y Monto. Descargue la plantilla si no las tiene.'],
    };
  }

  const rows: WorkerDiscountRow[] = [];
  const errors: string[] = [];
  body.forEach((line) => {
    const dni = dniFromCell(cellAt(line.cells, columns.dni));
    const name = String(cellAt(line.cells, columns.name) ?? '').trim();
    const amount = moneyFromCell(cellAt(line.cells, columns.amount));
    const concept = String(cellAt(line.cells, columns.concept) ?? '').trim();
    if (!dni && amount == null && !name) return;
    if (!dni) {
      errors.push(`Fila ${line.row}: falta el DNI${name ? ` de ${name}` : ''}.`);
      return;
    }
    if (amount == null) {
      errors.push(`Fila ${line.row}: el monto de ${dni} no es un número.`);
      return;
    }
    rows.push({ dni, name, amount, concept, row: line.row });
  });
  if (rows.length === 0 && errors.length === 0) {
    errors.push('No hay filas con DNI y monto.');
  }
  return { rows, errors };
}

function mapHeaders(cells: (string | number | null)[]): { dni: number; name: number; amount: number; concept: number } {
  const index = { dni: -1, name: -1, amount: -1, concept: -1 };
  cells.forEach((cell, position) => {
    const text = fold(String(cell ?? ''));
    if (!text) return;
    if (index.dni < 0 && /(dni|documento|doc|cedula|ce)/.test(text)) index.dni = position;
    else if (index.name < 0 && /(nombre|trabajador|colaborador|apellido)/.test(text)) index.name = position;
    else if (index.amount < 0 && /(monto|descuento|importe|cantidad|soles)/.test(text)) index.amount = position;
    else if (index.concept < 0 && /(concepto|detalle|motivo|gasto|observ)/.test(text)) index.concept = position;
  });
  return index;
}

function cellAt(cells: (string | number | null)[], index: number): string | number | null {
  if (index < 0 || index >= cells.length) return '';
  return cells[index];
}

function looksLikeDni(value: string | number | null): boolean {
  return compactDni(dniFromCell(value)).length >= 6;
}

function dniFromCell(value: string | number | null | undefined): string {
  if (typeof value === 'number' && Number.isFinite(value)) {
    const digits = String(Math.trunc(Math.abs(value)));
    return digits.length > 0 && digits.length < 8 ? digits.padStart(8, '0') : digits;
  }
  return String(value ?? '').trim();
}

function moneyFromCell(value: string | number | null | undefined): number | null {
  if (typeof value === 'number') return Number.isFinite(value) ? Math.abs(value) : null;
  let text = String(value ?? '').trim().replace(/\s/g, '').replace(/s\/\.?/gi, '');
  if (!text || /^[-–—]$/.test(text)) return null;
  const lastComma = text.lastIndexOf(',');
  const lastDot = text.lastIndexOf('.');
  if (lastComma >= 0 && lastDot >= 0) {
    text = lastComma > lastDot ? text.replace(/\./g, '').replace(',', '.') : text.replace(/,/g, '');
  } else if (lastComma >= 0) {
    text = text.replace(',', '.');
  }
  const amount = Number(text.replace(/[^\d.-]/g, ''));
  if (!Number.isFinite(amount)) return null;
  return Math.abs(amount);
}

function fold(value: string): string {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
}
