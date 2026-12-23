import type { jsPDF } from 'jspdf';
import { describeFormula } from './billingFormulas';
import { guardPdfText } from './pdfText';
import {
  BillingComputation,
  BillingCostLine,
  BillingWorkerInput,
  ClientBillingModel,
  ComputedWorker,
  formatAttendanceRange,
  formatBillingDate,
  formatPeriodLabel,
  inclusiveDayCount,
  isHistoricalBilling,
  usesQuoteSeats,
  pen,
  presentOvertimeInNightBonus,
  resolveAttendanceWindow,
} from './clientBillingCalc';

export interface ClientBillingPdfInput {
  clientName: string;
  unitName: string;
  periodMonth: string;
  code?: string;
  model: ClientBillingModel;
  computed: BillingComputation;
}

const PAGE_W = 420;
const PAGE_H = 297;
const MARGIN = 8;
const CONTENT_W = PAGE_W - MARGIN * 2;
const FOOTER_Y = PAGE_H - 6;

const NAVY: RGB = [31, 78, 121];
const INK: RGB = [31, 41, 51];
const MUTED: RGB = [91, 103, 112];
const LINE: RGB = [191, 203, 217];
const WHITE: RGB = [255, 255, 255];
const ZEBRA: RGB = [244, 247, 251];
const SUBTOTAL: RGB = [231, 238, 245];
const ABSENCE: RGB = [154, 52, 18];
const COVERED: RGB = [4, 120, 87];

const GROUP_FILL: Record<GroupId, RGB> = {
  personal: [232, 238, 244],
  sueldo: [214, 227, 240],
  cargas: [227, 238, 220],
  costo: [253, 233, 217],
};

const GROUP_TITLE: Record<GroupId, string> = {
  personal: 'Personal',
  sueldo: 'Estructura de sueldo',
  cargas: 'Cargas sociales',
  costo: 'Costo',
};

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

const OPALO_LOGO_SRC = new URL('../assets/logo-opalo.jpg', import.meta.url).href;

type RGB = [number, number, number];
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

interface LogoMark {
  dataUrl: string;
  aspect: number;
}

class Page {
  doc: jsPDF;
  y = MARGIN;

  constructor(doc: jsPDF) {
    this.doc = doc;
  }

  ensure(height: number) {
    if (this.y + height <= PAGE_H - 10) return;
    this.doc.addPage();
    this.y = MARGIN;
  }
}

export function clientBillingPdfFilename(unitName: string, periodMonth: string): string {
  const safeName = `${unitName}-${periodMonth}`.replace(/[^\w\-]+/g, '_');
  return `Liquidacion_${safeName}.pdf`;
}

export async function downloadClientBillingPdf(input: ClientBillingPdfInput): Promise<void> {
  const doc = await buildClientBillingPdf([input]);
  doc.save(clientBillingPdfFilename(input.unitName, input.periodMonth));
}

/** PDF en Base64, sin el prefijo data:application/pdf;base64,. */
export async function clientBillingPdfBase64(sections: ClientBillingPdfInput[]): Promise<string> {
  const doc = await buildClientBillingPdf(sections);
  const uri = doc.output('datauristring');
  const comma = uri.indexOf(',');
  return (comma >= 0 ? uri.slice(comma + 1) : uri).replace(/\s/g, '');
}

export async function buildClientBillingPdf(sections: ClientBillingPdfInput[]): Promise<jsPDF> {
  const { jsPDF } = await import('jspdf');
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: [PAGE_W, PAGE_H], compress: true });
  guardPdfText(doc);
  await drawClientBillingPdfSections(doc, sections, false);
  paintFooters(doc);
  const first = sections[0];
  doc.setProperties({
    title: first ? `Liquidación ${first.unitName} ${formatPeriodLabel(first.periodMonth)}` : 'Liquidación',
    subject: 'Liquidación para facturación',
    creator: 'OpsFlow',
  });
  return doc;
}

/** Agrega las liquidaciones al PDF. Si startOnNewPage, deja intacta la hoja que ya está abierta. */
export async function appendClientBillingPdfSections(
  doc: jsPDF,
  sections: ClientBillingPdfInput[],
  startOnNewPage = true
): Promise<void> {
  await drawClientBillingPdfSections(doc, sections, startOnNewPage);
}

export function finishClientBillingPdf(doc: jsPDF): void {
  paintFooters(doc);
}

async function drawClientBillingPdfSections(
  doc: jsPDF,
  sections: ClientBillingPdfInput[],
  startOnNewPage: boolean
): Promise<void> {
  const logo = await loadLogo();
  const page = new Page(doc);
  const items = sections.length ? sections : [];
  items.forEach((section, index) => {
    if (startOnNewPage || index > 0) {
      doc.addPage();
      page.y = MARGIN;
    }
    drawSection(page, section, logo, items.length > 1 ? index + 1 : 0, items.length);
  });
}

function drawSection(page: Page, input: ClientBillingPdfInput, logo: LogoMark | null, part: number, parts: number) {
  const { doc } = page;
  const attendance = resolveAttendanceWindow(input.periodMonth, input.model.attendanceFrom, input.model.attendanceTo);
  const corteDays = inclusiveDayCount(attendance.from, attendance.to);
  const credit = input.model.opalosisIssue?.documentKind === 'credit' || !!input.model.creditNoteSourceId;
  const sign = credit ? -1 : 1;
  const client = input.clientName.trim() || input.model.title.trim() || 'Facturación';
  const title = input.model.title.trim();
  const subtitle = [
    part ? `Liquidación ${part} de ${parts}` : '',
    input.code || '',
    credit ? 'Nota de crédito' : '',
    title && title.toLocaleLowerCase() !== client.toLocaleLowerCase() ? title : '',
    input.unitName,
    formatPeriodLabel(input.periodMonth),
    usesQuoteSeats(input.model)
      ? `${isHistoricalBilling(input.model) ? 'Histórica' : 'Proyección'}${input.model.sourceQuoteCode ? ` ${input.model.sourceQuoteCode}` : ''}`
      : `Corte ${formatAttendanceRange(attendance.from, attendance.to)} (${corteDays} días)`,
  ]
    .filter(Boolean)
    .join('  ·  ');

  const bannerTop = page.y <= MARGIN ? 0 : page.y;
  const bannerH = logo ? 16 : 12;
  page.ensure(bannerH + 4);
  doc.setFillColor(...NAVY);
  doc.rect(0, bannerTop, PAGE_W, bannerH, 'F');
  if (logo) {
    const height = 10;
    const width = Math.min(36, height * logo.aspect);
    doc.addImage(logo.dataUrl, 'PNG', MARGIN, bannerTop + (bannerH - height) / 2, width, height);
  }
  doc.setTextColor(...WHITE);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  const bannerTitle = 'Liquidación para facturación';
  const bannerTitleX = logo ? MARGIN + 40 : MARGIN;
  doc.text(bannerTitle, bannerTitleX, bannerTop + bannerH / 2 + 1.5);
  const titleWidth = doc.getTextWidth(bannerTitle);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  const clientWidth = Math.max(12, PAGE_W - MARGIN - (bannerTitleX + titleWidth + 4));
  doc.text(fitText(doc, client, clientWidth), PAGE_W - MARGIN, bannerTop + bannerH / 2 + 1, { align: 'right' });
  page.y = bannerTop + bannerH + 5;

  doc.setTextColor(...INK);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  wrapped(page, subtitle, 10, INK, { bold: true, lineHeight: 4.4 });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(...MUTED);
  const service = input.model.serviceLabel || 'Servicio facturado';
  wrapped(page, service, 8, MUTED, { lineHeight: 3.8 });
  const profit = describeFormula('utilidad', input.model.formulas);
  wrapped(page, 'En soles (S/). El total mensual no incluye IGV.', 7, MUTED, { lineHeight: 3.4 });
  if (profit) wrapped(page, `Utilidad: ${profit}`, 7, MUTED, { lineHeight: 3.4 });
  page.y += 2;

  const columns = sheetColumns(input.model.rates).filter(
    (column) => !usesQuoteSeats(input.model) || column.header !== 'Cubiertas'
  );
  const workers = workerRows(input.model.workers, input.computed, input.model.rates.rollOvertimeIntoNightBonus === true);
  drawSectionBar(page, 'I. Costo de personal');
  drawPersonnelTable(page, columns, workers);
  const excluded = input.model.workers.filter((worker) => !worker.included).length;
  if (excluded > 0) {
    wrapped(page, `Fuera de esta facturación: ${excluded} trabajador${excluded === 1 ? '' : 'es'}.`, 7.5, MUTED);
  }
  if (!usesQuoteSeats(input.model)) {
    const covered = workers.reduce((total, worker) => total + worker.coveredAbsences, 0);
    const uncovered = workers.reduce((total, worker) => total + worker.absences, 0);
    if (covered > 0 || uncovered > 0) {
      wrapped(
        page,
        `Faltas cubiertas: ${formatCount(covered)}. Se restan del titular y el costo pasa a Coberturas por retenes. Faltas sin cobertura: ${formatCount(uncovered)}. Esas no se facturan.`,
        7.5,
        covered > 0 ? COVERED : MUTED
      );
    }
  }
  page.y += 2;

  const projection = usesQuoteSeats(input.model);
  if (!projection) {
    drawCostBlock(
      page,
      'II. Coberturas por retenes',
      'Subtotal coberturas',
      input.computed.coverage,
      input.computed.coverage.map((line) => ({ id: line.id, amount: line.amount })),
      input.computed.coverageTotal
    );
    page.y += 2;
  }
  drawCostBlock(page, projection ? 'II. Costo operativo' : 'III. Costo operativo', 'Subtotal operativo', input.model.operational, input.computed.operational, input.computed.operationalTotal);
  page.y += 2;
  drawCostBlock(page, projection ? 'III. Costo administrativo' : 'IV. Costo administrativo', 'Subtotal administrativo', input.model.administrative, input.computed.administrative, input.computed.adminTotal);
  page.y += 2;
  drawSectionBar(page, projection ? 'IV. Utilidad' : 'V. Utilidad');
  drawAmountLine(page, 'Utilidad', input.computed.profitAmount, false);
  drawAmountLine(page, 'Subtotal utilidad', input.computed.profitAmount, true);

  if (input.computed.discountAmount > 0) {
    const reason = String(input.model.discount?.reason || '').trim();
    drawAmountLine(page, `Descuento: ${reason || 'Sin justificación'}`, -input.computed.discountAmount, false);
  }

  page.y += 1.5;
  drawTotalLine(page, 'TOTAL MENSUAL', sign * input.computed.grandTotal, false);
  const igvRate = input.model.rates.igvRate;
  drawTotalLine(page, `IGV (${percent(igvRate)})`, sign * input.computed.igvAmount, false);
  drawTotalLine(page, 'TOTAL CON IGV', sign * input.computed.totalWithIgv, true);

  const comment = input.model.comment.trim();
  if (comment) {
    page.y += 3;
    wrapped(page, `Comentario: ${comment}`, 8, MUTED);
  }
  const notes = input.model.considerations
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);
  if (notes.length) {
    page.y += 2;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(...NAVY);
    page.ensure(5);
    doc.text('Consideraciones', MARGIN, page.y);
    page.y += 4;
    notes.forEach((line) => wrapped(page, line, 8, MUTED));
  }
}

function drawPersonnelTable(page: Page, columns: SheetColumn[], workers: WorkerRow[]) {
  const headerHeight = 11;
  drawTableHeader(page, columns, headerHeight);
  if (!workers.length) {
    wrapped(page, 'Ningún trabajador está incluido en esta facturación.', 8, MUTED);
    return;
  }
  workers.forEach((worker, index) => {
    page.ensure(4.6);
    if (page.y <= MARGIN + 1) drawTableHeader(page, columns, headerHeight);
    drawWorker(page, columns, worker, index % 2 === 1);
  });
  drawLaborSubtotal(page, columns, workers);
}

function drawTableHeader(page: Page, columns: SheetColumn[], height: number) {
  const { doc } = page;
  page.ensure(height + 4.2);
  let x = MARGIN;
  let spanStart = 0;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6);
  for (let index = 0; index <= columns.length; index += 1) {
    if (index === columns.length || columns[index].group !== columns[spanStart].group) {
      const width = columns.slice(spanStart, index).reduce((sum, column) => sum + column.width, 0);
      const group = columns[spanStart].group;
      doc.setFillColor(...GROUP_FILL[group]);
      doc.setDrawColor(...LINE);
      doc.rect(x, page.y, width, 4.2, 'FD');
      doc.setTextColor(...NAVY);
      doc.text(GROUP_TITLE[group], x + width / 2, page.y + 2.8, { align: 'center' });
      x += width;
      spanStart = index;
    }
  }
  page.y += 4.2;
  x = MARGIN;
  columns.forEach((column) => {
    doc.setFillColor(...NAVY);
    doc.rect(x, page.y, column.width, height, 'F');
    doc.setDrawColor(...LINE);
    doc.rect(x, page.y, column.width, height, 'S');
    doc.setTextColor(...WHITE);
    doc.setFontSize(5.4);
    const lines = doc.splitTextToSize(column.header, column.width - 1.2) as string[];
    const block = Math.min(lines.length, 3) * 2.1;
    let textY = page.y + (height - block) / 2 + 1.8;
    lines.slice(0, 3).forEach((line) => {
      doc.text(fitText(doc, line, column.width - 1.4), x + column.width / 2, textY, { align: 'center' });
      textY += 2.1;
    });
    x += column.width;
  });
  page.y += height;
}

function drawWorker(page: Page, columns: SheetColumn[], worker: WorkerRow, zebra: boolean) {
  const { doc } = page;
  const height = 4.6;
  let x = MARGIN;
  columns.forEach((column) => {
    doc.setFillColor(...(zebra ? ZEBRA : WHITE));
    doc.setDrawColor(...LINE);
    doc.rect(x, page.y, column.width, height, 'FD');
    const raw = column.pick(worker);
    const absence = column.header === 'Faltas' && Number(raw) > 0;
    const covered = column.header === 'Cubiertas' && Number(raw) > 0;
    const strong = column.header === 'Costo total' || absence || covered;
    doc.setFont('helvetica', strong ? 'bold' : 'normal');
    doc.setFontSize(5.5);
    doc.setTextColor(...(covered ? COVERED : absence ? ABSENCE : INK));
    const label = formatCell(raw, column.kind);
    const fitted = fitText(doc, label, column.width - 1.2);
    const pad = column.kind === 'text' ? 0.8 : column.width - 0.6;
    doc.text(fitted, x + pad, page.y + 3.1, { align: column.kind === 'text' ? 'left' : 'right' });
    x += column.width;
  });
  page.y += height;
}

function drawLaborSubtotal(page: Page, columns: SheetColumn[], workers: WorkerRow[]) {
  const { doc } = page;
  page.ensure(5.2);
  const height = 5.2;
  let x = MARGIN;
  columns.forEach((column, index) => {
    doc.setFillColor(...SUBTOTAL);
    doc.setDrawColor(...LINE);
    doc.rect(x, page.y, column.width, height, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(5.5);
    doc.setTextColor(...NAVY);
    let label = '';
    if (index === 0) label = 'Subtotal personal';
    else if (column.kind === 'int' || column.kind === 'money') {
      const sum = workers.reduce((total, worker) => total + Number(column.pick(worker) || 0), 0);
      label = formatCell(sum, column.kind);
    }
    if (label) {
      const fitted = fitText(doc, label, column.width - 1.2);
      doc.text(fitted, index === 0 ? x + 0.8 : x + column.width - 0.6, page.y + 3.5, { align: index === 0 ? 'left' : 'right' });
    }
    x += column.width;
  });
  page.y += height;
}

function drawCostBlock(
  page: Page,
  title: string,
  subtotalLabel: string,
  lines: BillingCostLine[],
  computed: { id: string; amount: number }[],
  subtotal: number
) {
  drawSectionBar(page, title);
  const amounts = new Map(computed.map((line) => [line.id, line.amount]));
  const items = lines.length ? lines : [];
  if (!items.length) {
    drawAmountLine(page, 'Sin ítems', 0, false);
  } else {
    items.forEach((line) => {
      drawAmountLine(page, costLineLabel(line), amounts.get(line.id) ?? 0, false);
    });
  }
  drawAmountLine(page, subtotalLabel, subtotal, true);
}

function drawSectionBar(page: Page, title: string) {
  const { doc } = page;
  page.ensure(6);
  doc.setFillColor(...NAVY);
  doc.rect(MARGIN, page.y, CONTENT_W, 5.4, 'F');
  doc.setTextColor(...WHITE);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.text(title, MARGIN + 1.5, page.y + 3.6);
  page.y += 5.4;
}

function drawAmountLine(page: Page, label: string, amount: number, strong: boolean) {
  const { doc } = page;
  const amountWidth = 34;
  const labelWidth = CONTENT_W - amountWidth - 4;
  doc.setFont('helvetica', strong ? 'bold' : 'normal');
  doc.setFontSize(7.5);
  const lines = doc.splitTextToSize(label, labelWidth) as string[];
  const lineHeight = 3.1;
  const textBlock = Math.max(lines.length, 1) * lineHeight;
  const height = Math.max(5, textBlock + 2.2);
  page.ensure(height);
  doc.setFillColor(...(strong ? SUBTOTAL : WHITE));
  doc.setDrawColor(...LINE);
  doc.rect(MARGIN, page.y, CONTENT_W, height, 'FD');
  doc.setTextColor(...(strong ? NAVY : INK));
  let textY = page.y + 2.7;
  lines.forEach((line) => {
    doc.text(fitText(doc, line, labelWidth), MARGIN + 1.4, textY);
    textY += lineHeight;
  });
  doc.setFillColor(...(strong ? SUBTOTAL : WHITE));
  doc.rect(MARGIN + CONTENT_W - amountWidth + 0.15, page.y + 0.2, amountWidth - 0.35, height - 0.4, 'F');
  doc.setTextColor(...(strong ? NAVY : INK));
  doc.setFont('helvetica', strong ? 'bold' : 'normal');
  doc.setFontSize(7.5);
  doc.text(fitText(doc, pen(amount), amountWidth - 2.2), MARGIN + CONTENT_W - 1.4, page.y + height / 2 + 1, { align: 'right' });
  page.y += height;
}

function drawTotalLine(page: Page, label: string, amount: number, withIgv: boolean) {
  const { doc } = page;
  const height = withIgv ? 7 : 6;
  page.ensure(height);
  doc.setFillColor(...(withIgv ? [22, 54, 92] as RGB : NAVY));
  doc.rect(MARGIN, page.y, CONTENT_W, height, 'F');
  doc.setTextColor(...WHITE);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(withIgv ? 10 : 8.5);
  doc.text(label, MARGIN + 1.6, page.y + (withIgv ? 4.6 : 4));
  doc.text(pen(amount), MARGIN + CONTENT_W - 1.6, page.y + (withIgv ? 4.6 : 4), { align: 'right' });
  page.y += height;
}

function wrapped(
  page: Page,
  text: string,
  size: number,
  color: RGB,
  options?: { bold?: boolean; lineHeight?: number; width?: number }
) {
  const { doc } = page;
  const lineHeight = options?.lineHeight ?? 3.6;
  const width = options?.width ?? CONTENT_W;
  doc.setFont('helvetica', options?.bold ? 'bold' : 'normal');
  doc.setFontSize(size);
  doc.setTextColor(...color);
  const lines = doc.splitTextToSize(text, width) as string[];
  lines.forEach((line) => {
    page.ensure(lineHeight);
    doc.text(fitText(doc, line, width), MARGIN, page.y);
    page.y += lineHeight;
  });
}

function paintFooters(doc: jsPDF) {
  const total = doc.getNumberOfPages();
  for (let index = 1; index <= total; index += 1) {
    doc.setPage(index);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(...MUTED);
    doc.text('OpsFlow · Liquidación para facturación', MARGIN, FOOTER_Y);
    doc.text(`${index} / ${total}`, PAGE_W - MARGIN, FOOTER_Y, { align: 'right' });
  }
}

function sheetColumns(rates: ClientBillingModel['rates']): SheetColumn[] {
  const money = (header: string, width: number, group: GroupId, pick: SheetColumn['pick']): SheetColumn => ({
    header,
    width,
    group,
    kind: 'money',
    pick,
  });
  const rollOvertime = rates.rollOvertimeIntoNightBonus === true;
  const nightOvertime: SheetColumn[] = rollOvertime
    ? []
    : [
        money('HE noche 25%', 14, 'sueldo', (row) => row.heNight25),
        money('HE noche 35%', 14, 'sueldo', (row) => row.heNight35),
      ];
  const columns: SheetColumn[] = [
    { header: 'Trabajador', width: 32, group: 'personal', kind: 'text', pick: (row) => row.name },
    { header: 'Puesto', width: 22, group: 'personal', kind: 'text', pick: (row) => row.position },
    { header: 'Inicio', width: 16, group: 'personal', kind: 'text', pick: (row) => row.startDate },
    { header: 'Cese', width: 16, group: 'personal', kind: 'text', pick: (row) => row.endDate },
    { header: 'Días', width: 9, group: 'personal', kind: 'int', pick: (row) => row.days },
    { header: 'Días vac.', width: 11, group: 'personal', kind: 'int', pick: (row) => row.vacationDays },
    { header: 'Faltas', width: 10, group: 'personal', kind: 'int', pick: (row) => row.absences },
    { header: 'Cubiertas', width: 12, group: 'personal', kind: 'int', pick: (row) => row.coveredAbsences },
    money('Rem. básica', 14, 'sueldo', (row) => row.basic),
    money('Asig. fam.', 13, 'sueldo', (row) => row.family),
    money('HE día 25%', 13, 'sueldo', (row) => row.he25),
    money('HE día 35%', 13, 'sueldo', (row) => row.he35),
    ...nightOvertime,
    money(rollOvertime ? 'Bono nocturno' : 'Bono noct.', rollOvertime ? 16 : 13, 'sueldo', (row) => row.night),
    money('Rem. cargas', 14, 'sueldo', (row) => row.remLlss),
    money('Cond. trab.', 13, 'sueldo', (row) => row.condition),
    money('Bonos', 12, 'sueldo', (row) => row.bonus),
    money('Rem. total', 14, 'sueldo', (row) => row.remTotal),
    money('Vacaciones', 14, 'cargas', (row) => row.vacation),
    money('Gratific.', 13, 'cargas', (row) => row.gratification),
    money('CTS', 12, 'cargas', (row) => row.cts),
    money('Feriado', 12, 'cargas', (row) => row.feria),
    money(rates.essaludMode === 'fixed' ? 'EsSalud fijo' : 'EsSalud', 13, 'cargas', (row) => row.essalud),
  ];
  if (rates.applyVidaLey) columns.push(money('Vida Ley', 12, 'cargas', (row) => row.vidaLey));
  if (rates.applySctr) columns.push(money('SCTR', 12, 'cargas', (row) => row.sctr));
  columns.push(
    money('Costo mes', 14, 'costo', (row) => row.monthly),
    money('Descuentos', 13, 'costo', (row) => row.discount),
    { header: 'Factor', width: 10, group: 'costo', kind: 'factor', pick: (row) => row.factor },
    money('Costo total', 16, 'costo', (row) => row.total)
  );
  const sum = columns.reduce((total, column) => total + column.width, 0);
  const scale = CONTENT_W / sum;
  columns.forEach((column) => {
    column.width *= scale;
  });
  return columns;
}

function workerRows(workers: BillingWorkerInput[], computed: BillingComputation, rollOvertime: boolean): WorkerRow[] {
  const lines = new Map(computed.workers.map((line) => [line.id, line]));
  return workers.filter((worker) => worker.included).map((worker) => toWorkerRow(worker, lines.get(worker.id), rollOvertime));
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

function costLineLabel(line: BillingCostLine): string {
  const base = line.description?.trim() || KIND_LABELS[line.kind] || line.kind || 'Ítem';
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
    return parts.length ? `${base} (${parts.join('; ')})` : base;
  }
  return base;
}

function formatCount(value: number): string {
  return value.toLocaleString('es-PE', { maximumFractionDigits: 2 });
}

function formatCell(value: string | number, kind: SheetColumn['kind']): string {
  if (kind === 'text') return String(value || '');
  const number = Number(value);
  if (!Number.isFinite(number)) return '';
  if (kind === 'int') return number.toLocaleString('es-PE', { maximumFractionDigits: 0 });
  if (kind === 'factor') return number.toLocaleString('es-PE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return number.toLocaleString('es-PE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function fitText(doc: jsPDF, value: string, width: number): string {
  if (!(width > 0)) return '';
  if (doc.getTextWidth(value) <= width) return value;
  const ellipsis = '...';
  if (doc.getTextWidth(ellipsis) > width) return '';
  let text = value;
  while (text.length > 0 && doc.getTextWidth(`${text}${ellipsis}`) > width) text = text.slice(0, -1);
  return text ? `${text}${ellipsis}` : '';
}

function percent(rate: number): string {
  return `${(rate * 100).toLocaleString('es-PE', { minimumFractionDigits: 0, maximumFractionDigits: 2 })}%`;
}

function loadLogo(): Promise<LogoMark | null> {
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

function cropLogo(image: HTMLImageElement): LogoMark | null {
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
      if (pixels[offset + 3] < 20) continue;
      if (pixels[offset] > 245 && pixels[offset + 1] > 245 && pixels[offset + 2] > 245) continue;
      found = true;
      if (x < minX) minX = x;
      if (y < minY) minY = y;
      if (x > maxX) maxX = x;
      if (y > maxY) maxY = y;
    }
  }
  if (!found) return { dataUrl: source.toDataURL('image/png'), aspect: width / height };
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
  return { dataUrl: out.toDataURL('image/png'), aspect: cropW / Math.max(cropH, 1) };
}
