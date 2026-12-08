import { extensionOf } from '@/lib/format';
import { toolForFile, type ToolId } from '@/lib/tools';
import { documentKind } from './document-kinds';
import { mergePdfs, type PdfSource, type ProgressFn } from './merge-pdf';
import { ConversionError, type PdfResult } from './result';

/** Which converter a file goes through when joining. */
const toolOf = (name: string): ToolId | undefined => toolForFile(name)?.id;

/**
 * Turns every file into a PDF with each converter's default options, then
 * joins them, in order, into one document. Progress counts files.
 */
export async function filesToPdf(files: File[], onProgress?: ProgressFn): Promise<PdfResult> {
  const total = files.length + 1; // the final merge counts as one step
  const sources: PdfSource[] = [];
  onProgress?.(0, total);
  for (const [index, file] of files.entries()) {
    sources.push({ name: file.name, bytes: await toPdfBytes(file) });
    onProgress?.(index + 1, total);
  }
  const result = await mergePdfs(sources);
  onProgress?.(total, total);
  return result;
}

async function toPdfBytes(file: File): Promise<ArrayBuffer> {
  const ext = extensionOf(file.name);
  if (ext === 'pdf') return file.arrayBuffer();
  try {
    const { blob } = await convert(file, ext);
    return blob.arrayBuffer();
  } catch (error) {
    if (error instanceof ConversionError) {
      throw new ConversionError(`“${file.name}”: ${error.message}`);
    }
    throw new ConversionError(
      `Não foi possível converter “${file.name}”. Ele pode estar corrompido, protegido por senha ou ter uma extensão que não corresponde ao conteúdo.`,
    );
  }
}

async function convert(file: File, ext: string): Promise<PdfResult> {
  const tool = toolOf(file.name);
  if (tool === 'imagem') {
    const { imagesToPdf } = await import('./images-to-pdf');
    return imagesToPdf([file], { pageSize: 'a4', orientation: 'auto', margin: 'small' });
  }
  if (tool === 'excel') {
    const [{ readWorkbook, workbookToPdf }, { listSheets }] = await Promise.all([
      import('./excel-to-pdf'),
      import('./sheet-table'),
    ]);
    const workbook = readWorkbook(new Uint8Array(await file.arrayBuffer()), file.name);
    const sheets = listSheets(workbook)
      .filter((s) => !s.hidden && !s.empty)
      .map((s) => s.name);
    if (sheets.length === 0) throw new ConversionError('A planilha não tem dados para converter.');
    return workbookToPdf(workbook, {
      sheets,
      orientation: 'auto',
      fitWidth: true,
      repeatFirstRow: false,
      brazilianNumbers: true,
    });
  }
  const kind = documentKind(ext);
  if (kind === 'text' || kind === 'code') {
    const [{ textToPdf }, { decodeText }] = await Promise.all([import('./text-to-pdf'), import('./win-ansi')]);
    return textToPdf(decodeText(new Uint8Array(await file.arrayBuffer())), { monospace: kind === 'code' });
  }
  if (kind) {
    const { documentToPdf } = await import('./documents-to-pdf');
    return documentToPdf(file);
  }
  throw new ConversionError('Formato de arquivo não suportado.');
}

/** Loads every converter a list of files will need, ahead of time. */
export function preloadFor(files: File[]) {
  const tools = new Set(files.map((f) => toolOf(f.name)));
  const kinds = new Set(files.map((f) => documentKind(extensionOf(f.name))));
  const loads: Promise<unknown>[] = [import('./merge-pdf')];
  if (tools.has('imagem')) loads.push(import('./images-to-pdf'));
  if (tools.has('excel')) loads.push(import('./excel-to-pdf'), import('./sheet-table'));
  if (kinds.has('text') || kinds.has('code')) loads.push(import('./text-to-pdf'), import('./win-ansi'));
  // One document is enough to fetch the shared rendering tools; others load on demand.
  const doc = files.find((f) => ['word', 'html', 'slides'].includes(documentKind(extensionOf(f.name)) ?? ''));
  if (doc) loads.push(import('./documents-to-pdf').then((lib) => lib.preloadDocument(doc.name)));
  return Promise.all(loads);
}
