/** @jest-environment node */
import { buildLines, buildParagraphs, buildTable, pageText, paragraphRuns, parseCell, type TextPiece } from '../pdf-layout';

const piece = (text: string, x: number, y: number, extra: Partial<TextPiece> = {}): TextPiece => ({
  text,
  x,
  y,
  width: text.length * 5.5,
  size: 11,
  bold: false,
  italic: false,
  family: 'sans',
  ...extra,
});

describe('buildLines', () => {
  it('orders pieces into lines, adds missing spaces and keeps styles as runs', () => {
    const lines = buildLines([
      piece('mundo', 100, 101),
      piece('Olá', 72, 100, { bold: true, width: 20 }),
      piece('Segunda linha', 72, 120),
    ]);
    expect(lines).toHaveLength(2);
    expect(lines[0].segments[0].runs).toEqual([
      expect.objectContaining({ text: 'Olá', bold: true }),
      expect.objectContaining({ text: ' mundo', bold: false }),
    ]);
  });

  it('splits a line at wide gaps into segments', () => {
    // pdf.js fills the gap with a wide whitespace piece.
    const [line] = buildLines([piece('Nome', 72, 100), piece(' ', 94, 100, { width: 206 }), piece('Valor', 300, 100)]);
    expect(line.segments.map((s) => s.runs[0].text)).toEqual(['Nome', 'Valor']);
  });
});

describe('buildParagraphs', () => {
  it('joins wrapped lines, rejoins hyphenated words and spots centred titles', () => {
    const lines = buildLines([
      piece('Título', 270, 60, { size: 16, width: 55 }),
      piece('Este é um parágrafo que conti-', 72, 100, { width: 450 }),
      piece('nua na linha seguinte.', 72, 114, { width: 300 }),
      piece('Outro parágrafo.', 72, 150),
    ]);
    const paragraphs = buildParagraphs(lines, 595);
    expect(paragraphs.map((p) => p.align)).toEqual(['center', 'left', 'left']);
    expect(paragraphRuns(paragraphs[1]).map((r) => r.text).join('')).toBe('Este é um parágrafo que continua na linha seguinte.');
    expect(pageText(lines, 595)).toBe('Título\n\nEste é um parágrafo que continua na linha seguinte.\n\nOutro parágrafo.');
  });
});

describe('buildTable', () => {
  it('lines up cells in columns, including right-aligned numbers', () => {
    const lines = buildLines([
      piece('Extrato', 50, 80, { width: 200 }),
      piece('Data', 50, 100),
      piece('Descrição', 150, 100),
      piece('Valor', 400, 100),
      piece('01/02/2026', 50, 115),
      piece('Mercado', 150, 115),
      piece('1.234,56', 396, 115),
      piece('03/02/2026', 50, 130),
      piece('Padaria', 150, 130),
      piece('9,90', 418, 130),
      piece('Total do mês com uma descrição bem longa que atravessa a página', 50, 160, { width: 420 }),
    ]);
    const { rows } = buildTable(lines);
    expect(rows[0]).toEqual(['Extrato', '', '']);
    rows.shift();
    expect(rows.slice(0, 3)).toEqual([
      ['Data', 'Descrição', 'Valor'],
      ['01/02/2026', 'Mercado', '1.234,56'],
      ['03/02/2026', 'Padaria', '9,90'],
    ]);
    expect(rows[3][0]).toMatch(/^Total do mês/);
  });
});

describe('parseCell', () => {
  it('reads Brazilian numbers, money, percentages and dates', () => {
    expect(parseCell('1.234,56')).toBe(1234.56);
    expect(parseCell('42')).toBe(42);
    expect(parseCell('R$ 99,90')).toEqual({ value: 99.9, format: '"R$" #,##0.00' });
    expect(parseCell('-R$ 10,00')).toEqual({ value: -10, format: '"R$" #,##0.00' });
    expect(parseCell('15,5%')).toEqual({ value: 0.155, format: '0.##%' });
    expect(parseCell('31/12/2026')).toEqual({ date: new Date(Date.UTC(2026, 11, 31)) });
    expect(parseCell('01310-100')).toBe('01310-100');
    expect(parseCell('007')).toBe('007');
    expect(parseCell('Mercado')).toBe('Mercado');
  });
});
