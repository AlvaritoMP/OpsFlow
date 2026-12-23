import { guardPdfText, pdfText } from './pdfText';
import { formatPeriodLabel, pen } from './clientBillingCalc';
import {
  appendClientBillingPdfSections,
  finishClientBillingPdf,
} from './clientBillingPdf';
import type { BillingNoteSustenance, BillingNoteSide } from '../services/billingNoteSustenanceService';

const PAGE_W = 420;
const PAGE_H = 297;
const MARGIN = 10;
const CONTENT_W = PAGE_W - MARGIN * 2;
const NAVY: [number, number, number] = [31, 78, 121];
const INK: [number, number, number] = [31, 41, 51];
const MUTED: [number, number, number] = [91, 103, 112];
const LINE: [number, number, number] = [191, 203, 217];

export function billingNotePdfFilename(note: BillingNoteSustenance['note']): string {
  const kind = note.noteKind === 'credit' ? 'Nota_credito' : 'Nota_debito';
  const safe = `${note.unitName}`.replace(/[^\w\-]+/g, '_');
  return `${kind}_${safe}.pdf`;
}

export async function downloadBillingNotePdf(sustenance: BillingNoteSustenance): Promise<void> {
  const doc = await buildBillingNotePdf(sustenance);
  doc.save(billingNotePdfFilename(sustenance.note));
}

/** PDF en Base64, sin el prefijo data:application/pdf;base64,. */
export async function billingNotePdfBase64(sustenance: BillingNoteSustenance): Promise<string> {
  const doc = await buildBillingNotePdf(sustenance);
  const uri = doc.output('datauristring');
  const comma = uri.indexOf(',');
  const pdf = (comma >= 0 ? uri.slice(comma + 1) : uri).replace(/\s/g, '');
  if (!pdf || !pdf.startsWith('JVBERi0')) throw new Error('No se pudo armar el PDF de sustento. La orden no se envió.');
  return pdf;
}

export async function buildBillingNotePdf(sustenance: BillingNoteSustenance) {
  const { jsPDF } = await import('jspdf');
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: [PAGE_W, PAGE_H], compress: true });
  guardPdfText(doc);
  drawCover(doc, sustenance);
  await appendClientBillingPdfSections(
    doc,
    [
      liquidationSection(sustenance.source, 'Cálculo'),
      liquidationSection(sustenance.base, 'Menos'),
    ],
    true
  );
  finishClientBillingPdf(doc);
  const kind = sustenance.note.noteKind === 'credit' ? 'Nota de crédito' : 'Nota de débito';
  doc.setProperties({
    title: pdfText(`${kind} ${sustenance.note.unitName}`),
    subject: pdfText('Sustento de corrida entre cálculos'),
    creator: 'OpsFlow',
  });
  return doc;
}

function liquidationSection(side: BillingNoteSide, role: string) {
  return {
    clientName: side.clientName,
    unitName: side.unitName,
    periodMonth: side.periodMonth,
    code: side.code || side.billingCode,
    model: {
      ...side.model,
      title: `${role} · ${[side.code, side.billingCode && side.billingCode !== side.code ? side.billingCode : ''].filter(Boolean).join(' · ')}${side.code || side.billingCode ? ' · ' : ''}${side.model.title || side.title}${side.osNumber ? ` · OS ${side.osNumber}` : ''}`,
    },
    computed: side.computed,
  };
}

function drawCover(doc: import('jspdf').jsPDF, sustenance: BillingNoteSustenance) {
  const { note, source, base } = sustenance;
  const kind = note.noteKind === 'credit' ? 'Nota de crédito' : 'Nota de débito';
  const sign = note.noteKind === 'credit' ? -1 : 1;
  let y = 0;

  doc.setFillColor(...NAVY);
  doc.rect(0, 0, PAGE_W, 16, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.text(pdfText(`${kind} · sustento de la corrida`), MARGIN, 10);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.text(pdfText(note.clientName), PAGE_W - MARGIN, 10, { align: 'right' });

  y = 24;
  doc.setTextColor(...INK);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text(pdfText(note.itemDescription), MARGIN, y);
  y += 6;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(...MUTED);
  doc.text(pdfText([note.code, note.unitName, formatPeriodLabel(source.periodMonth)].filter(Boolean).join('  ·  ')), MARGIN, y);
  y += 8;

  y = drawSideCards(doc, y, source, base);
  y = drawDifferenceTable(doc, y + 4, sustenance);
  y = drawOutcome(doc, y + 4, sustenance, kind, sign);
  y = drawWorkers(doc, y + 6, sustenance);
  drawCosts(doc, y + 6, sustenance);
}

function drawSideCards(doc: import('jspdf').jsPDF, y: number, source: BillingNoteSide, base: BillingNoteSide): number {
  const width = (CONTENT_W - 6) / 2;
  drawCard(doc, MARGIN, y, width, 'Cálculo', source);
  drawCard(doc, MARGIN + width + 6, y, width, 'Menos · OS o cálculo restado', base);
  return y + 38;
}

function drawCard(doc: import('jspdf').jsPDF, x: number, y: number, width: number, title: string, side: BillingNoteSide) {
  doc.setDrawColor(...LINE);
  doc.setFillColor(244, 247, 251);
  doc.roundedRect(x, y, width, 36, 1.5, 1.5, 'FD');
  doc.setTextColor(...NAVY);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.text(pdfText(title), x + 3, y + 6);
  doc.setTextColor(...INK);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  const lines = [
    [side.code, side.billingCode && side.billingCode !== side.code ? side.billingCode : '', `${side.unitName} · ${formatPeriodLabel(side.periodMonth)}`].filter(Boolean).join(' · '),
    side.title,
    side.osNumber ? `OS ${side.osNumber}${side.osAmount != null ? ` · enviada por ${pen(side.osAmount)}` : ''}` : 'Sin OS en OpaloSis',
    side.label,
    `Total sin IGV ${pen(side.computed.grandTotal)}`,
  ];
  lines.forEach((line, index) => {
    doc.text(pdfText(fit(doc, line, width - 6)), x + 3, y + 12 + index * 4.4);
  });
}

function drawDifferenceTable(doc: import('jspdf').jsPDF, y: number, sustenance: BillingNoteSustenance): number {
  const cols = [90, 70, 70, 70];
  const headers = ['Concepto', 'Cálculo', 'Menos', 'Diferencia'];
  y = tableHeader(doc, y, headers, cols);
  const lines = sustenance.note.breakdown.length
    ? sustenance.note.breakdown
    : [
        { key: 'labor', label: 'Costo laboral', source: sustenance.source.computed.laborTotal, base: sustenance.base.computed.laborTotal, difference: sustenance.source.computed.laborTotal - sustenance.base.computed.laborTotal },
        { key: 'grand', label: 'Total sin IGV', source: sustenance.source.computed.grandTotal, base: sustenance.base.computed.grandTotal, difference: sustenance.note.signedDifference },
      ];
  lines.forEach((line, index) => {
    y = ensure(doc, y, 6);
    if (index % 2 === 1) {
      doc.setFillColor(244, 247, 251);
      doc.rect(MARGIN, y - 4, CONTENT_W, 6, 'F');
    }
    const emphasis = line.key === 'grand';
    doc.setFont('helvetica', emphasis ? 'bold' : 'normal');
    doc.setFontSize(8);
    doc.setTextColor(...INK);
    const values = [line.label, pen(line.source), pen(line.base), pen(line.difference)];
    let x = MARGIN;
    values.forEach((value, col) => {
      doc.text(pdfText(value), col === 0 ? x + 1 : x + cols[col] - 1, y, { align: col === 0 ? 'left' : 'right' });
      x += cols[col];
    });
    y += 6;
  });
  return y;
}

function drawOutcome(
  doc: import('jspdf').jsPDF,
  y: number,
  sustenance: BillingNoteSustenance,
  kind: string,
  sign: number
): number {
  const { note, source, base } = sustenance;
  y = ensure(doc, y, 16);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(...INK);
  const subtracted = base.osNumber
    ? `Se resta la OS ${base.osNumber} de ${base.unitName} (${formatPeriodLabel(base.periodMonth)}), cálculo ${pen(base.computed.grandTotal)} sin IGV`
    : `Se resta el cálculo de ${base.unitName} (${formatPeriodLabel(base.periodMonth)}) por ${pen(base.computed.grandTotal)} sin IGV`;
  const origin = source.osNumber
    ? `contra el cálculo de ${source.unitName} (${formatPeriodLabel(source.periodMonth)}), OS ${source.osNumber}, por ${pen(source.computed.grandTotal)}`
    : `contra el cálculo de ${source.unitName} (${formatPeriodLabel(source.periodMonth)}) por ${pen(source.computed.grandTotal)}`;
  const outcome =
    note.noteKind === 'credit'
      ? `Queda por emitir en nota de crédito ${pen(sign * Math.abs(note.amount))} sin IGV.`
      : `Queda por facturar en nota de débito ${pen(Math.abs(note.amount))} sin IGV.`;
  const text = `${subtracted} ${origin}. ${kind}: ${outcome} Las hojas siguientes son el detalle de cada liquidación.`;
  const wrapped = doc.splitTextToSize(pdfText(text), CONTENT_W);
  doc.text(wrapped, MARGIN, y);
  return y + wrapped.length * 4;
}

function drawWorkers(doc: import('jspdf').jsPDF, y: number, sustenance: BillingNoteSustenance): number {
  y = ensure(doc, y, 12);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(...NAVY);
  doc.text('Personal: de dónde sale la diferencia laboral', MARGIN, y);
  y += 5;
  const cols = [90, 70, 28, 28, 40, 40, 40];
  y = tableHeader(doc, y, ['Trabajador', 'Puesto', 'Días cálc.', 'Días menos', 'Cálculo', 'Menos', 'Diferencia'], cols);
  const rows = sustenance.workers.filter((row) => Math.abs(row.difference) >= 0.005 || row.sourceCost || row.baseCost);
  if (!rows.length) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(...MUTED);
    doc.text('Ningún trabajador incluido en estos cálculos.', MARGIN, y);
    return y + 6;
  }
  rows.forEach((row, index) => {
    y = ensure(doc, y, 6);
    if (index % 2 === 1) {
      doc.setFillColor(244, 247, 251);
      doc.rect(MARGIN, y - 4, CONTENT_W, 6, 'F');
    }
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(...INK);
    const values = [
      row.name,
      row.position,
      String(row.sourceDays || 0),
      String(row.baseDays || 0),
      pen(row.sourceCost),
      pen(row.baseCost),
      pen(row.difference),
    ];
    let x = MARGIN;
    values.forEach((value, col) => {
      const align = col >= 2 ? 'right' : 'left';
      doc.text(pdfText(fit(doc, value, cols[col] - 2)), align === 'right' ? x + cols[col] - 1 : x + 1, y, { align });
      x += cols[col];
    });
    y += 5.5;
  });
  return y;
}

function drawCosts(doc: import('jspdf').jsPDF, y: number, sustenance: BillingNoteSustenance): number {
  const rows = sustenance.costs.filter((row) => Math.abs(row.difference) >= 0.005 || row.source || row.base);
  if (!rows.length) return y;
  y = ensure(doc, y, 12);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(...NAVY);
  doc.text('Coberturas, operativo y administrativo', MARGIN, y);
  y += 5;
  const cols = [70, 150, 50, 50, 50];
  y = tableHeader(doc, y, ['Grupo', 'Concepto', 'Cálculo', 'Menos', 'Diferencia'], cols);
  rows.forEach((row, index) => {
    y = ensure(doc, y, 6);
    if (index % 2 === 1) {
      doc.setFillColor(244, 247, 251);
      doc.rect(MARGIN, y - 4, CONTENT_W, 6, 'F');
    }
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(...INK);
    const values = [row.group, row.label, pen(row.source), pen(row.base), pen(row.difference)];
    let x = MARGIN;
    values.forEach((value, col) => {
      const align = col >= 2 ? 'right' : 'left';
      doc.text(pdfText(fit(doc, value, cols[col] - 2)), align === 'right' ? x + cols[col] - 1 : x + 1, y, { align });
      x += cols[col];
    });
    y += 5.5;
  });
  return y;
}

function tableHeader(doc: import('jspdf').jsPDF, y: number, headers: string[], cols: number[]): number {
  y = ensure(doc, y, 8);
  doc.setFillColor(...NAVY);
  doc.rect(MARGIN, y - 4, CONTENT_W, 6.5, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  let x = MARGIN;
  headers.forEach((header, index) => {
    const align = index === 0 || (headers.length === 5 && index === 1) || (headers.length === 7 && index < 2) ? 'left' : 'right';
    doc.text(pdfText(header), align === 'right' ? x + cols[index] - 1 : x + 1, y, { align });
    x += cols[index];
  });
  return y + 6;
}

function ensure(doc: import('jspdf').jsPDF, y: number, height: number): number {
  if (y + height <= PAGE_H - 12) return y;
  doc.addPage();
  return 16;
}

function fit(doc: import('jspdf').jsPDF, value: string, width: number): string {
  const text = pdfText(value);
  if (doc.getTextWidth(text) <= width) return text;
  let cut = text;
  while (cut.length > 1 && doc.getTextWidth(`${cut}...`) > width) cut = cut.slice(0, -1);
  return `${cut}...`;
}
