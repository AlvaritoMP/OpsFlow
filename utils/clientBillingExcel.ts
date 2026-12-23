import * as ExcelJS from 'exceljs';
import {
  BillingComputation,
  BillingCostLine,
  BillingRates,
  BillingWorkerInput,
  ClientBillingModel,
  ComputedWorker,
  formatAttendanceRange,
  formatBillingDate,
  formatPeriodLabel,
  isHistoricalBilling,
  usesQuoteSeats,
  inclusiveDayCount,
  presentOvertimeInNightBonus,
  resolveAttendanceWindow,
} from './clientBillingCalc';
import { describeFormula } from './billingFormulas';
import { attachBillingFormulaSheets, type FormulaBook } from './clientBillingExcelFormulas';

// exceljs es CommonJS. Algunos entornos lo entregan envuelto; se usa la capa que trae Workbook.
const Excel = excelModule(ExcelJS);

function excelModule(namespace: typeof ExcelJS): typeof ExcelJS {
  const bag = namespace as typeof ExcelJS & { default?: typeof ExcelJS; 'module.exports'?: typeof ExcelJS };
  const candidates = [namespace, bag.default, bag['module.exports']];
  for (const candidate of candidates) {
    if (candidate && typeof candidate.Workbook === 'function') return candidate;
  }
  return namespace;
}

export interface ClientBillingExcelInput {
  clientName: string;
  unitName: string;
  periodMonth: string;
  code?: string;
  model: ClientBillingModel;
  computed: BillingComputation;
  /** Incluye las hojas Cálculo y Parámetros, y deja los montos como fórmulas de Excel. */
  withFormulas?: boolean;
}

const FACT_SHEET = 'Facturación';
const FONT = 'Calibri';
const NAVY = 'FF1F4E79';
const INK = 'FF1F2933';
const MUTED = 'FF5B6770';
const LINE = 'FFBFCBD9';
const ZEBRAS = 'FFF4F7FB';
const SUBTOTAL = 'FFE7EEF5';
const MONEY = '#,##0.00';

const KIND_LABELS: Record<string, string> = {
  materiales: 'Materiales',
  equipos: 'Equipos',
  maquinaria: 'Maquinaria',
  supervision: 'Supervisión',
  capacitacion: 'Capacitación',
  epps_uniformes: 'Epps y Uniformes',
  otros: 'Otros',
  financiero: 'Costo financiero',
  gestion_rrhh: 'Gestión de recurso humano',
  estructura: 'Estructura',
};

type GroupId = 'personal' | 'sueldo' | 'cargas' | 'costo';

interface WorkerRow {
  name: string;
  position: string;
  startDate: string;
  endDate: string;
  days: number;
  vacationDays: number;
  absences: number;
  coveredAbsences: number;
  basic: number;
  family: number;
  he25: number;
  he35: number;
  heNight25: number;
  heNight35: number;
  night: number;
  remLlss: number;
  condition: number;
  bonus: number;
  remTotal: number;
  vacation: number;
  gratification: number;
  cts: number;
  feria: number;
  essalud: number;
  vidaLey: number;
  sctr: number;
  monthly: number;
  discount: number;
  factor: number;
  total: number;
}

interface SheetColumn {
  header: string;
  width: number;
  group: GroupId;
  kind: 'text' | 'int' | 'money' | 'factor';
  pick: (row: WorkerRow) => string | number;
}

const GROUP_TITLE: Record<GroupId, string> = {
  personal: 'Personal',
  sueldo: 'Estructura de sueldo',
  cargas: 'Cargas sociales',
  costo: 'Costo',
};

const GROUP_FILL: Record<GroupId, string> = {
  personal: 'FFE8EEF4',
  sueldo: 'FFD6E3F0',
  cargas: 'FFE3EEDC',
  costo: 'FFFDE9D9',
};

const thinBorder: Partial<ExcelJS.Borders> = {
  top: { style: 'thin', color: { argb: LINE } },
  left: { style: 'thin', color: { argb: LINE } },
  bottom: { style: 'thin', color: { argb: LINE } },
  right: { style: 'thin', color: { argb: LINE } },
};

const OPALO_LOGO_SRC = new URL('../assets/logo-opalo.jpg', import.meta.url).href;
const LOGO_MAX_WIDTH = 108;
const LOGO_MAX_HEIGHT = 40;

interface OpaloLogo {
  base64: string;
  aspect: number;
}

export function clientBillingExcelFilename(unitName: string, periodMonth: string, withFormulas = false): string {
  const safeName = `${unitName}-${periodMonth}`.replace(/[^\w\-]+/g, '_');
  return `Facturacion_${safeName}${withFormulas ? '_con_formulas' : ''}.xlsx`;
}

export async function downloadClientBillingExcel(input: ClientBillingExcelInput): Promise<void> {
  const workbook = await buildClientBillingWorkbook(input);
  const raw = await workbook.xlsx.writeBuffer();
  const blob = new Blob([raw as ArrayBuffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = clientBillingExcelFilename(input.unitName, input.periodMonth, input.withFormulas);
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

export async function buildClientBillingWorkbook(
  input: ClientBillingExcelInput,
  options?: { workbook?: ExcelJS.Workbook; sheetName?: string }
): Promise<ExcelJS.Workbook> {
  const workbook = options?.workbook || new Excel.Workbook();
  if (!options?.workbook) {
    workbook.creator = 'OpsFlow';
    workbook.created = new Date();
    workbook.calcProperties.fullCalcOnLoad = true;
    workbook.title = input.model.title || `Facturación ${input.clientName}`;
  }
  const sheetName = (options?.sheetName || FACT_SHEET).slice(0, 31);

  const sheet = workbook.addWorksheet(sheetName, {
    views: [{ showGridLines: false, zoomScale: 90 }],
    properties: { defaultRowHeight: 15, tabColor: { argb: NAVY } },
    pageSetup: {
      paperSize: 9,
      orientation: 'landscape',
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 1,
      horizontalCentered: true,
      verticalCentered: false,
      margins: { left: 0.4, right: 0.4, top: 0.48, bottom: 0.42, header: 0.18, footer: 0.2 },
    },
  });

  const rollOvertime = input.model.rates.rollOvertimeIntoNightBonus === true;
  const columns = sheetColumns(input.model.rates).filter(
    (column) => !usesQuoteSeats(input.model) || column.header !== 'Cubiertas'
  );
  const lastCol = columns.length;
  columns.forEach((column, index) => {
    sheet.getColumn(index + 1).width = column.width;
  });

  const attendance = resolveAttendanceWindow(input.periodMonth, input.model.attendanceFrom, input.model.attendanceTo);
  const corteDays = inclusiveDayCount(attendance.from, attendance.to);
  const logo = await loadOpaloLogo();
  let row = 1;
  writeBanner(sheet, row, lastCol, input.clientName || input.model.title || 'Facturación', 16, true, logo ? 44 : 24, false, INK, logo ? 2 : 1);
  if (logo) addOpaloLogo(workbook, sheet, logo);
  row += 1;
  const title = input.model.title.trim();
  const client = input.clientName.trim();
  const subtitle = [
    input.code || '',
    title && title.toLocaleLowerCase() !== client.toLocaleLowerCase() ? title : '',
    input.unitName,
    formatPeriodLabel(input.periodMonth),
    usesQuoteSeats(input.model)
      ? `${isHistoricalBilling(input.model) ? 'Histórica' : 'Proyección'}${input.model.sourceQuoteCode ? ` ${input.model.sourceQuoteCode}` : ''}`
      : `Corte ${formatAttendanceRange(attendance.from, attendance.to)} (${corteDays} días)`,
  ]
    .filter(Boolean)
    .join('  ·  ');
  writeBanner(sheet, row, lastCol, subtitle, 10, false, 18);
  row += 1;
  writeBanner(sheet, row, lastCol, input.model.serviceLabel || 'Servicio facturado', 10, false, 16, true);
  row += 1;
  writeBanner(sheet, row, lastCol, methodNote(input.model), 8, false, 18, false, MUTED);
  row += 1;
  if (input.withFormulas) {
    writeBanner(
      sheet,
      row,
      lastCol,
      'Versión con fórmulas. Personal, utilidad e IGV salen de la hoja Cálculo. Las tasas están en Parámetros: al cambiar un dato, Excel vuelve a calcular.',
      8,
      false,
      28,
      false,
      MUTED
    );
    row += 1;
  }

  const included = input.model.workers.filter((worker) => worker.included);
  const workers = workerRows(input.model.workers, input.computed, rollOvertime);
  const formulaBook: FormulaBook | null = input.withFormulas ? attachBillingFormulaSheets(workbook, input, included) : null;
  const excluded = input.model.workers.filter((worker) => !worker.included).length;

  row = writeSection(sheet, row, lastCol, 'I. Costo de personal');
  const groupRow = row;
  row += 1;
  const headerRow = row;
  row += 1;
  writeGroupHeaders(sheet, groupRow, columns);
  writeColumnHeaders(sheet, headerRow, columns);

  const firstWorkerRow = row;
  workers.forEach((worker, index) => {
    const source = included[index];
    writeWorker(sheet, row, columns, worker, index % 2 === 1, (header, value) => {
      if (!formulaBook || !source) return null;
      const formula = formulaBook.displayFormula(source.id, header, rollOvertime);
      return formula ? { formula, result: value } : null;
    });
    row += 1;
  });
  if (workers.length === 0) {
    writeBanner(sheet, row, lastCol, 'Ningún trabajador está incluido en esta facturación.', 8, false, 16, true, MUTED);
    row += 1;
  }
  const lastWorkerRow = workers.length ? row - 1 : firstWorkerRow - 1;
  const laborRow = row;
  writeLaborSubtotal(sheet, row, columns, firstWorkerRow, lastWorkerRow, workers);
  row += 1;
  if (excluded > 0) {
    writeBanner(
      sheet,
      row,
      lastCol,
      `Fuera de esta facturación: ${excluded} trabajador${excluded === 1 ? '' : 'es'}.`,
      8,
      false,
      14,
      true,
      MUTED
    );
    row += 1;
  }
  if (!usesQuoteSeats(input.model)) {
    const covered = workers.reduce((total, worker) => total + worker.coveredAbsences, 0);
    const uncovered = workers.reduce((total, worker) => total + worker.absences, 0);
    if (covered > 0 || uncovered > 0) {
      writeBanner(
        sheet,
        row,
        lastCol,
        `Faltas cubiertas: ${formatAbsenceCount(covered)}. Se restan del titular y el costo pasa a Coberturas por retenes. Faltas sin cobertura: ${formatAbsenceCount(uncovered)}. Esas no se facturan.`,
        8,
        false,
        16,
        true,
        covered > 0 ? 'FF047857' : MUTED
      );
      row += 1;
    }
  }

  const projection = usesQuoteSeats(input.model);
  let coverageSubtotalRow = 0;
  if (!projection) {
    row += 1;
    const coverageRows = writeCostBlock(
      sheet,
      row,
      lastCol,
      'II. Coberturas por retenes',
      'Subtotal coberturas',
      input.computed.coverage,
      input.computed.coverage.map((line) => ({ id: line.id, amount: line.amount, formula: false }))
    );
    coverageSubtotalRow = coverageRows.subtotalRow;
    row = coverageRows.nextRow;
  }

  row += 1;
  const operationalRows = writeCostBlock(sheet, row, lastCol, projection ? 'II. Costo operativo' : 'III. Costo operativo', 'Subtotal operativo', input.model.operational, input.computed.operational);
  row = operationalRows.nextRow;
  row += 1;
  const adminRows = writeCostBlock(sheet, row, lastCol, projection ? 'III. Costo administrativo' : 'IV. Costo administrativo', 'Subtotal administrativo', input.model.administrative, input.computed.administrative);
  row = adminRows.nextRow;

  row += 1;
  const profitRows = writeProfitBlock(sheet, row, lastCol, describeFormula('utilidad', input.model.formulas), input.computed.profitAmount, projection ? 'IV. Utilidad' : 'V. Utilidad');
  row = profitRows.nextRow;

  let discountRow = 0;
  if (input.computed.discountAmount > 0) {
    const reason = String(input.model.discount?.reason || '').trim();
    writeAmountRow(sheet, row, lastCol, `Descuento: ${reason}`, -input.computed.discountAmount, false);
    discountRow = row;
    row += 1;
  }

  const grandRow = row;
  const grandFormula = [
    cellRef(lastCol, laborRow),
    coverageSubtotalRow ? cellRef(lastCol, coverageSubtotalRow) : '',
    cellRef(lastCol, operationalRows.subtotalRow),
    cellRef(lastCol, adminRows.subtotalRow),
    cellRef(lastCol, profitRows.subtotalRow),
    discountRow ? cellRef(lastCol, discountRow) : '',
  ]
    .filter(Boolean)
    .join('+');
  writeFormulaRow(sheet, row, lastCol, 'TOTAL MENSUAL', grandFormula, input.computed.grandTotal, true);
  row += 1;

  const settlement = formulaBook?.writeSettlement({
    labor: absRef(sheetName, lastCol, laborRow),
    coverage: coverageSubtotalRow ? absRef(sheetName, lastCol, coverageSubtotalRow) : undefined,
    operational: absRef(sheetName, lastCol, operationalRows.subtotalRow),
    administrative: absRef(sheetName, lastCol, adminRows.subtotalRow),
  });
  if (settlement) {
    (adminRows.amountRows || []).forEach((line) => {
      if (!line.useFormula) return;
      const cell = sheet.getCell(line.row, lastCol);
      cell.value = { formula: settlement.financiero, result: input.computed.financialAmount };
    });
    if (profitRows.detailRow) {
      const profitCell = sheet.getCell(profitRows.detailRow, lastCol);
      profitCell.value = { formula: settlement.utilidad, result: input.computed.profitAmount };
    }
  }

  const finalized = await finalize(workbook, sheet, input, lastCol, groupRow, headerRow, grandRow, row);
  if (settlement && !(input.computed.discountAmount > 0)) {
    const igvCell = sheet.getCell(finalized.igvRow, lastCol);
    igvCell.value = { formula: settlement.igv, result: input.computed.igvAmount };
  }
  return finalized.workbook;
}

async function finalize(
  workbook: ExcelJS.Workbook,
  sheet: ExcelJS.Worksheet,
  input: ClientBillingExcelInput,
  lastCol: number,
  groupRow: number,
  headerRow: number,
  grandRow: number,
  rowAfterGrand: number
): Promise<{ workbook: ExcelJS.Workbook; igvRow: number }> {
  let row = rowAfterGrand;
  const igvRate = Number(input.model.rates.igvRate.toFixed(6));
  const igvRow = row;
  writeFormulaRow(
    sheet,
    row,
    lastCol,
    `IGV (${percent(input.model.rates.igvRate)})`,
    `${cellRef(lastCol, grandRow)}*${igvRate}`,
    input.computed.igvAmount,
    false
  );
  row += 1;
  const withIgvRow = row;
  writeFormulaRow(
    sheet,
    row,
    lastCol,
    'TOTAL CON IGV',
    `${cellRef(lastCol, grandRow)}+${cellRef(lastCol, igvRow)}`,
    input.computed.totalWithIgv,
    true
  );
  styleTotal(sheet, grandRow, lastCol, false);
  styleTotal(sheet, withIgvRow, lastCol, true);
  row += 2;

  if (input.model.comment.trim()) {
    writeBanner(sheet, row, lastCol, `Comentario: ${input.model.comment.trim()}`, 8, false, 16, true, MUTED);
    row += 1;
  }
  const notes = input.model.considerations
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);
  if (notes.length) {
    writeBanner(sheet, row, lastCol, 'Consideraciones', 8, true, 15, false, NAVY);
    row += 1;
    notes.forEach((line) => {
      writeBanner(sheet, row, lastCol, line, 8, false, 14, false, MUTED);
      row += 1;
    });
  }

  const lastRow = row - 1;
  const area = `A1:${columnLetter(lastCol)}${lastRow}`;
  sheet.pageSetup.printArea = area;
  sheet.pageSetup.printTitlesRow = `${groupRow}:${headerRow}`;
  sheet.pageSetup.orientation = 'landscape';
  sheet.pageSetup.paperSize = 9;
  sheet.pageSetup.fitToPage = true;
  sheet.pageSetup.fitToWidth = 1;
  sheet.pageSetup.fitToHeight = 1;
  sheet.pageSetup.horizontalCentered = true;
  delete (sheet.pageSetup as { scale?: number }).scale;
  sheet.headerFooter.oddFooter = '&L&8OpsFlow · Facturación&C&8Página &P de &N&R&8&D';
  sheet.headerFooter.oddHeader = `&L&8${input.clientName}&C&8${formatPeriodLabel(input.periodMonth)}&R&8${input.unitName}`;
  sheet.views = [
    {
      state: 'frozen',
      xSplit: 2,
      ySplit: headerRow,
      showGridLines: false,
      zoomScale: 90,
      activeCell: 'A1',
    },
  ];
  return { workbook, igvRow };
}

interface CostBlockRows {
  subtotalRow: number;
  nextRow: number;
  detailRow?: number;
  amountRows?: { id: string; row: number; useFormula: boolean }[];
}

function sheetColumns(rates: BillingRates): SheetColumn[] {
  const money = (header: string, width: number, group: GroupId, pick: SheetColumn['pick']): SheetColumn => ({
    header,
    width,
    group,
    kind: 'money',
    pick,
  });
  const rollOvertime = rates.rollOvertimeIntoNightBonus === true;
  const nightOvertimeColumns: SheetColumn[] = rollOvertime
    ? []
    : [
        money('HE noche 25%', 10, 'sueldo', (row) => row.heNight25),
        money('HE noche 35%', 10, 'sueldo', (row) => row.heNight35),
      ];
  const columns: SheetColumn[] = [
    { header: 'Trabajador', width: 18, group: 'personal', kind: 'text', pick: (row) => row.name },
    { header: 'Puesto', width: 14, group: 'personal', kind: 'text', pick: (row) => row.position },
    { header: 'Inicio', width: 11, group: 'personal', kind: 'text', pick: (row) => row.startDate },
    { header: 'Cese', width: 11, group: 'personal', kind: 'text', pick: (row) => row.endDate },
    { header: 'Días', width: 5.5, group: 'personal', kind: 'int', pick: (row) => row.days },
    { header: 'Días vac.', width: 8, group: 'personal', kind: 'int', pick: (row) => row.vacationDays },
    { header: 'Faltas', width: 6, group: 'personal', kind: 'int', pick: (row) => row.absences },
    { header: 'Cubiertas', width: 9, group: 'personal', kind: 'int', pick: (row) => row.coveredAbsences },
    money('Rem. básica', 9, 'sueldo', (row) => row.basic),
    money('Asig. fam.', 8.5, 'sueldo', (row) => row.family),
    money('HE día 25%', 9, 'sueldo', (row) => row.he25),
    money('HE día 35%', 9, 'sueldo', (row) => row.he35),
    ...nightOvertimeColumns,
    money(rollOvertime ? 'Bono nocturno' : 'Bono noct.', rollOvertime ? 12 : 8.5, 'sueldo', (row) => row.night),
    money('Rem. cargas', 9.5, 'sueldo', (row) => row.remLlss),
    money('Cond. trab.', 8.5, 'sueldo', (row) => row.condition),
    money('Bonos', 8.5, 'sueldo', (row) => row.bonus),
    money('Rem. total', 9.5, 'sueldo', (row) => row.remTotal),
    money('Vacaciones', 9, 'cargas', (row) => row.vacation),
    money('Gratific.', 9, 'cargas', (row) => row.gratification),
    money('CTS', 8.5, 'cargas', (row) => row.cts),
  ];
  columns.push(money('Feriado', 8.5, 'cargas', (row) => row.feria));
  columns.push(money(rates.essaludMode === 'fixed' ? 'EsSalud fijo' : 'EsSalud', 8.5, 'cargas', (row) => row.essalud));
  if (rates.applyVidaLey) columns.push(money('Vida Ley', 8.5, 'cargas', (row) => row.vidaLey));
  if (rates.applySctr) columns.push(money('SCTR', 8, 'cargas', (row) => row.sctr));
  columns.push(
    money('Costo mes', 10, 'costo', (row) => row.monthly),
    money('Descuentos', 9, 'costo', (row) => row.discount),
    { header: 'Factor', width: 6.5, group: 'costo', kind: 'factor', pick: (row) => row.factor },
    money('Costo total', 11, 'costo', (row) => row.total)
  );
  return columns;
}

function workerRows(workers: BillingWorkerInput[], computed: BillingComputation, rollOvertime: boolean): WorkerRow[] {
  const lines = new Map(computed.workers.map((line) => [line.id, line]));
  return workers
    .filter((worker) => worker.included)
    .map((worker) => {
      const line = lines.get(worker.id);
      return toWorkerRow(worker, line, rollOvertime);
    });
}

function toWorkerRow(worker: BillingWorkerInput, line: ComputedWorker | undefined, rollOvertime: boolean): WorkerRow {
  const amount = (value: number | undefined) => (Number.isFinite(value) ? (value as number) : 0);
  const overtime = presentOvertimeInNightBonus(
    {
      he25: amount(line?.he25),
      he35: amount(line?.he35),
      heNight25: amount(line?.heNight25),
      heNight35: amount(line?.heNight35),
      night: amount(line?.night),
    },
    rollOvertime
  );
  return {
    name: worker.name.trim() || 'Sin nombre',
    position: worker.position.trim(),
    startDate: formatBillingDate(worker.startDate),
    endDate: formatBillingDate(worker.endDate),
    days: amount(worker.daysWorked),
    vacationDays: amount(worker.vacationDays),
    absences: amount(worker.absenceDays),
    coveredAbsences: amount(worker.coveredAbsenceDays),
    basic: amount(line?.basic),
    family: amount(worker.familyAllowance),
    he25: overtime.he25,
    he35: overtime.he35,
    heNight25: overtime.heNight25,
    heNight35: overtime.heNight35,
    night: overtime.night,
    remLlss: amount(line?.remLlss),
    condition: amount(worker.workCondition),
    bonus: amount(worker.bonus),
    remTotal: amount(line?.remTotal),
    vacation: amount(line?.vacation),
    gratification: amount(line?.gratification),
    cts: amount(line?.cts),
    feria: amount(line?.feria),
    essalud: amount(line?.essalud),
    vidaLey: amount(line?.vidaLey),
    sctr: amount(line?.sctr),
    monthly: amount(line?.monthlyCost),
    discount: amount(worker.discount),
    factor: amount(worker.factor),
    total: amount(line?.totalCost),
  };
}

function formatAbsenceCount(value: number): string {
  return value.toLocaleString('es-PE', { maximumFractionDigits: 2 });
}

function writeBanner(
  sheet: ExcelJS.Worksheet,
  rowNumber: number,
  lastCol: number,
  text: string,
  size: number,
  bold: boolean,
  height: number,
  italic = false,
  color = INK,
  startCol = 1
) {
  const row = sheet.getRow(rowNumber);
  row.height = height;
  const textCol = Math.min(Math.max(startCol, 1), lastCol);
  for (let col = 1; col <= lastCol; col += 1) {
    const cell = row.getCell(col);
    cell.value = col === textCol ? text : null;
    cell.font = { name: FONT, size, bold, italic, color: { argb: color } };
    cell.alignment = { vertical: 'middle', horizontal: 'left', wrapText: size < 16 };
  }
  if (lastCol > textCol) sheet.mergeCells(rowNumber, textCol, rowNumber, lastCol);
}

function loadOpaloLogo(): Promise<OpaloLogo | null> {
  if (typeof document === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    const image = new Image();
    image.onload = () => {
      try {
        resolve(cropLogo(image));
      } catch {
        resolve(null);
      }
    };
    image.onerror = () => resolve(null);
    image.src = OPALO_LOGO_SRC;
  });
}

function cropLogo(image: HTMLImageElement): OpaloLogo | null {
  const width = image.naturalWidth || image.width || 0;
  const height = image.naturalHeight || image.height || 0;
  if (!width || !height) return null;
  const source = document.createElement('canvas');
  source.width = width;
  source.height = height;
  const sourceCtx = source.getContext('2d');
  if (!sourceCtx) return null;
  sourceCtx.drawImage(image, 0, 0);
  const pixels = sourceCtx.getImageData(0, 0, width, height).data;
  let minX = width;
  let minY = height;
  let maxX = 0;
  let maxY = 0;
  let found = false;
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const offset = (y * width + x) * 4;
      const alpha = pixels[offset + 3];
      if (alpha < 20) continue;
      if (pixels[offset] > 245 && pixels[offset + 1] > 245 && pixels[offset + 2] > 245) continue;
      found = true;
      if (x < minX) minX = x;
      if (y < minY) minY = y;
      if (x > maxX) maxX = x;
      if (y > maxY) maxY = y;
    }
  }
  if (!found) return { base64: source.toDataURL('image/png'), aspect: width / height };
  const pad = Math.max(2, Math.round(Math.min(width, height) * 0.02));
  minX = Math.max(0, minX - pad);
  minY = Math.max(0, minY - pad);
  maxX = Math.min(width - 1, maxX + pad);
  maxY = Math.min(height - 1, maxY + pad);
  const cropW = maxX - minX + 1;
  const cropH = maxY - minY + 1;
  const out = document.createElement('canvas');
  out.width = cropW;
  out.height = cropH;
  const outCtx = out.getContext('2d');
  if (!outCtx) return null;
  outCtx.fillStyle = '#ffffff';
  outCtx.fillRect(0, 0, cropW, cropH);
  outCtx.drawImage(source, minX, minY, cropW, cropH, 0, 0, cropW, cropH);
  return { base64: out.toDataURL('image/png'), aspect: cropW / Math.max(cropH, 1) };
}

function addOpaloLogo(workbook: ExcelJS.Workbook, sheet: ExcelJS.Worksheet, logo: OpaloLogo) {
  const aspect = logo.aspect > 0.2 && logo.aspect < 12 ? logo.aspect : 2.9;
  let height = LOGO_MAX_HEIGHT;
  let width = height * aspect;
  if (width > LOGO_MAX_WIDTH) {
    width = LOGO_MAX_WIDTH;
    height = width / aspect;
  }
  const rowHeight = sheet.getRow(1).height || 44;
  const rowPx = (rowHeight * 96) / 72;
  const topPx = Math.max(2, (rowPx - height) / 2);
  const imageId = workbook.addImage({ base64: logo.base64, extension: 'png' });
  sheet.addImage(imageId, {
    tl: { col: 0.08, row: topPx / rowPx },
    ext: { width: Math.round(width), height: Math.round(height) },
    editAs: 'oneCell',
  });
}

function writeSection(sheet: ExcelJS.Worksheet, rowNumber: number, lastCol: number, title: string): number {
  const row = sheet.getRow(rowNumber);
  row.height = 18;
  for (let col = 1; col <= lastCol; col += 1) {
    const cell = row.getCell(col);
    cell.value = col === 1 ? title : null;
    cell.font = { name: FONT, size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = solid(NAVY);
    cell.alignment = { vertical: 'middle', horizontal: 'left' };
  }
  if (lastCol > 1) sheet.mergeCells(rowNumber, 1, rowNumber, lastCol);
  return rowNumber + 1;
}

function writeGroupHeaders(sheet: ExcelJS.Worksheet, rowNumber: number, columns: SheetColumn[]) {
  const row = sheet.getRow(rowNumber);
  row.height = 16;
  let spanStart = 0;
  for (let index = 0; index <= columns.length; index += 1) {
    if (index === columns.length || columns[index].group !== columns[spanStart].group) {
      const group = columns[spanStart].group;
      for (let col = spanStart + 1; col <= index; col += 1) {
        const cell = row.getCell(col);
        cell.value = col === spanStart + 1 ? GROUP_TITLE[group] : null;
        cell.font = { name: FONT, size: 8, bold: true, color: { argb: NAVY } };
        cell.fill = solid(GROUP_FILL[group]);
        cell.alignment = { vertical: 'middle', horizontal: 'center' };
        cell.border = thinBorder;
      }
      if (index > spanStart + 1) sheet.mergeCells(rowNumber, spanStart + 1, rowNumber, index);
      spanStart = index;
    }
  }
}

function writeColumnHeaders(sheet: ExcelJS.Worksheet, rowNumber: number, columns: SheetColumn[]) {
  const row = sheet.getRow(rowNumber);
  row.height = 28;
  columns.forEach((column, index) => {
    const cell = row.getCell(index + 1);
    cell.value = column.header;
    cell.font = { name: FONT, size: 8, bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = solid(NAVY);
    cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
    cell.border = thinBorder;
  });
}

function writeWorker(
  sheet: ExcelJS.Worksheet,
  rowNumber: number,
  columns: SheetColumn[],
  worker: WorkerRow,
  zebra: boolean,
  formulaAt?: (header: string, value: number) => { formula: string; result: number } | null
) {
  const row = sheet.getRow(rowNumber);
  row.height = 16;
  columns.forEach((column, index) => {
    const cell = row.getCell(index + 1);
    const value = column.pick(worker);
    const linked = formulaAt?.(column.header, typeof value === 'number' ? value : 0);
    cell.value = linked ?? value;
    if (column.header === 'Inicio' || column.header === 'Cese') cell.numFmt = '@';
    cell.font = {
      name: FONT,
      size: 8,
      color: { argb: column.header === 'Cubiertas' && Number(value) > 0 ? 'FF047857' : column.header === 'Faltas' && Number(value) > 0 ? 'FF9A3412' : INK },
      bold: column.header === 'Costo total' || ((column.header === 'Faltas' || column.header === 'Cubiertas') && Number(value) > 0),
    };
    cell.alignment = {
      vertical: 'middle',
      horizontal: column.kind === 'text' ? 'left' : 'right',
      shrinkToFit: true,
    };
    cell.border = thinBorder;
    if (zebra) cell.fill = solid(ZEBRAS);
    if (column.kind === 'money') cell.numFmt = MONEY;
    if (column.kind === 'int') cell.numFmt = '#,##0';
    if (column.kind === 'factor') cell.numFmt = '0.00';
  });
}

function paintSubtotalLine(sheet: ExcelJS.Worksheet, rowNumber: number, columnCount: number) {
  const row = sheet.getRow(rowNumber);
  row.height = 18;
  for (let col = 1; col <= columnCount; col += 1) {
    const cell = row.getCell(col);
    cell.fill = solid(SUBTOTAL);
    cell.border = thinBorder;
    cell.font = { name: FONT, size: 8, bold: true, color: { argb: NAVY } };
    cell.alignment = { vertical: 'middle', horizontal: col === 1 ? 'left' : 'right' };
  }
}

function writeLaborSubtotal(
  sheet: ExcelJS.Worksheet,
  rowNumber: number,
  columns: SheetColumn[],
  firstRow: number,
  lastRow: number,
  workers: WorkerRow[]
) {
  paintSubtotalLine(sheet, rowNumber, columns.length);
  columns.forEach((column, index) => {
    const cell = sheet.getCell(rowNumber, index + 1);
    if (index === 0) {
      cell.value = 'Subtotal personal';
      return;
    }
    if (firstRow > lastRow) {
      if (column.header === 'Costo total') {
        cell.value = 0;
        cell.numFmt = MONEY;
      }
      return;
    }
    if (column.kind === 'text' || column.kind === 'factor') return;
    const result = workers.reduce((sum, worker) => sum + Number(column.pick(worker) || 0), 0);
    cell.value = { formula: `SUM(${cellRef(index + 1, firstRow)}:${cellRef(index + 1, lastRow)})`, result };
    cell.numFmt = column.kind === 'int' ? '#,##0' : MONEY;
  });
}

function costLineLabel(line: BillingCostLine): string {
  const baseLabel = line.description?.trim() || KIND_LABELS[line.kind] || line.kind || 'Ítem';
  if (Array.isArray(line.detail) && line.detail.length > 0) {
    const parts = line.detail
      .map((item) => {
        const name = item.concept?.trim() || 'Ítem';
        const quantity = Number(item.quantity) || 0;
        const unitCost = Number(item.unitCost) || 0;
        if (!item.concept?.trim() && !quantity && !unitCost) return '';
        return `${name} ${quantity} × ${unitCost}`;
      })
      .filter(Boolean);
    return parts.length ? `${baseLabel} (${parts.join('; ')})` : baseLabel;
  }
  if (line.quantity == null && line.unitPrice == null && line.frequency == null) return baseLabel;
  return `${baseLabel} (${Number(line.quantity) || 0} × ${Number(line.unitPrice) || 0} × ${Number(line.frequency) || 0})`;
}

function writeCostBlock(
  sheet: ExcelJS.Worksheet,
  rowNumber: number,
  lastCol: number,
  title: string,
  subtotalLabel: string,
  lines: BillingCostLine[],
  computed: { id: string; amount: number; formula?: boolean }[]
): CostBlockRows {
  let row = writeSection(sheet, rowNumber, lastCol, title);
  const amounts = new Map(computed.map((line) => [line.id, line]));
  const items = lines.length ? lines : [{ id: 'empty', kind: 'otros', description: 'Sin ítems', amount: 0 }];
  const firstItem = row;
  const amountRows: { id: string; row: number; useFormula: boolean }[] = [];
  items.forEach((line) => {
    const info = line.id === 'empty' ? undefined : amounts.get(line.id);
    const amount = info?.amount ?? line.amount ?? 0;
    const label = costLineLabel(line);
    writeAmountRow(sheet, row, lastCol, label, amount, false);
    amountRows.push({ id: line.id, row, useFormula: info?.formula === true });
    row += 1;
  });
  const lastItem = row - 1;
  const subtotal = items.reduce((sum, line) => sum + (line.id === 'empty' ? 0 : amounts.get(line.id)?.amount ?? line.amount ?? 0), 0);
  writeCategorySubtotal(
    sheet,
    row,
    lastCol,
    subtotalLabel,
    `SUM(${cellRef(lastCol, firstItem)}:${cellRef(lastCol, lastItem)})`,
    subtotal
  );
  const subtotalRow = row;
  return { subtotalRow, nextRow: row + 1, amountRows };
}

function writeProfitBlock(
  sheet: ExcelJS.Worksheet,
  rowNumber: number,
  lastCol: number,
  label: string,
  amount: number,
  title = 'IV. Utilidad'
): CostBlockRows {
  let row = writeSection(sheet, rowNumber, lastCol, title);
  const detailRow = row;
  writeAmountRow(sheet, row, lastCol, label, amount, false);
  row += 1;
  writeCategorySubtotal(sheet, row, lastCol, 'Subtotal utilidad', cellRef(lastCol, detailRow), amount);
  return { subtotalRow: row, detailRow, nextRow: row + 1 };
}

function writeCategorySubtotal(
  sheet: ExcelJS.Worksheet,
  rowNumber: number,
  lastCol: number,
  label: string,
  formula: string,
  result: number
) {
  paintSubtotalLine(sheet, rowNumber, lastCol);
  const labelCell = sheet.getCell(rowNumber, 1);
  labelCell.value = label;
  labelCell.alignment = { vertical: 'middle', horizontal: 'left', shrinkToFit: true };
  const amount = sheet.getCell(rowNumber, lastCol);
  amount.value = { formula, result };
  amount.numFmt = MONEY;
  amount.alignment = { vertical: 'middle', horizontal: 'right' };
}

function writeAmountRow(sheet: ExcelJS.Worksheet, rowNumber: number, lastCol: number, label: string, amount: number, strong: boolean) {
  const row = sheet.getRow(rowNumber);
  row.height = strong ? 20 : 16;
  for (let col = 1; col <= lastCol; col += 1) {
    const cell = row.getCell(col);
    cell.font = { name: FONT, size: 8, bold: strong, color: { argb: strong ? 'FFFFFFFF' : INK } };
    cell.alignment = { vertical: 'middle', horizontal: col === lastCol ? 'right' : 'left', shrinkToFit: true };
    cell.border = thinBorder;
    if (strong) cell.fill = solid(NAVY);
    if (col === 1) cell.value = label;
    if (col === lastCol) {
      cell.value = amount;
      cell.numFmt = MONEY;
    }
  }
  if (lastCol > 2) sheet.mergeCells(rowNumber, 1, rowNumber, lastCol - 1);
}

function writeFormulaRow(
  sheet: ExcelJS.Worksheet,
  rowNumber: number,
  lastCol: number,
  label: string,
  formula: string,
  result: number,
  strong: boolean
) {
  writeAmountRow(sheet, rowNumber, lastCol, label, result, strong);
  const cell = sheet.getCell(rowNumber, lastCol);
  cell.value = { formula, result };
  cell.numFmt = MONEY;
}

function styleTotal(sheet: ExcelJS.Worksheet, rowNumber: number, lastCol: number, withIgv: boolean) {
  const row = sheet.getRow(rowNumber);
  row.height = withIgv ? 22 : 20;
  for (let col = 1; col <= lastCol; col += 1) {
    const cell = row.getCell(col);
    cell.font = { name: FONT, size: withIgv ? 12 : 11, bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = solid(withIgv ? 'FF16365C' : NAVY);
    cell.alignment = { vertical: 'middle', horizontal: col === lastCol ? 'right' : 'left' };
    cell.border = thinBorder;
  }
}

function methodNote(model: ClientBillingModel): string {
  const formulas = model.formulas;
  const parts = [
    'En soles (S/). El total mensual no incluye IGV.',
    `Vacaciones: ${describeFormula('vacaciones', formulas)}`,
    `Gratificación: ${describeFormula('gratificacion', formulas)}`,
    `CTS: ${describeFormula('cts', formulas)}`,
    `Feriados: ${describeFormula('feriado', formulas)}`,
    `EsSalud: ${describeFormula('essalud', formulas)}`,
    `Base de EsSalud: ${describeFormula('baseEssalud', formulas)}`,
    `Vida Ley: ${describeFormula('vidaLey', formulas)}`,
    `SCTR: ${describeFormula('sctr', formulas)}`,
    `Sueldo de vacaciones: ${describeFormula('sueldoVacaciones', formulas)}`,
  ];
  return parts.join(' · ');
}

function percent(rate: number, digits = 2): string {
  return `${(rate * 100).toLocaleString('es-PE', { minimumFractionDigits: 0, maximumFractionDigits: digits })}%`;
}

function solid(argb: string): ExcelJS.Fill {
  return { type: 'pattern', pattern: 'solid', fgColor: { argb } };
}

function columnLetter(col: number): string {
  let value = col;
  let letters = '';
  while (value > 0) {
    const mod = (value - 1) % 26;
    letters = String.fromCharCode(65 + mod) + letters;
    value = Math.floor((value - 1) / 26);
  }
  return letters;
}

function cellRef(col: number, row: number): string {
  return `${columnLetter(col)}${row}`;
}

function absRef(sheetName: string, col: number, row: number): string {
  return `'${sheetName.replace(/'/g, "''")}'!$${columnLetter(col)}$${row}`;
}
