import { jsPDF } from 'jspdf';
import { finish, type PdfResult } from './result';
import { toWinAnsi } from './win-ansi';

const PAGE_MARGIN = 56; // pt (~2 cm)

/** `monospace` keeps the columns of source code, logs and configuration files. */
export function textToPdf(text: string, { monospace = false } = {}): PdfResult {
  const fontSize = monospace ? 9 : 11;
  const lineHeight = fontSize * (monospace ? 1.35 : 1.45);
  const pdf = new jsPDF({ unit: 'pt', format: 'a4' });
  pdf.setFont(monospace ? 'courier' : 'helvetica', 'normal');
  pdf.setFontSize(fontSize);
  pdf.setTextColor(20, 20, 20);

  const pageWidth = pdf.internal.pageSize.getWidth();
  const pageHeight = pdf.internal.pageSize.getHeight();
  const maxWidth = pageWidth - PAGE_MARGIN * 2;
  const bottom = pageHeight - PAGE_MARGIN;

  const source = toWinAnsi(text.replace(/\r\n?/g, '\n').replace(/\t/g, '    '));
  let y = PAGE_MARGIN + fontSize;

  for (const paragraph of source.split('\n')) {
    const lines: string[] = paragraph === '' ? [''] : pdf.splitTextToSize(paragraph, maxWidth);
    for (const line of lines) {
      if (y > bottom) {
        pdf.addPage();
        y = PAGE_MARGIN + fontSize;
      }
      if (line) pdf.text(line, PAGE_MARGIN, y);
      y += lineHeight;
    }
  }

  return finish(pdf);
}
