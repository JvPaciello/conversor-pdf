/**
 * Prepares HTML from a file (a saved web page, or Markdown turned into HTML)
 * to be laid out as a document: no scripts, frames, forms or remote styles.
 */

const REMOVED = 'script, noscript, iframe, frame, frameset, object, embed, applet, base, meta, link, template, dialog';

export interface CleanHtml {
  /** <style> elements from the page. */
  styles: string;
  body: string;
  title: string;
}

export function cleanHtml(source: string): CleanHtml {
  const doc = new DOMParser().parseFromString(source, 'text/html');
  const styles = Array.from(doc.querySelectorAll('style'))
    .map((s) => `<style>${(s.textContent ?? '').replace(/@import[^;]+;/g, '')}</style>`)
    .join('');
  doc.querySelectorAll('style').forEach((s) => s.remove());
  doc.querySelectorAll(REMOVED).forEach((el) => el.remove());

  for (const el of Array.from(doc.body.querySelectorAll('*'))) {
    for (const { name, value } of Array.from(el.attributes)) {
      if (name.startsWith('on')) el.removeAttribute(name);
      else if (/^(href|src|xlink:href|action|formaction)$/.test(name) && /^\s*(javascript|vbscript):/i.test(value)) {
        el.removeAttribute(name);
      }
    }
    // Lazy-loaded images would stay blank in a static copy.
    if (el.tagName === 'IMG') {
      el.removeAttribute('loading');
      const lazy = el.getAttribute('data-src');
      if (!el.getAttribute('src') && lazy) el.setAttribute('src', lazy);
    }
  }
  // Inputs and buttons keep their look but can't do anything.
  doc.querySelectorAll('input, textarea, select, button').forEach((el) => el.setAttribute('disabled', ''));
  doc.querySelectorAll('form').forEach((form) => form.removeAttribute('action'));

  return { styles, body: doc.body.innerHTML, title: doc.title };
}
