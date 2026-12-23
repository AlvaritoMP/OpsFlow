import * as ExcelJS from 'exceljs';
import { formatPeriodLabel } from './clientBillingCalc';
import { buildClientBillingWorkbook } from './clientBillingExcel';
import type { BillingNoteSustenance } from '../services/billingNoteSustenanceService';

const Excel = excelModule(ExcelJS);
const FONT = 'Calibri';
const NAVY = 'FF1F4E79';
const INK = 'FF1F2933';
const MUTED = 'FF5B6770';
const LINE = 'FFBFCBD9';
const MONEY = '#,##0.00';

function excelModule(namespace: typeof ExcelJS): typeof ExcelJS {
  const bag = namespace as typeof ExcelJS & { default?: typeof ExcelJS; 'module.exports'?: typeof ExcelJS };
  const candidates = [namespace, bag.default, bag['module.exports']];
  for (const candidate of candidates) {
    if (candidate && typeof candidate.Workbook === 'function') return candidate;
  }
  return namespace;
}

export function billingNoteExcelFilename(note: BillingNoteSustenance['note']): string {
  const kind = note.noteKind === 'credit' ? 'Nota_credito' : 'Nota_debito';
  const safe = `${note.unitName}`.replace(/[^\w\-]+/g, '_');
  return `${kind}_${safe}.xlsx`;
}

export async function downloadBillingNoteExcel(sustenance: BillingNoteSustenance): Promise<void> {
  const workbook = await buildBillingNoteWorkbook(sustenance);
  const raw = await workbook.xlsx.writeBuffer();
  const blob = new Blob([raw as ArrayBuffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = billingNoteExcelFilename(sustenance.note);
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

export async function buildBillingNoteWorkbook(sustenance: BillingNoteSustenance): Promise<ExcelJS.Workbook> {
  const workbook = new Excel.Workbook();
  workbook.creator = 'OpsFlow';
  workbook.created = new Date();
  workbook.calcProperties.fullCalcOnLoad = true;
  const kind = sustenance.note.noteKind === 'credit' ? 'Nota de crédito' : 'Nota de débito';
  workbook.title = `${kind} · ${sustenance.note.unitName}`;

  writeSustenanceSheet(workbook, sustenance);
  await buildClientBillingWorkbook(
    {
      clientName: sustenance.source.clientName,
      unitName: sustenance.source.unitName,
      periodMonth: sustenance.source.periodMonth,
      code: sustenance.source.code || sustenance.source.billingCode,
      model: {
        ...sustenance.source.model,
        title: `Cálculo · ${[sustenance.source.code, sustenance.source.billingCode && sustenance.source.billingCode !== sustenance.source.code ? sustenance.source.billingCode : ''].filter(Boolean).join(' · ')}${sustenance.source.code || sustenance.source.billingCode ? ' · ' : ''}${sustenance.source.model.title || sustenance.source.title}${sustenance.source.osNumber ? ` · OS ${sustenance.source.osNumber}` : ''}`,
      },
      computed: sustenance.source.computed,
    },
    { workbook, sheetName: 'Calculo' }
  );
  await buildClientBillingWorkbook(
    {
      clientName: sustenance.base.clientName,
      unitName: sustenance.base.unitName,
      periodMonth: sustenance.base.periodMonth,
      code: sustenance.base.code || sustenance.base.billingCode,
      model: {
        ...sustenance.base.model,
        title: `Menos · ${[sustenance.base.code, sustenance.base.billingCode && sustenance.base.billingCode !== sustenance.base.code ? sustenance.base.billingCode : ''].filter(Boolean).join(' · ')}${sustenance.base.code || sustenance.base.billingCode ? ' · ' : ''}${sustenance.base.model.title || sustenance.base.title}${sustenance.base.osNumber ? ` · OS ${sustenance.base.osNumber}` : ''}`,
      },
      computed: sustenance.base.computed,
    },
    { workbook, sheetName: 'Menos' }
  );
  return workbook;
}

function writeSustenanceSheet(workbook: ExcelJS.Workbook, sustenance: BillingNoteSustenance) {
  const sheet = workbook.addWorksheet('Sustento', {
    views: [{ showGridLines: false }],
    properties: { defaultRowHeight: 16, tabColor: { argb: NAVY } },
    pageSetup: { orientation: 'landscape', fitToPage: true, fitToWidth: 1, paperSize: 9 },
  });
  [28, 42, 22, 22, 22, 22, 22].forEach((width, index) => {
    sheet.getColumn(index + 1).width = width;
  });

  const { note, source, base } = sustenance;
  const kind = note.noteKind === 'credit' ? 'Nota de crédito' : 'Nota de débito';
  let row = 1;
  writeTitle(sheet, row, `${kind} · sustento de la corrida`, 16);
  row += 1;
  writeText(sheet, row, note.clientName, 11, true);
  row += 1;
  writeText(sheet, row, note.itemDescription, 11, true);
  row += 1;
  writeText(sheet, row, [note.code, note.unitName, formatPeriodLabel(source.periodMonth)].filter(Boolean).join(' · '), 10, false, MUTED);
  row += 2;

  writeHeader(sheet, row, ['Lado', 'Unidad', 'Periodo', 'OS', 'Monto OS', 'Total sin IGV', 'Referencia']);
  row += 1;
  writeSide(sheet, row, 'Cálculo', source);
  row += 1;
  writeSide(sheet, row, 'Menos', base);
  row += 2;

  writeHeader(sheet, row, ['Concepto', '', 'Cálculo', 'Menos', 'Diferencia']);
  row += 1;
  note.breakdown.forEach((line) => {
    sheet.getCell(row, 1).value = line.label;
    money(sheet, row, 3, line.source);
    money(sheet, row, 4, line.base);
    money(sheet, row, 5, line.difference);
    if (line.key === 'grand') {
      sheet.getRow(row).font = { name: FONT, bold: true, color: { argb: INK } };
    }
    row += 1;
  });
  row += 1;

  const outcome =
    note.noteKind === 'credit'
      ? `Queda por emitir en nota de crédito ${Math.abs(note.amount).toFixed(2)} sin IGV.`
      : `Queda por facturar en nota de débito ${Math.abs(note.amount).toFixed(2)} sin IGV.`;
  const subtracted = base.osNumber
    ? `Se resta la OS ${base.osNumber} de ${base.unitName} (${formatPeriodLabel(base.periodMonth)}).`
    : `Se resta el cálculo de ${base.unitName} (${formatPeriodLabel(base.periodMonth)}), sin OS en OpaloSis.`;
  writeText(sheet, row, `${subtracted} ${outcome} Las hojas Calculo y Menos traen el detalle de cada liquidación.`, 10);
  row += 2;

  writeText(sheet, row, 'Personal: de dónde sale la diferencia laboral', 11, true);
  row += 1;
  writeHeader(sheet, row, ['Trabajador', 'Puesto', 'Días cálculo', 'Días menos', 'Cálculo', 'Menos', 'Diferencia']);
  row += 1;
  sustenance.workers.forEach((worker) => {
    sheet.getCell(row, 1).value = worker.name;
    sheet.getCell(row, 2).value = worker.position;
    sheet.getCell(row, 3).value = worker.sourceDays;
    sheet.getCell(row, 4).value = worker.baseDays;
    money(sheet, row, 5, worker.sourceCost);
    money(sheet, row, 6, worker.baseCost);
    money(sheet, row, 7, worker.difference);
    row += 1;
  });
  row += 1;

  if (sustenance.costs.length) {
    writeText(sheet, row, 'Coberturas, operativo y administrativo', 11, true);
    row += 1;
    writeHeader(sheet, row, ['Grupo', 'Concepto', 'Cálculo', 'Menos', 'Diferencia']);
    row += 1;
    sustenance.costs.forEach((line) => {
      sheet.getCell(row, 1).value = line.group;
      sheet.getCell(row, 2).value = line.label;
      money(sheet, row, 3, line.source);
      money(sheet, row, 4, line.base);
      money(sheet, row, 5, line.difference);
      row += 1;
    });
  }

  sheet.eachRow((excelRow) => {
    excelRow.eachCell((cell) => {
      if (!cell.font) cell.font = { name: FONT, size: 10, color: { argb: INK } };
    });
  });
}

function writeSide(
  sheet: ExcelJS.Worksheet,
  row: number,
  label: string,
  side: BillingNoteSustenance['source']
) {
  sheet.getCell(row, 1).value = label;
  sheet.getCell(row, 2).value = side.unitName;
  sheet.getCell(row, 3).value = formatPeriodLabel(side.periodMonth);
  sheet.getCell(row, 4).value = side.osNumber || 'Sin OS';
  if (side.osAmount != null) money(sheet, row, 5, side.osAmount);
  else sheet.getCell(row, 5).value = '—';
  money(sheet, row, 6, side.computed.grandTotal);
  sheet.getCell(row, 7).value = [side.code, side.billingCode && side.billingCode !== side.code ? side.billingCode : '', side.label].filter(Boolean).join(' · ');
}

function writeTitle(sheet: ExcelJS.Worksheet, row: number, text: string, size: number) {
  sheet.mergeCells(row, 1, row, 7);
  const cell = sheet.getCell(row, 1);
  cell.value = text;
  cell.font = { name: FONT, size, bold: true, color: { argb: 'FFFFFFFF' } };
  cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: NAVY } };
  sheet.getRow(row).height = 22;
}

function writeText(sheet: ExcelJS.Worksheet, row: number, text: string, size: number, bold = false, color = INK) {
  sheet.mergeCells(row, 1, row, 7);
  const cell = sheet.getCell(row, 1);
  cell.value = text;
  cell.font = { name: FONT, size, bold, color: { argb: color } };
}

function writeHeader(sheet: ExcelJS.Worksheet, row: number, headers: string[]) {
  headers.forEach((header, index) => {
    const cell = sheet.getCell(row, index + 1);
    cell.value = header;
    cell.font = { name: FONT, size: 9, bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: NAVY } };
    cell.border = { bottom: { style: 'thin', color: { argb: LINE } } };
  });
}

function money(sheet: ExcelJS.Worksheet, row: number, col: number, value: number) {
  const cell = sheet.getCell(row, col);
  cell.value = value;
  cell.numFmt = MONEY;
}
