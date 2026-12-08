import type JSZip from 'jszip';
import type { HtmlDocument, HtmlPage } from './docx-to-pdf';
import { PAGE_BREAK } from './prose-css';
import { attr, child, children, descendants, escapeHtml, find, imageMime, parseXml } from './xml-util';

/**
 * Reads an OpenDocument text file (.odt, from LibreOffice, Google Docs or
 * Word's “Save as ODT”) into HTML pages: paragraphs and headings with their
 * styles, lists, tables, images and page breaks.
 */

interface Style {
  css: string;
  parent: string | null;
  breakBefore: boolean;
  breakAfter: boolean;
}

const TEXT_PROPS: [string, string][] = [
  ['font-size', 'font-size'],
  ['font-weight', 'font-weight'],
  ['font-style', 'font-style'],
  ['color', 'color'],
  ['background-color', 'background-color'],
  ['font-variant', 'font-variant'],
  ['text-transform', 'text-transform'],
  ['letter-spacing', 'letter-spacing'],
];
const PARAGRAPH_PROPS: [string, string][] = [
  ['margin-left', 'margin-left'],
  ['margin-right', 'margin-right'],
  ['margin-top', 'margin-top'],
  ['margin-bottom', 'margin-bottom'],
  ['text-indent', 'text-indent'],
  ['line-height', 'line-height'],
  ['background-color', 'background-color'],
  ['padding', 'padding'],
  ['border', 'border'],
  ['border-top', 'border-top'],
  ['border-bottom', 'border-bottom'],
  ['border-left', 'border-left'],
  ['border-right', 'border-right'],
];
const CELL_PROPS: [string, string][] = [
  ['background-color', 'background-color'],
  ['padding', 'padding'],
  ['border', 'border'],
  ['border-top', 'border-top'],
  ['border-bottom', 'border-bottom'],
  ['border-left', 'border-left'],
  ['border-right', 'border-right'],
];

const ALIGN: Record<string, string> = { start: 'left', left: 'left', center: 'center', end: 'right', right: 'right', justify: 'justify' };

export interface OdtSource {
  content: string;
  styles?: string;
  /** Loads a picture from the archive as a data URL. */
  picture?: (path: string) => string | undefined;
}

export function odtToHtml(source: OdtSource): HtmlDocument {
  const content = parseXml(source.content);
  const stylesDoc = source.styles ? parseXml(source.styles) : null;
  const fonts = new Map<string, string>();
  const styles = new Map<string, Style>();
  const numberedLists = new Set<string>();

  for (const doc of [stylesDoc, content]) {
    if (!doc) continue;
    for (const face of descendants(doc, 'font-face')) {
      const family = attr(face, 'font-family');
      if (family) fonts.set(attr(face, 'name') ?? family, family.replace(/^['"]|['"]$/g, ''));
    }
    for (const style of descendants(doc, 'style')) {
      if (style.parentElement?.localName === 'default-style') continue;
      const name = attr(style, 'name');
      if (name) styles.set(name, readStyle(style, fonts));
    }
    for (const list of descendants(doc, 'list-style')) {
      const first = children(list)[0];
      if (first?.localName === 'list-level-style-number') numberedLists.add(attr(list, 'name') ?? '');
    }
  }

  const defaults = stylesDoc ? descendants(stylesDoc, 'default-style').find((s) => attr(s, 'family') === 'paragraph') : undefined;
  const baseCss = defaults ? readStyle(defaults, fonts).css : '';

  // Page size and margins from the first master page.
  const master = stylesDoc ? find(stylesDoc, 'master-styles', 'master-page') : null;
  const layoutName = attr(master, 'page-layout-name');
  const layout = stylesDoc ? descendants(stylesDoc, 'page-layout').find((l) => attr(l, 'name') === layoutName) : undefined;
  const props = child(layout ?? null, 'page-layout-properties');
  const margin = ['margin-top', 'margin-right', 'margin-bottom', 'margin-left'].map((m) => attr(props, m) ?? '2cm').join(' ');
  const width = attr(props, 'page-width') ?? '21cm';
  const height = attr(props, 'page-height') ?? '29.7cm';

  const cssFor = (name: string | null): string => {
    const chain: string[] = [];
    let current = name;
    for (let depth = 0; current && depth < 20; depth++) {
      const style = styles.get(current);
      if (!style) break;
      chain.unshift(style.css);
      current = style.parent;
    }
    return chain.join('');
  };
  const styleAttr = (name: string | null) => {
    const css = cssFor(name);
    return css ? ` style="${escapeHtml(css)}"` : '';
  };

  const html: string[] = [];
  const render = (node: Node): string => {
    if (node.nodeType === 3) return escapeHtml(node.textContent ?? '');
    if (node.nodeType !== 1) return '';
    const el = node as Element;
    const inner = () => Array.from(el.childNodes).map(render).join('');
    const styleName = attr(el, 'style-name');
    switch (el.localName) {
      case 'p':
      case 'h': {
        const style = styleName ? styles.get(styleName) : undefined;
        const tag = el.localName === 'h' ? `h${Math.min(6, Number(attr(el, 'outline-level') ?? 1) || 1)}` : 'p';
        const body = inner();
        // Only breaks between top-level blocks; one inside a table or list would split it.
        const top = el.parentElement?.localName === 'text';
        const before = top && style?.breakBefore ? PAGE_BREAK : '';
        const after = top && style?.breakAfter ? PAGE_BREAK : '';
        return `${before}<${tag}${styleAttr(styleName)}>${body || '<br>'}</${tag}>${after}`;
      }
      case 'span':
        return `<span${styleAttr(styleName)}>${inner()}</span>`;
      case 'a':
        return `<span class="link">${inner()}</span>`;
      case 's':
        return ' '.repeat(Math.max(1, Number(attr(el, 'c') ?? 1) || 1));
      case 'tab':
        return '<span class="tab"></span>';
      case 'line-break':
        return '<br>';
      case 'list': {
        const tag = numberedLists.has(styleName ?? '') ? 'ol' : 'ul';
        return `<${tag}>${inner()}</${tag}>`;
      }
      case 'list-item':
      case 'list-header':
        return `<li>${inner()}</li>`;
      case 'table':
        return `<table class="odt-table">${inner()}</table>`;
      case 'table-header-rows':
      case 'table-rows':
      case 'table-row-group':
        return inner();
      case 'table-row':
        return `<tr>${inner()}</tr>`;
      case 'table-cell': {
        const span = Number(attr(el, 'number-columns-spanned') ?? 1);
        const rows = Number(attr(el, 'number-rows-spanned') ?? 1);
        return `<td${span > 1 ? ` colspan="${span}"` : ''}${rows > 1 ? ` rowspan="${rows}"` : ''}${styleAttr(styleName)}>${inner()}</td>`;
      }
      case 'frame': {
        const w = attr(el, 'width');
        const h = attr(el, 'height');
        const image = child(el, 'image');
        const href = attr(image, 'href');
        if (href) {
          const src = source.picture?.(href);
          if (!src) return '';
          const size = `${w ? `width:${w};` : 'max-width:100%;'}${h ? `height:${h};` : ''}`;
          return `<img src="${src}" style="${size}" alt="">`;
        }
        const box = child(el, 'text-box');
        return box ? `<div style="${w ? `width:${w};` : ''}">${Array.from(box.childNodes).map(render).join('')}</div>` : '';
      }
      case 'table-of-content':
      case 'alphabetical-index':
      case 'illustration-index':
      case 'bibliography':
        return Array.from(child(el, 'index-body')?.childNodes ?? []).map(render).join('');
      case 'note':
        return `<sup>${escapeHtml(child(el, 'note-citation')?.textContent ?? '')}</sup>`;
      // Not shown: comments, tracked changes, form controls, metadata.
      case 'annotation':
      case 'annotation-end':
      case 'tracked-changes':
      case 'forms':
      case 'sequence-decls':
      case 'variable-decls':
      case 'user-field-decls':
      case 'table-columns':
      case 'table-column':
      case 'table-column-group':
      case 'soft-page-break':
      case 'bookmark':
      case 'bookmark-start':
      case 'bookmark-end':
      case 'reference-mark':
        return '';
      default:
        return inner();
    }
  };

  const text = find(content, 'body', 'text');
  for (const node of Array.from(text?.childNodes ?? [])) html.push(render(node));

  const pages: HtmlPage[] = splitPages(html.join('')).map((part) => ({ html: part, width, height, padding: margin }));
  return { css: baseCss ? `section.docx { ${baseCss} }` : '', pages };
}

function readStyle(style: Element, fonts: Map<string, string>): Style {
  const css: string[] = [];
  const text = child(style, 'text-properties');
  const paragraph = child(style, 'paragraph-properties');
  const cell = child(style, 'table-cell-properties');
  const copy = (el: Element | null, list: [string, string][]) => {
    for (const [from, to] of list) {
      const value = attr(el, from);
      if (value && value !== 'transparent' && value !== 'none') css.push(`${to}:${value};`);
      else if (value === 'transparent' && from === 'background-color') css.push('background-color:transparent;');
    }
  };
  copy(text, TEXT_PROPS);
  const font = attr(text, 'font-name');
  if (font) css.push(`font-family:'${(fonts.get(font) ?? font).replace(/'/g, '')}', sans-serif;`);
  const underline = attr(text, 'text-underline-style');
  const strike = attr(text, 'text-line-through-style');
  const lines = [underline && underline !== 'none' ? 'underline' : '', strike && strike !== 'none' ? 'line-through' : '']
    .filter(Boolean)
    .join(' ');
  if (lines) css.push(`text-decoration:${lines};`);
  const position = attr(text, 'text-position');
  if (position?.startsWith('super')) css.push('vertical-align:super;font-size:smaller;');
  else if (position?.startsWith('sub')) css.push('vertical-align:sub;font-size:smaller;');

  copy(paragraph, PARAGRAPH_PROPS);
  const align = attr(paragraph, 'text-align');
  if (align && ALIGN[align]) css.push(`text-align:${ALIGN[align]};`);
  copy(cell, CELL_PROPS);
  const valign = attr(cell, 'vertical-align');
  if (valign) css.push(`vertical-align:${valign === 'middle' ? 'middle' : valign};`);

  return {
    css: css.join(''),
    parent: attr(style, 'parent-style-name'),
    breakBefore: attr(paragraph, 'break-before') === 'page',
    breakAfter: attr(paragraph, 'break-after') === 'page',
  };
}

/** Splits HTML at page-break markers into one string per page. */
export function splitPages(html: string): string[] {
  const parts = html.split(PAGE_BREAK).filter((part, i, all) => part.trim() || all.length === 1);
  return parts.length ? parts : [''];
}

/** Reads an .odt archive. */
export async function readOdt(zip: JSZip): Promise<HtmlDocument> {
  const content = await zip.file('content.xml')?.async('string');
  if (!content) throw new Error('content.xml ausente');
  const styles = await zip.file('styles.xml')?.async('string');
  const pictures = new Map<string, string>();
  for (const href of new Set(Array.from(content.matchAll(/xlink:href="([^"]+)"/g), (m) => m[1]))) {
    const mime = imageMime(href);
    const file = mime ? zip.file(href.replace(/^\.\//, '')) : null;
    if (file && mime) pictures.set(href, `data:${mime};base64,${await file.async('base64')}`);
  }
  return odtToHtml({ content, styles, picture: (href) => pictures.get(href) });
}
