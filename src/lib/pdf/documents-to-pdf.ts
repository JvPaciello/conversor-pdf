import { extensionOf } from '../format';
import { documentKind } from './document-kinds';
import {
  preloadDocxTools,
  renderDocx,
  renderedDocxToPdf,
  renderHtmlDocument,
  type HtmlDocument,
  type ProgressFn,
  type RenderedDocx,
} from './docx-to-pdf';
import { PROSE_CSS } from './prose-css';
import { ConversionError, type PdfResult } from './result';

/**
 * Renders a document (Word, OpenDocument, RTF, Markdown, web page, e-book or
 * presentation) off-screen, page by page. The result goes to
 * renderedDocxToPdf, or to the print dialog for selectable text.
 */
export async function renderDocument(file: File): Promise<RenderedDocx> {
  const ext = extensionOf(file.name);
  const kind = documentKind(ext);
  if (kind === 'word') return renderDocx(await file.arrayBuffer());
  if (kind !== 'html' && kind !== 'slides') throw new ConversionError('Formato de arquivo não suportado.');
  const source = await readAsHtml(file, ext);
  return renderHtmlDocument({ ...source, css: `${PROSE_CSS}\n${source.css}` });
}

/** Renders and converts in one go (used when joining files). */
export async function documentToPdf(file: File, onProgress?: ProgressFn): Promise<PdfResult> {
  const rendered = await renderDocument(file);
  try {
    return await renderedDocxToPdf(rendered, onProgress);
  } finally {
    rendered.dispose();
  }
}

const A4 = { width: '210mm', height: '297mm', padding: '20mm 20mm 22mm' };

async function readAsHtml(file: File, ext: string): Promise<HtmlDocument> {
  if (ext === 'odt' || ext === 'epub' || ext.startsWith('pp') || ext === 'potx') {
    const { default: JSZip } = await import('jszip');
    let zip;
    try {
      zip = await JSZip.loadAsync(await file.arrayBuffer());
    } catch {
      throw new ConversionError('O arquivo não pôde ser aberto. Ele pode estar corrompido ou protegido por senha.');
    }
    if (ext === 'odt') return (await import('./odt-to-html')).readOdt(zip);
    if (ext === 'epub') {
      if (zip.file('META-INF/encryption.xml') && /EncryptedData/.test((await zip.file('META-INF/encryption.xml')!.async('string')) ?? '')) {
        throw new ConversionError('Este e-book tem proteção contra cópia (DRM) e não pode ser convertido.');
      }
      return (await import('./epub-to-html')).readEpub(zip);
    }
    return (await import('./pptx-to-html')).readPptx(zip);
  }

  const { decodeText } = await import('./win-ansi');
  const text = decodeText(new Uint8Array(await file.arrayBuffer()));
  const { cleanHtml } = await import('./web-page');
  const { splitPages } = await import('./odt-to-html');

  if (ext === 'rtf') {
    const { isRtf, rtfToHtml } = await import('./rtf-to-html');
    if (!isRtf(text)) throw new ConversionError('O arquivo não parece ser um documento RTF válido.');
    return { css: '', pages: splitPages(rtfToHtml(text)).map((html) => ({ html, ...A4 })) };
  }
  if (ext === 'md' || ext === 'markdown') {
    const { marked } = await import('marked');
    const html = cleanHtml(await marked.parse(text, { gfm: true, breaks: false })).body;
    return { css: 'section.docx { font-family: Carlito, Calibri, "Segoe UI", Arial, sans-serif; }', pages: [{ html, ...A4 }] };
  }
  // Web pages keep their own styles; the prose defaults only fill in what they don't set.
  const page = cleanHtml(text);
  return {
    css: 'section.docx { font-family: Arial, Helvetica, sans-serif; }',
    head: page.styles,
    pages: [{ html: page.body, ...A4, padding: '15mm' }],
  };
}

/** Starts downloading what a document needs before it is converted. */
export function preloadDocument(fileName: string) {
  const ext = extensionOf(fileName);
  const kind = documentKind(ext);
  const loads: Promise<unknown>[] = [preloadDocxTools()];
  if (kind === 'html' || kind === 'slides') loads.push(import('jszip'), import('./win-ansi'), import('./web-page'));
  if (ext === 'md' || ext === 'markdown') loads.push(import('marked'));
  if (kind === 'slides') loads.push(import('./pptx-to-html'));
  return Promise.all(loads);
}
