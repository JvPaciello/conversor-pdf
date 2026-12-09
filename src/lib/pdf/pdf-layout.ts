/**
 * Rebuilds lines, paragraphs and table cells from the positioned text pieces
 * pdf.js extracts from a page. Coordinates are in points, origin at the top
 * left of the page as shown, y growing downwards.
 */

export interface TextPiece {
  text: string;
  x: number;
  /** Top of the text box. */
  y: number;
  width: number;
  /** Font size (box height). */
  size: number;
  bold: boolean;
  italic: boolean;
  /** Generic family for output fonts. */
  family: 'sans' | 'serif' | 'mono';
  /** Font name from the file, when known ("Calibri"). */
  font?: string;
}

export interface Run {
  text: string;
  size: number;
  bold: boolean;
  italic: boolean;
  family: TextPiece['family'];
  font?: string;
}

export interface Line {
  x: number;
  y: number;
  /** Right edge. */
  right: number;
  size: number;
  /** Text segments separated by wide gaps (table cells, tab stops). */
  segments: Segment[];
}

export interface Segment {
  x: number;
  right: number;
  runs: Run[];
}

export interface Paragraph {
  kind: 'text';
  x: number;
  y: number;
  /** Bottom of the last line. */
  bottom: number;
  size: number;
  align: 'left' | 'center' | 'right';
  /** Lines, each a list of segments; joined with spaces into one paragraph unless `keepLines`. */
  lines: Line[];
}

/** Text of a segment. */
export const segmentText = (s: Segment) => s.runs.map((r) => r.text).join('');
export const lineText = (l: Line, gap = '\t') => l.segments.map(segmentText).join(gap);

const sameStyle = (a: Run, b: Run) =>
  a.bold === b.bold && a.italic === b.italic && a.family === b.family && a.font === b.font && Math.abs(a.size - b.size) < 0.6;

function addRun(runs: Run[], run: Run) {
  const last = runs[runs.length - 1];
  if (last && sameStyle(last, run)) last.text += run.text;
  else runs.push({ ...run });
}

/** Groups pieces into lines, top to bottom, and each line into segments. */
export function buildLines(pieces: TextPiece[]): Line[] {
  // pdf.js fills gaps (between words, and between table columns) with whitespace
  // pieces; spaces are put back from the gaps themselves, so they are dropped.
  const sorted = pieces
    .filter((p) => p.text.trim().length > 0 && p.size > 0)
    .sort((a, b) => a.y + a.size / 2 - (b.y + b.size / 2) || a.x - b.x);

  // Rows: pieces whose vertical middles are close.
  const rows: TextPiece[][] = [];
  for (const piece of sorted) {
    const mid = piece.y + piece.size / 2;
    const row = rows.find((r) => {
      const ref = r[0];
      return Math.abs(ref.y + ref.size / 2 - mid) < Math.min(ref.size, piece.size) * 0.45;
    });
    if (row) row.push(piece);
    else rows.push([piece]);
  }

  const lines: Line[] = [];
  for (const row of rows) {
    row.sort((a, b) => a.x - b.x);
    const size = median(row.map((p) => p.size));
    const segments: Segment[] = [];
    let current: Segment | null = null;
    let prevRight = -Infinity;
    for (const piece of row) {
      if (!piece.text.trim() && current === null) continue;
      const gap = piece.x - prevRight;
      if (!current || gap > size * 1.2) {
        if (current) trimSegment(current);
        current = { x: piece.x, right: piece.x + piece.width, runs: [] };
        segments.push(current);
      } else {
        const lastRun = current.runs[current.runs.length - 1];
        const needsSpace = gap > size * 0.15 && lastRun && !/\s$/.test(lastRun.text) && !/^\s/.test(piece.text);
        if (needsSpace) addRun(current.runs, { ...runOf(piece), text: ' ' });
      }
      addRun(current.runs, runOf(piece));
      current.right = Math.max(current.right, piece.x + piece.width);
      prevRight = Math.max(prevRight, piece.x + piece.width);
    }
    if (current) trimSegment(current);
    const kept = segments.filter((s) => segmentText(s).trim());
    if (kept.length === 0) continue;
    lines.push({
      x: kept[0].x,
      y: Math.min(...row.map((p) => p.y)),
      right: Math.max(...kept.map((s) => s.right)),
      size,
      segments: kept,
    });
  }
  return lines.sort((a, b) => a.y - b.y || a.x - b.x);
}

const runOf = (p: TextPiece): Run => ({ text: p.text, size: p.size, bold: p.bold, italic: p.italic, family: p.family, font: p.font });

function trimSegment(segment: Segment) {
  const runs = segment.runs;
  while (runs.length && !runs[0].text.trim()) runs.shift();
  while (runs.length && !runs[runs.length - 1].text.trim()) runs.pop();
  if (runs.length) {
    runs[0].text = runs[0].text.trimStart();
    runs[runs.length - 1].text = runs[runs.length - 1].text.trimEnd();
  }
}

function median(values: number[]) {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)] ?? 0;
}

/**
 * Joins lines into paragraphs: same size, similar left edge, and a vertical
 * gap no larger than normal line spacing. Lines with several segments (tables,
 * tab-separated columns) stay paragraphs of their own.
 */
export function buildParagraphs(lines: Line[], pageWidth: number): Paragraph[] {
  const paragraphs: Paragraph[] = [];
  const align = (l: Line): Paragraph['align'] => {
    const left = l.x;
    const right = pageWidth - l.right;
    const width = l.right - l.x;
    if (width < pageWidth * 0.75 && Math.abs(left - right) < pageWidth * 0.03 && left > pageWidth * 0.12) return 'center';
    if (right < pageWidth * 0.15 && left > pageWidth * 0.45) return 'right';
    return 'left';
  };

  for (const line of lines) {
    const prev = paragraphs[paragraphs.length - 1];
    const last = prev?.lines[prev.lines.length - 1];
    const lineAlign = align(line);
    const fits =
      prev &&
      last &&
      line.segments.length === 1 &&
      last.segments.length === 1 &&
      Math.abs(line.size - last.size) < 0.6 &&
      line.y - last.y < last.size * 1.75 &&
      line.y > last.y &&
      lineAlign === prev.align &&
      (lineAlign !== 'left' || Math.abs(line.x - prev.x) < last.size * 2.5 || (prev.lines.length === 1 && line.x < prev.x));
    if (fits) {
      prev.lines.push(line);
      prev.bottom = line.y + line.size;
      prev.x = Math.min(prev.x, line.x);
    } else {
      paragraphs.push({ kind: 'text', x: line.x, y: line.y, bottom: line.y + line.size, size: line.size, align: lineAlign, lines: [line] });
    }
  }
  return paragraphs;
}

/** Runs of a paragraph, lines joined with spaces (hyphenated words rejoined). */
export function paragraphRuns(paragraph: Paragraph): Run[] {
  const runs: Run[] = [];
  paragraph.lines.forEach((line, i) => {
    const lineRuns = line.segments.flatMap((s, j) =>
      j === 0 ? s.runs : [{ ...s.runs[0], text: '\t' }, ...s.runs],
    );
    if (i > 0) {
      const last = runs[runs.length - 1];
      const next = lineRuns[0]?.text ?? '';
      if (last && /[A-Za-zÀ-ÿ]-$/.test(last.text) && /^[a-zà-ÿ]/.test(next)) last.text = last.text.slice(0, -1);
      else if (last) addRun(runs, { ...last, text: ' ' });
    }
    for (const run of lineRuns) addRun(runs, run);
  });
  return runs;
}

/** Plain text of a page: paragraphs separated by blank lines, table rows by tabs. */
export function pageText(lines: Line[], pageWidth: number): string {
  return buildParagraphs(lines, pageWidth)
    .map((p) => (p.lines.length === 1 ? lineText(p.lines[0]) : paragraphRuns(p).map((r) => r.text).join('')))
    .join('\n\n');
}

/**
 * Lays the lines of a page out as rows and columns. Columns come from the
 * horizontal extent of segments in lines with more than one segment; a lone
 * segment goes into the column it starts in.
 */
export function buildTable(lines: Line[]): { rows: string[][]; widths: number[] } {
  // Columns are the stretches of x covered by text in most multi-cell lines;
  // a few cells spilling into the gap between two columns don't join them.
  const multi = lines.filter((l) => l.segments.length > 1);
  const bands: [number, number][] = [];
  if (multi.length) {
    const start = Math.floor(Math.min(...multi.map((l) => l.x)));
    const end = Math.ceil(Math.max(...multi.map((l) => l.right)));
    const coverage = new Array(end - start + 1).fill(0);
    for (const line of multi) {
      for (const s of line.segments) {
        for (let x = Math.floor(s.x); x < Math.ceil(s.right); x++) coverage[x - start] += 1;
      }
    }
    const threshold = Math.floor(multi.length * 0.15);
    let open: number | null = null;
    coverage.forEach((count, i) => {
      const x = start + i;
      if (count > threshold && open === null) open = x;
      if ((count <= threshold || i === coverage.length - 1) && open !== null) {
        const last = bands[bands.length - 1];
        // Gaps narrower than a few points are spaces inside a column.
        if (last && open - last[1] < 4) last[1] = x;
        else bands.push([open, x]);
        open = null;
      }
    });
  }
  if (bands.length === 0) bands.push([0, Infinity]);

  const column = (s: Segment) => {
    const mid = (s.x + Math.min(s.right, s.x + 400)) / 2;
    let best = 0;
    let bestDistance = Infinity;
    bands.forEach(([x0, x1], i) => {
      const d = mid < x0 ? x0 - mid : mid > x1 ? mid - x1 : 0;
      if (d < bestDistance) {
        bestDistance = d;
        best = i;
      }
    });
    return best;
  };

  const rows = lines.map((line) => {
    const row: string[] = new Array(bands.length).fill('');
    // A line on its own (title, note) goes where it starts; right-aligned text goes by its end.
    if (line.segments.length === 1) {
      const [segment] = line.segments;
      const anchor = segment.x - bands[0][0] > spanOf(bands) * 0.5 ? segment.right - 1 : segment.x;
      row[column({ ...segment, x: anchor, right: anchor + 1 })] = segmentText(segment);
      return row;
    }
    for (const segment of line.segments) {
      const i = column(segment);
      row[i] = row[i] ? `${row[i]} ${segmentText(segment)}` : segmentText(segment);
    }
    return row;
  });
  const widths = bands.map(([x0, x1]) => (Number.isFinite(x1) ? x1 - x0 : 400));
  return { rows, widths };
}

const spanOf = (bands: [number, number][]) => {
  const end = bands[bands.length - 1][1];
  return (Number.isFinite(end) ? end : 600) - bands[0][0];
};

export type CellValue = string | number | { value: number; format: string } | { date: Date };

/** Brazilian (and plain) numbers, currency and percentages as numbers; everything else stays text. */
export function parseCell(text: string): CellValue {
  const t = text.trim();
  if (!t) return '';
  const date = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(t);
  if (date) {
    const [d, m, y] = [Number(date[1]), Number(date[2]), Number(date[3])];
    if (m >= 1 && m <= 12 && d >= 1 && d <= 31) return { date: new Date(Date.UTC(y, m - 1, d)) };
  }
  const money = /^(-?)\s*R\$\s*(-?)\s*([\d.]+,\d{2})$/.exec(t);
  if (money) {
    const n = brNumber(money[3]);
    if (n !== null) return { value: (money[1] || money[2] ? -1 : 1) * n, format: '"R$" #,##0.00' };
  }
  const percent = /^(-?[\d.]*,?\d+)\s*%$/.exec(t);
  if (percent) {
    const n = brNumber(percent[1]);
    if (n !== null) return { value: n / 100, format: '0.##%' };
  }
  // Leading zeros (CEP, CPF parts, codes) stay text.
  if (/^0\d/.test(t)) return t;
  const n = brNumber(t);
  return n !== null ? n : t;
}

function brNumber(text: string): number | null {
  const t = text.replace(/\s/g, '');
  if (/^-?\d{1,3}(\.\d{3})+(,\d+)?$/.test(t) || /^-?\d+,\d+$/.test(t)) return Number(t.replace(/\./g, '').replace(',', '.'));
  if (/^-?\d+$/.test(t) && t.replace('-', '').length <= 15) return Number(t);
  return null;
}
