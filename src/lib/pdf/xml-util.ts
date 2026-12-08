/** Helpers for the XML inside OpenDocument, EPUB and PowerPoint files. */

export function parseXml(text: string): Document {
  const doc = new DOMParser().parseFromString(text, 'application/xml');
  if (doc.getElementsByTagName('parsererror').length > 0 && !doc.documentElement?.childElementCount) {
    throw new Error('XML inválido');
  }
  return doc;
}

/** Child elements with a local name (namespace prefixes vary between producers). */
export function children(el: Element | null | undefined, name?: string): Element[] {
  if (!el) return [];
  return Array.from(el.children).filter((c) => !name || c.localName === name);
}

export function child(el: Element | null | undefined, name: string): Element | null {
  return children(el, name)[0] ?? null;
}

/** First descendant with a local name, following a path of names. */
export function find(el: Element | Document | null | undefined, ...path: string[]): Element | null {
  let current: Element | null = el && 'documentElement' in el ? el.documentElement : (el ?? null);
  for (const name of path) {
    if (!current) return null;
    current = descendants(current, name)[0] ?? null;
  }
  return current;
}

export function descendants(el: Element | Document, name: string): Element[] {
  return Array.from(el.getElementsByTagName('*')).filter((e) => e.localName === name);
}

/** An attribute by local name, whatever its prefix. */
export function attr(el: Element | null | undefined, name: string): string | null {
  if (!el) return null;
  const direct = el.getAttribute(name);
  if (direct !== null) return direct;
  for (const a of Array.from(el.attributes)) if (a.localName === name) return a.value;
  return null;
}

export const escapeHtml = (text: string) =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** Resolves a relative path inside a zip archive ("../Images/a.png" from "OEBPS/Text/c1.xhtml"). */
export function resolvePath(from: string, relative: string): string {
  const clean = safeDecode(relative.split('#')[0].split('?')[0]);
  if (clean.startsWith('/')) return clean.slice(1);
  const parts = from.split('/').slice(0, -1);
  for (const part of clean.split('/')) {
    if (part === '..') parts.pop();
    else if (part && part !== '.') parts.push(part);
  }
  return parts.join('/');
}

function safeDecode(text: string) {
  try {
    return decodeURIComponent(text);
  } catch {
    return text;
  }
}

const MIME: Record<string, string> = {
  png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp',
  svg: 'image/svg+xml', bmp: 'image/bmp', avif: 'image/avif',
};

export function imageMime(path: string): string | null {
  return MIME[path.split('.').pop()?.toLowerCase() ?? ''] ?? null;
}
