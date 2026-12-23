import { guardPdfText, pdfText } from './pdfText';
import { BillingDifferenceLine, formatPeriodLabel, pen } from './clientBillingCalc';

export interface BillingNotePdfInput {
  noteKind: 'credit' | 'debit';
  clientName: string;
  unitName: string;
  periodMonth: string;
  title: string;
  itemDescription: string;
  sourceLabel: string;
  baseLabel: string;
  amount: number;
  signedDifference: number;
  breakdown: BillingDifferenceLine[];
}

const PAGE_W = 210;
const PAGE_H = 297;
const MARGIN = 16;
const CONTENT_W = PAGE_W - MARGIN * 2;

/** PDF en Base64, sin el prefijo data:application/pdf;base64,. */
export async function billingNotePdfBase64(input: BillingNotePdfInput): Promise<string> {
  const { jsPDF } = await import('jspdf');
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4', compress: true });
  guardPdfText(doc);

  const kind = input.noteKind === 'credit' ? 'Nota de crédito' : 'Nota de débito';
  const sign = input.noteKind === 'credit' ? -1 : 1;
  let y = 18;

  doc.setFillColor(31, 78, 121);
  doc.rect(0, 0, PAGE_W, 14, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.text(pdfText(kind), MARGIN, 9);

  y = 24;
  doc.setTextColor(31, 41, 51);
  doc.setFontSize(11);
  doc.text(pdfText(input.clientName || input.title), MARGIN, y);
  y += 6;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(91, 103, 112);
  doc.text(pdfText(`${input.unitName}  ·  ${formatPeriodLabel(input.periodMonth)}`), MARGIN, y);

  y += 10;
  doc.setTextColor(31, 41, 51);
  doc.setFont('helvetica', 'bold');
  doc.text(pdfText('Ítem'), MARGIN, y);
  y += 6;
  doc.setFont('helvetica', 'normal');
  const itemLines = doc.splitTextToSize(pdfText(input.itemDescription), CONTENT_W);
  doc.text(itemLines, MARGIN, y);
  y += itemLines.length * 5 + 4;

  doc.setTextColor(91, 103, 112);
  doc.setFontSize(9);
  const sourceLines = doc.splitTextToSize(pdfText(`Cálculo: ${input.sourceLabel}`), CONTENT_W);
  doc.text(sourceLines, MARGIN, y);
  y += sourceLines.length * 4.5;
  const baseLines = doc.splitTextToSize(pdfText(`Menos: ${input.baseLabel}`), CONTENT_W);
  doc.text(baseLines, MARGIN, y);
  y += baseLines.length * 4.5 + 8;

  doc.setTextColor(31, 41, 51);
  doc.setFontSize(10);
  doc.setFont('helvetica', 'bold');
  doc.text(pdfText('Concepto'), MARGIN, y);
  doc.text(pdfText('Diferencia'), PAGE_W - MARGIN, y, { align: 'right' });
  y += 2;
  doc.setDrawColor(191, 203, 217);
  doc.line(MARGIN, y, PAGE_W - MARGIN, y);
  y += 6;
  doc.setFont('helvetica', 'normal');

  const lines = input.breakdown.length
    ? input.breakdown
    : [{ key: 'grand', label: 'Total sin IGV', source: 0, base: 0, difference: input.signedDifference }];

  lines.forEach((line) => {
    const emphasis = line.key === 'grand';
    doc.setFont('helvetica', emphasis ? 'bold' : 'normal');
    doc.text(pdfText(line.label), MARGIN, y);
    doc.text(pdfText(pen(line.difference)), PAGE_W - MARGIN, y, { align: 'right' });
    y += 6;
  });

  y += 4;
  doc.setDrawColor(191, 203, 217);
  doc.line(MARGIN, y, PAGE_W - MARGIN, y);
  y += 8;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.text(pdfText('Total sin IGV'), MARGIN, y);
  doc.text(pdfText(pen(sign * Math.abs(input.amount))), PAGE_W - MARGIN, y, { align: 'right' });

  y += 12;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(91, 103, 112);
  const note =
    input.noteKind === 'credit'
      ? 'Esta nota de crédito reduce lo facturado. OpaloSis recibe el precio en positivo.'
      : 'Esta nota de débito aumenta lo facturado.';
  doc.text(pdfText(note), MARGIN, y);

  doc.setProperties({
    title: pdfText(`${kind} ${input.unitName} ${formatPeriodLabel(input.periodMonth)}`),
    subject: pdfText(kind),
    creator: 'OpsFlow',
  });

  const uri = doc.output('datauristring');
  const comma = uri.indexOf(',');
  const pdf = (comma >= 0 ? uri.slice(comma + 1) : uri).replace(/\s/g, '');
  if (!pdf) throw new Error('No se pudo armar el PDF de la nota. La orden no se envió.');
  return pdf;
}
