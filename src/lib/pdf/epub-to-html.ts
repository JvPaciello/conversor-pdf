import type JSZip from 'jszip';
import type { HtmlDocument } from './docx-to-pdf';
import { attr, child, children, descendants, imageMime, parseXml, resolvePath } from './xml-util';

/**
 * Reads an EPUB e-book: every chapter in reading order, with its pictures and
 * the book's own stylesheets, on A5 pages.
 */
export async function readEpub(zip: JSZip): Promise<HtmlDocument> {
  const container = await zip.file('META-INF/container.xml')?.async('string');
  const opfPath = container ? attr(descendants(parseXml(container), 'rootfile')[0], 'full-path') : null;
  const opfText = opfPath ? await zip.file(opfPath)?.async('string') : null;
  if (!opfPath || !opfText) throw new Error('EPUB sem índice');
  const opf = parseXml(opfText);

  const manifest = new Map<string, { href: string; type: string }>();
  for (const item of descendants(opf, 'item')) {
    const id = attr(item, 'id');
    const href = attr(item, 'href');
    if (id && href) manifest.set(id, { href: resolvePath(opfPath, href), type: attr(item, 'media-type') ?? '' });
  }

  const css: string[] = [];
  for (const { href, type } of manifest.values()) {
    if (type !== 'text/css') continue;
    const text = await zip.file(href)?.async('string');
    // Fonts and images referenced from CSS aren't bundled; drop url() so nothing is fetched.
    if (text) css.push(text.replace(/@import[^;]+;/g, '').replace(/url\([^)]*\)/g, 'none'));
  }

  const dataUrls = new Map<string, string>();
  const dataUrl = async (path: string) => {
    if (dataUrls.has(path)) return dataUrls.get(path);
    const mime = imageMime(path);
    const file = mime ? zip.file(path) : null;
    const url = file ? `data:${mime};base64,${await file.async('base64')}` : undefined;
    if (url) dataUrls.set(path, url);
    return url;
  };

  const spine = child(opf.documentElement, 'spine');
  const pages: HtmlDocument['pages'] = [];
  for (const ref of children(spine, 'itemref')) {
    if (attr(ref, 'linear') === 'no') continue;
    const item = manifest.get(attr(ref, 'idref') ?? '');
    if (!item || !/html|xml/.test(item.type)) continue;
    const text = await zip.file(item.href)?.async('string');
    if (!text) continue;
    const doc = new DOMParser().parseFromString(text, 'text/html');
    doc.querySelectorAll('script, iframe, object, embed, link, meta, style').forEach((el) => el.remove());
    for (const img of Array.from(doc.querySelectorAll('img'))) {
      const src = img.getAttribute('src');
      const url = src ? await dataUrl(resolvePath(item.href, src)) : undefined;
      if (url) img.setAttribute('src', url);
      else img.remove();
    }
    // Cover pages often use an SVG wrapper with <image xlink:href>.
    for (const image of Array.from(doc.querySelectorAll('image'))) {
      const href = image.getAttribute('xlink:href') ?? image.getAttribute('href');
      const url = href ? await dataUrl(resolvePath(item.href, href)) : undefined;
      if (url) {
        image.setAttribute('href', url);
        image.removeAttribute('xlink:href');
      }
    }
    for (const el of Array.from(doc.body.querySelectorAll('*'))) {
      for (const a of Array.from(el.attributes)) if (a.name.startsWith('on')) el.removeAttribute(a.name);
    }
    const body = doc.body.innerHTML.trim();
    if (!body) continue;
    pages.push({ html: `<div class="epub-body">${body}</div>`, width: '148mm', height: '210mm', padding: '15mm 14mm' });
  }
  if (pages.length === 0) throw new Error('EPUB sem capítulos');

  return {
    css: `${css.join('\n')}
section.docx { font-size: 10.5pt; }
section.docx svg { max-width: 100%; max-height: 180mm; }
section.docx img { max-height: 180mm; object-fit: contain; }`,
    pages,
  };
}
