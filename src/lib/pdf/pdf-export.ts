import { OPS, Util, type PDFPageProxy } from 'pdfjs-dist';
import { baseName } from '../format';
import { normalizeRotation } from './edit-geometry';
import { writeDocx, writePptx, type DocxBlock, type DocxSection, type OfficeImage } from './office-writer';
import {
  buildLines,
  buildParagraphs,
  buildTable,
  pageText,
  paragraphRuns,
  parseCell,
  type Line,
  type TextPiece,
} from './pdf-layout';
import { openPdf, renderPage } from './pdf-render';
import { ConversionError } from './result';

/**
 * Converts a PDF into other formats, in the browser: Word (editable text or
 * page pictures), Excel (text laid out in rows and columns), PowerPoint (one
 * slide per page), JPG/PNG pictures and plain text.
 */

export type ExportOptions =
  | { target: 'docx'; mode: 'editable' | 'exact' }
  | { target: 'xlsx'; sheets: 'single' | 'per-page' }
  | { target: 'pptx' }
  | { target: 'images'; format: 'jpg' | 'png'; dpi: number }
  | { target: 'txt' };

export interface ExportResult {
  blob: Blob;
  fileName: string;
  pages: number;
  /** Shown with the result (e.g. a scanned PDF exported as pictures). */
  note?: string;
}

export type ProgressFn = (done: number, total: number) => void;
/** Reports how many pages are done. */
type Step = (done: number) => void;

const NO_TEXT =
  'Este PDF não tem texto selecionável (parece ser uma digitalização ou foto). Para extrair o texto seria preciso reconhecimento de caracteres (OCR), que este site não faz.';

export async function exportPdf(file: File, options: ExportOptions, onProgress?: ProgressFn): Promise<ExportResult> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const opened = await openPdf(bytes, { fontNames: options.target === 'docx' });
  const name = baseName(file.name);
  try {
    const pages: PDFPageProxy[] = [];
    for (let i = 1; i <= opened.doc.numPages; i++) pages.push(await opened.doc.getPage(i));
    const total = pages.length;
    const step = (i: number) => onProgress?.(i, total);
    step(0);
    switch (options.target) {
      case 'docx':
        return await toWord(pages, name, options.mode, step);
      case 'xlsx':
        return await toExcel(pages, name, options.sheets, step);
      case 'pptx':
        return await toPowerPoint(pages, name, step);
      case 'images':
        return await toImages(pages, name, options.format, options.dpi, step);
      case 'txt':
        return await toText(pages, name, step);
    }
  } finally {
    await opened.close();
  }
}

/* ---------- reading pages ---------- */

interface PageContent {
  width: number;
  height: number;
  pieces: TextPiece[];
  /** Pictures on the page, in points (view space). */
  images: { x: number; y: number; w: number; h: number }[];
}

const viewportOf = (page: PDFPageProxy, scale = 1) => page.getViewport({ scale, rotation: normalizeRotation(page.rotate) });

async function readPage(page: PDFPageProxy, withImages: boolean): Promise<PageContent> {
  const viewport = viewportOf(page);
  // The operator list loads the fonts (for bold/italic) and tells where pictures are drawn.
  const ops = await page.getOperatorList();
  const content = await page.getTextContent();
  const pieces: TextPiece[] = [];
  for (const item of content.items) {
    if (!('str' in item) || !item.str) continue;
    const tx = Util.transform(viewport.transform, item.transform);
    const size = Math.hypot(tx[2], tx[3]);
    // Horizontal text only; rotated or vertical text can't be placed in lines.
    if (size < 1 || Math.abs(tx[1]) > size * 0.05 || tx[0] <= 0) continue;
    const style = content.styles[item.fontName];
    const font = fontInfo(page, item.fontName);
    pieces.push({
      text: item.str,
      x: tx[4],
      y: tx[5] - size * 0.85,
      width: item.width * (viewport.scale || 1),
      size: Math.round(size * 2) / 2,
      bold: font.bold,
      italic: font.italic,
      family: font.family ?? (style?.fontFamily === 'monospace' ? 'mono' : style?.fontFamily === 'serif' ? 'serif' : 'sans'),
      font: font.name,
    });
  }
  return { width: viewport.width, height: viewport.height, pieces, images: withImages ? imageBoxes(ops, viewport) : [] };
}

interface FontInfo {
  bold: boolean;
  italic: boolean;
  name?: string;
  family?: TextPiece['family'];
}

const KNOWN_FONTS: [RegExp, string][] = [
  [/timesnewroman|^times/i, 'Times New Roman'],
  [/couriernew|^courier/i, 'Courier New'],
  [/^arial|^helvetica|liberationsans|^arimo/i, 'Arial'],
  [/^calibri|^carlito/i, 'Calibri'],
  [/^cambria|^caladea/i, 'Cambria'],
  [/^georgia/i, 'Georgia'],
  [/^verdana/i, 'Verdana'],
  [/^tahoma/i, 'Tahoma'],
  [/^garamond/i, 'Garamond'],
  [/^segoeui/i, 'Segoe UI'],
  [/^trebuchet/i, 'Trebuchet MS'],
  [/^aptos/i, 'Aptos'],
  [/liberationserif|^tinos/i, 'Times New Roman'],
  [/liberationmono|^cousine/i, 'Courier New'],
];

function fontInfo(page: PDFPageProxy, id: string): FontInfo {
  let font: { bold?: boolean; italic?: boolean; black?: boolean; name?: string; isSerifFont?: boolean; isMonospace?: boolean } | null = null;
  try {
    if (page.commonObjs.has(id)) font = page.commonObjs.get(id);
  } catch {
    font = null;
  }
  const raw = (font?.name ?? '').replace(/^[A-Z]{6}\+/, '');
  const bold = !!font?.bold || !!font?.black || /bold|black|heavy|semibold|demi/i.test(raw);
  const italic = !!font?.italic || /italic|oblique/i.test(raw);
  if (!raw) return { bold, italic };
  const base = raw.split(/[-,]/)[0].replace(/(PSMT|MT|PS)$/, '');
  const known = KNOWN_FONTS.find(([re]) => re.test(base.replace(/\s/g, '')));
  const name = known ? known[1] : base.replace(/([a-z])([A-Z])/g, '$1 $2');
  const family: TextPiece['family'] = /courier|mono|consol/i.test(raw) ? 'mono' : /times|serif|georgia|garamond|cambria|book|roman/i.test(raw) && !/sans/i.test(raw) ? 'serif' : 'sans';
  return { bold, italic, name, family };
}

/** Where pictures are painted: the unit square under the current transform. */
function imageBoxes(ops: { fnArray: number[]; argsArray: unknown[] }, viewport: { transform: number[]; width: number; height: number }) {
  const boxes: PageContent['images'] = [];
  let ctm = [1, 0, 0, 1, 0, 0];
  const stack: number[][] = [];
  ops.fnArray.forEach((fn, i) => {
    const args = ops.argsArray[i] as unknown[] | null;
    switch (fn) {
      case OPS.save:
        stack.push(ctm);
        break;
      case OPS.restore:
        ctm = stack.pop() ?? ctm;
        break;
      case OPS.transform:
        ctm = Util.transform(ctm, args as number[]);
        break;
      case OPS.paintFormXObjectBegin: {
        stack.push(ctm);
        const matrix = args?.[0] as number[] | null;
        if (matrix && matrix.length === 6) ctm = Util.transform(ctm, matrix);
        break;
      }
      case OPS.paintFormXObjectEnd:
        ctm = stack.pop() ?? ctm;
        break;
      case OPS.paintImageXObject:
      case OPS.paintInlineImageXObject:
      case OPS.paintImageMaskXObject: {
        const m = Util.transform(viewport.transform, ctm);
        const corners = [
          [0, 0],
          [1, 0],
          [0, 1],
          [1, 1],
        ].map(([x, y]) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]]);
        const xs = corners.map((c) => c[0]);
        const ys = corners.map((c) => c[1]);
        const x = Math.max(0, Math.min(...xs));
        const y = Math.max(0, Math.min(...ys));
        const w = Math.min(viewport.width, Math.max(...xs)) - x;
        const h = Math.min(viewport.height, Math.max(...ys)) - y;
        if (w >= 12 && h >= 12) boxes.push({ x, y, w, h });
        break;
      }
    }
  });
  // Drop pictures contained in others (tiles of the same picture, masks).
  return boxes.filter(
    (b, i) =>
      !boxes.some(
        (o, j) => j !== i && o.x <= b.x + 1 && o.y <= b.y + 1 && o.x + o.w >= b.x + b.w - 1 && o.y + o.h >= b.y + b.h - 1 && (o.w * o.h > b.w * b.h || j < i),
      ),
  );
}

/** Draws a page on a canvas at `scale` canvas pixels per point. */
async function drawPage(page: PDFPageProxy, scale: number): Promise<HTMLCanvasElement> {
  const canvas = document.createElement('canvas');
  // Keep very large pages within what phones can allocate.
  const viewport = viewportOf(page);
  const fitted = Math.min(scale, Math.sqrt(16_000_000 / (viewport.width * viewport.height)), 8000 / Math.max(viewport.width, viewport.height));
  await renderPage(page, canvas, fitted, normalizeRotation(page.rotate)).promise;
  return canvas;
}

function canvasBytes(canvas: HTMLCanvasElement, type: 'jpeg' | 'png', quality = 0.9): Promise<Uint8Array> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? blob.arrayBuffer().then((b) => resolve(new Uint8Array(b)), reject) : reject(new ConversionError('Não foi possível gerar a imagem da página.'))),
      `image/${type}`,
      quality,
    );
  });
}

const release = (canvas: HTMLCanvasElement) => {
  canvas.width = canvas.height = 0;
};

/* ---------- Word ---------- */

async function pageImage(page: PDFPageProxy, scale: number): Promise<OfficeImage> {
  const canvas = await drawPage(page, scale);
  const viewport = viewportOf(page);
  const data = await canvasBytes(canvas, 'jpeg', 0.88);
  release(canvas);
  return { data, type: 'jpeg', width: viewport.width, height: viewport.height };
}

async function toWord(pages: PDFPageProxy[], name: string, mode: 'editable' | 'exact', step: Step): Promise<ExportResult> {
  const sections: DocxSection[] = [];
  let scanned = 0;
  for (const [i, page] of pages.entries()) {
    const content = mode === 'editable' ? await readPage(page, true) : null;
    if (!content || content.pieces.length === 0) {
      if (content) scanned += 1;
      // The page as a picture filling it (a hair shorter, so Word doesn't push it to a new page).
      const image = await pageImage(page, 2);
      sections.push({
        width: image.width,
        height: image.height,
        margins: { top: 0, right: 0, bottom: 0, left: 0 },
        blocks: [{ kind: 'image', image: { ...image, height: image.height - 2, width: image.width * ((image.height - 2) / image.height) } }],
      });
    } else {
      sections.push(await wordSection(page, content));
    }
    step(i + 1);
  }
  const note =
    scanned === pages.length
      ? 'Este PDF não tem texto selecionável (parece ser uma digitalização), então as páginas entraram no Word como imagens.'
      : scanned > 0
        ? `${scanned === 1 ? '1 página não tem' : `${scanned} páginas não têm`} texto selecionável e ${scanned === 1 ? 'entrou' : 'entraram'} como imagem.`
        : undefined;
  return { blob: await writeDocx(sections), fileName: `${name}.docx`, pages: pages.length, note };
}

async function wordSection(page: PDFPageProxy, content: PageContent): Promise<DocxSection> {
  const { width, height } = content;
  const lines = buildLines(content.pieces);
  const paragraphs = buildParagraphs(lines, width);

  // Pictures are cut from a rendering of the page.
  let canvas: HTMLCanvasElement | null = null;
  const scale = 2;
  const pictures: { y: number; x: number; bottom: number; image: OfficeImage }[] = [];
  for (const box of content.images) {
    if (box.w * box.h > width * height * 0.85) continue; // a full-page background
    canvas ??= await drawPage(page, scale);
    const k = canvas.width / width;
    const crop = document.createElement('canvas');
    crop.width = Math.max(1, Math.round(box.w * k));
    crop.height = Math.max(1, Math.round(box.h * k));
    crop.getContext('2d')!.drawImage(canvas, box.x * k, box.y * k, box.w * k, box.h * k, 0, 0, crop.width, crop.height);
    const data = await canvasBytes(crop, 'jpeg', 0.9);
    release(crop);
    pictures.push({ x: box.x, y: box.y, bottom: box.y + box.h, image: { data, type: 'jpeg', width: box.w, height: box.h } });
  }
  if (canvas) release(canvas);

  const left = clamp(Math.min(...lines.map((l) => l.x), ...pictures.map((p) => p.x)), 18, 108);
  const top = clamp(Math.min(...lines.map((l) => l.y), ...pictures.map((p) => p.y)), 18, 108);
  const right = clamp(width - Math.max(...lines.map((l) => l.right), ...pictures.map((p) => p.x + p.image.width)), 18, 108);
  const textWidth = width - left - right;

  const items = [
    ...paragraphs.map((p) => ({ y: p.y, bottom: p.bottom, paragraph: p })),
    ...pictures.map((p) => ({ y: p.y, bottom: p.bottom, picture: p })),
  ].sort((a, b) => a.y - b.y);

  const blocks: DocxBlock[] = [];
  let cursor = top;
  for (const item of items) {
    const spaceBefore = clamp(item.y - cursor, 0, 200);
    if ('picture' in item) {
      const p = item.picture;
      const shrink = Math.min(1, textWidth / p.image.width);
      blocks.push({
        kind: 'image',
        image: { ...p.image, width: p.image.width * shrink, height: p.image.height * shrink },
        spaceBefore,
        indent: clamp(p.x - left, 0, Math.max(0, textWidth - p.image.width * shrink)),
      });
      cursor = Math.max(cursor, item.bottom);
      continue;
    }
    if (!('paragraph' in item)) continue;
    const p = item.paragraph;
    const first = p.lines[0];
    const pitch = p.lines.length > 1 ? (p.lines[p.lines.length - 1].y - first.y) / (p.lines.length - 1) : 0;
    blocks.push({
      kind: 'paragraph',
      runs: paragraphRuns(p),
      align: p.align,
      spaceBefore,
      indent: p.align === 'left' ? clamp(p.x - left, 0, textWidth * 0.6) : 0,
      firstLine: p.align === 'left' && p.lines.length > 1 ? clamp(first.x - p.x, -36, 72) : 0,
      lineHeight: pitch > p.size ? pitch : undefined,
      // Columns of a table row line up on tab stops where they are in the PDF.
      tabs: p.lines.length === 1 && first.segments.length > 1 ? first.segments.slice(1).map((seg) => Math.max(0, seg.x - left)) : undefined,
    });
    // Word lays a line out about 1.15× the font size tall.
    cursor = Math.max(cursor, p.y + (p.lines.length > 1 && pitch > p.size ? pitch * p.lines.length : p.size * 1.15 * p.lines.length));
  }
  return { width, height, margins: { top, right, bottom: 18, left }, blocks };
}

const clamp = (v: number, min: number, max: number) => (Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : min);

/* ---------- Excel ---------- */

async function toExcel(pages: PDFPageProxy[], name: string, sheets: 'single' | 'per-page', step: Step): Promise<ExportResult> {
  const XLSX = await import('xlsx');
  const tables: { rows: string[][]; widths: number[] }[] = [];
  for (const [i, page] of pages.entries()) {
    const content = await readPage(page, false);
    tables.push(buildTable(buildLines(content.pieces)));
    step(i + 1);
  }
  if (tables.every((t) => t.rows.length === 0)) throw new ConversionError(NO_TEXT);

  const workbook = XLSX.utils.book_new();
  const toSheet = (rows: string[][], widths: number[]) => {
    const sheet = XLSX.utils.aoa_to_sheet([]);
    rows.forEach((row, r) =>
      row.forEach((text, c) => {
        if (!text) return;
        const value = parseCell(text);
        const ref = XLSX.utils.encode_cell({ r, c });
        if (typeof value === 'string') sheet[ref] = { t: 's', v: value };
        else if (typeof value === 'number') sheet[ref] = { t: 'n', v: value };
        else if ('date' in value) sheet[ref] = { t: 'd', v: value.date, z: 'dd/mm/yyyy' };
        else sheet[ref] = { t: 'n', v: value.value, z: value.format };
      }),
    );
    const cols = Math.max(1, ...rows.map((r) => r.length));
    sheet['!ref'] = XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: Math.max(0, rows.length - 1), c: cols - 1 } });
    sheet['!cols'] = Array.from({ length: cols }, (_, c) => ({
      wch: clamp(Math.max(widths[c] ? widths[c] / 5.5 : 8, ...rows.map((r) => (r[c] ?? '').length)) + 1, 6, 60),
    }));
    return sheet;
  };

  if (sheets === 'per-page') {
    tables.forEach((t, i) => {
      if (t.rows.length) XLSX.utils.book_append_sheet(workbook, toSheet(t.rows, t.widths), `Página ${i + 1}`);
    });
  } else {
    // One sheet; a header row repeated at the top of each page is kept once.
    const rows: string[][] = [];
    const header = tables.find((t) => t.rows.length)?.rows[0]?.join('\u0001');
    tables.forEach((t) => {
      t.rows.forEach((row, r) => {
        if (r === 0 && rows.length > 0 && row.join('\u0001') === header) return;
        rows.push(row);
      });
    });
    const widest = tables.reduce((a, t) => (t.widths.length > a.widths.length ? t : a), tables[0]);
    XLSX.utils.book_append_sheet(workbook, toSheet(rows, widest.widths), 'PDF');
  }
  const data = XLSX.write(workbook, { type: 'array', bookType: 'xlsx', compression: true }) as ArrayBuffer;
  return {
    blob: new Blob([data], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }),
    fileName: `${name}.xlsx`,
    pages: pages.length,
  };
}

/* ---------- PowerPoint ---------- */

async function toPowerPoint(pages: PDFPageProxy[], name: string, step: Step): Promise<ExportResult> {
  const slides: OfficeImage[] = [];
  for (const [i, page] of pages.entries()) {
    slides.push(await pageImage(page, 2));
    step(i + 1);
  }
  return { blob: await writePptx(slides), fileName: `${name}.pptx`, pages: pages.length };
}

/* ---------- Pictures ---------- */

async function toImages(pages: PDFPageProxy[], name: string, format: 'jpg' | 'png', dpi: number, step: Step): Promise<ExportResult> {
  const type = format === 'png' ? 'png' : 'jpeg';
  const files: { name: string; data: Uint8Array }[] = [];
  const digits = String(pages.length).length;
  for (const [i, page] of pages.entries()) {
    const canvas = await drawPage(page, dpi / 72);
    if (type === 'jpeg') {
      // JPEG has no transparency: put the page on white.
      const ctx = canvas.getContext('2d')!;
      ctx.globalCompositeOperation = 'destination-over';
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    }
    files.push({ name: `${name}-pagina-${String(i + 1).padStart(digits, '0')}.${format}`, data: await canvasBytes(canvas, type, 0.92) });
    release(canvas);
    step(i + 1);
  }
  if (files.length === 1) {
    return { blob: new Blob([files[0].data as BlobPart], { type: `image/${type}` }), fileName: `${name}.${format}`, pages: 1 };
  }
  const { default: JSZip } = await import('jszip');
  const zip = new JSZip();
  for (const f of files) zip.file(f.name, f.data);
  // Pictures are already compressed; storing them is faster.
  const blob = await zip.generateAsync({ type: 'blob', compression: 'STORE', mimeType: 'application/zip' });
  return { blob, fileName: `${name}-${format}.zip`, pages: pages.length };
}

/* ---------- Text ---------- */

async function toText(pages: PDFPageProxy[], name: string, step: Step): Promise<ExportResult> {
  const texts: string[] = [];
  for (const [i, page] of pages.entries()) {
    const content = await readPage(page, false);
    texts.push(pageText(buildLines(content.pieces) as Line[], content.width));
    step(i + 1);
  }
  if (texts.every((t) => !t.trim())) throw new ConversionError(NO_TEXT);
  // Windows line breaks, so Notepad and old programs show the lines.
  const text = texts.join('\n\n\n').replace(/\n/g, '\r\n');
  return { blob: new Blob(['﻿', text], { type: 'text/plain;charset=utf-8' }), fileName: `${name}.txt`, pages: pages.length };
}
