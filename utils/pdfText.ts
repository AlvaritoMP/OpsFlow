import type { jsPDF } from 'jspdf';

/** Helvetica de jsPDF solo cubre WinAnsi. Un carácter fuera de ese rango
 * hace que toda la cadena se escriba como UTF-16 y se dibuje casi al doble
 * de ancho: el texto se sale de la hoja y tapa otros datos.
 */
const ASCII: Record<string, string> = {
  '\u2010': '-',
  '\u2011': '-',
  '\u2012': '-',
  '\u2013': '-',
  '\u2014': '-',
  '\u2015': '-',
  '\u2212': '-',
  '\u2018': "'",
  '\u2019': "'",
  '\u201a': "'",
  '\u201b': "'",
  '\u201c': '"',
  '\u201d': '"',
  '\u201e': '"',
  '\u201f': '"',
  '\u2026': '...',
  '\u2022': '-',
  '\u00b7': '-',
  '\u202f': ' ',
  '\u00a0': ' ',
  '\u2007': ' ',
  '\u2009': ' ',
  '\u200a': ' ',
  '\u200b': '',
  '\u200c': '',
  '\u200d': '',
  '\u2060': '',
  '\ufeff': '',
  '\u00ad': '',
  '\u2264': '<=',
  '\u2265': '>=',
  '\u2260': '!=',
  '\u2192': '->',
  '\u2190': '<-',
};

export function pdfText(value: unknown): string {
  const source = String(value ?? '');
  let out = '';
  for (const char of source) {
    const mapped = ASCII[char];
    if (mapped !== undefined) {
      out += mapped;
      continue;
    }
    const code = char.codePointAt(0) ?? 0;
    if (code === 9 || code === 10 || code === 13 || (code >= 32 && code <= 255)) {
      out += char;
      continue;
    }
    out += ' ';
  }
  return out;
}

function breakWideWords(text: string, widthOf: (value: string) => number, maxWidth: number): string {
  if (!(maxWidth > 0)) return text;
  return text
    .split(/(\s+)/)
    .map((part) => {
      if (!part || /\s/.test(part) || widthOf(part) <= maxWidth) return part;
      let line = '';
      let out = '';
      for (const char of part) {
        const next = line + char;
        if (line && widthOf(next) > maxWidth) {
          out += `${line}\n`;
          line = char;
        } else {
          line = next;
        }
      }
      return out + line;
    })
    .join('');
}

/** Ajusta medición y dibujo para que el ancho calculado coincida con lo que se ve. */
export function guardPdfText(doc: jsPDF): void {
  const rawText = doc.text.bind(doc);
  const rawWidth = doc.getTextWidth.bind(doc);
  const rawSplit = doc.splitTextToSize.bind(doc);

  doc.getTextWidth = (text: string) => rawWidth(pdfText(text));
  doc.splitTextToSize = ((text: string, maxlen: number, options?: object) => {
    const source = Array.isArray(text) ? text.map((line) => pdfText(line)).join('\n') : pdfText(text);
    const safe = breakWideWords(source, rawWidth, maxlen);
    return rawSplit(safe, maxlen, options);
  }) as jsPDF['splitTextToSize'];
  doc.text = ((text: string | string[], x: number, y: number, options?: object, transform?: unknown) => {
    const safe = Array.isArray(text) ? text.map((line) => pdfText(line)) : pdfText(text);
    if (transform !== undefined) return rawText(safe, x, y, options, transform as number);
    if (options !== undefined) return rawText(safe, x, y, options);
    return rawText(safe, x, y);
  }) as jsPDF['text'];
}
