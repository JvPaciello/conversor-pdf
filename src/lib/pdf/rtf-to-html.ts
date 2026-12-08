/**
 * A small RTF reader: enough for letters, contracts and reports saved by
 * Word, WordPad or LibreOffice. Keeps paragraphs, alignment, bold, italic,
 * underline, font sizes, simple tables and embedded PNG/JPEG pictures.
 */

interface CharFormat {
  bold: boolean;
  italic: boolean;
  underline: boolean;
  /** Half-points, as RTF stores them. */
  size: number;
  /** Number of fallback characters to skip after \uN. */
  uc: number;
  /** Inside a group whose text is not shown (font table, metadata…). */
  skip: boolean;
  picture: boolean;
}

interface Run {
  text: string;
  bold: boolean;
  italic: boolean;
  underline: boolean;
  size: number;
}

interface Paragraph {
  align: 'left' | 'center' | 'right' | 'justify';
  runs: Run[];
  html: string[];
}

const SKIPPED = new Set([
  'fonttbl', 'colortbl', 'stylesheet', 'info', 'listtable', 'listoverridetable', 'rsidtbl', 'generator',
  'xmlnstbl', 'mmathPr', 'themedata', 'colorschememapping', 'datastore', 'latentstyles', 'fldinst',
  'header', 'headerl', 'headerr', 'headerf', 'footer', 'footerl', 'footerr', 'footerf', 'filetbl',
  'revtbl', 'pgdsctbl', 'listpicture', 'nonshppict', 'object', 'bkmkstart', 'bkmkend', 'template',
]);

const SYMBOLS: Record<string, string> = {
  emdash: '—', endash: '–', bullet: '•', lquote: '‘', rquote: '’', ldblquote: '“', rdblquote: '”',
  emspace: ' ', enspace: ' ', qmspace: ' ', '~': ' ', '-': '­', _: '‑',
};

const cp1252 = new TextDecoder('windows-1252');

const escape = (text: string) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

export function isRtf(text: string): boolean {
  return text.trimStart().startsWith('{\\rtf');
}

export function rtfToHtml(source: string): string {
  const stack: CharFormat[] = [];
  let fmt: CharFormat = { bold: false, italic: false, underline: false, size: 24, uc: 1, skip: false, picture: false };
  let paragraph: Paragraph = { align: 'left', runs: [], html: [] };
  const out: string[] = [];
  // Tables: paragraphs marked \intbl collect into cells, cells into rows.
  let inTable = false;
  let cell: string[] = [];
  let row: string[] = [];
  let rows: string[][] = [];
  let pictureHex = '';
  let pictureType: 'png' | 'jpeg' | null = null;
  let pictureSize: { w: number; h: number } = { w: 0, h: 0 };
  let skipChars = 0;
  let groupStart = false;

  const addText = (text: string) => {
    if (fmt.skip || !text) return;
    if (skipChars > 0) {
      const dropped = Math.min(skipChars, text.length);
      skipChars -= dropped;
      text = text.slice(dropped);
      if (!text) return;
    }
    const last = paragraph.runs[paragraph.runs.length - 1];
    if (last && last.bold === fmt.bold && last.italic === fmt.italic && last.underline === fmt.underline && last.size === fmt.size) {
      last.text += text;
    } else {
      paragraph.runs.push({ text, bold: fmt.bold, italic: fmt.italic, underline: fmt.underline, size: fmt.size });
    }
  };

  const paragraphHtml = (p: Paragraph) => {
    const body =
      p.runs
        .map((r) => {
          let html = escape(r.text).replace(/\t/g, '<span class="tab"></span>').replace(/\n/g, '<br>');
          if (r.bold) html = `<b>${html}</b>`;
          if (r.italic) html = `<i>${html}</i>`;
          if (r.underline) html = `<u>${html}</u>`;
          return r.size !== 24 ? `<span style="font-size:${r.size / 2}pt">${html}</span>` : html;
        })
        .join('') + p.html.join('');
    const style = p.align !== 'left' ? ` style="text-align:${p.align}"` : '';
    return `<p${style}>${body || '<br>'}</p>`;
  };

  const flushTable = () => {
    if (rows.length === 0) return;
    out.push(`<table>${rows.map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join('')}</tr>`).join('')}</table>`);
    rows = [];
  };

  const endParagraph = () => {
    const html = paragraphHtml(paragraph);
    if (inTable) cell.push(html);
    else {
      flushTable();
      out.push(html);
    }
    paragraph = { align: paragraph.align, runs: [], html: [] };
  };

  const control = (word: string, param: number | null) => {
    if (groupStart && (SKIPPED.has(word) || word === '*')) {
      fmt.skip = true;
    }
    groupStart = false;
    // Pictures live inside an ignorable {\*\shppict …} group, so they are handled before skipping.
    if (word === 'pict') {
      fmt.picture = true;
      fmt.skip = false;
      pictureHex = '';
      pictureType = null;
      pictureSize = { w: 0, h: 0 };
      return;
    }
    if (fmt.skip) return;
    switch (word) {
      case 'par':
        endParagraph();
        return;
      case 'line':
        return addText('\n');
      case 'tab':
        return addText('\t');
      case 'pard':
        paragraph.align = 'left';
        inTable = false;
        return;
      case 'intbl':
        inTable = true;
        return;
      case 'cell':
        if (paragraph.runs.length || paragraph.html.length) endParagraph();
        row.push(cell.join(''));
        cell = [];
        return;
      case 'row':
        rows.push(row);
        row = [];
        inTable = false;
        return;
      case 'ql':
        paragraph.align = 'left';
        return;
      case 'qc':
        paragraph.align = 'center';
        return;
      case 'qr':
        paragraph.align = 'right';
        return;
      case 'qj':
        paragraph.align = 'justify';
        return;
      case 'plain':
        Object.assign(fmt, { bold: false, italic: false, underline: false, size: 24 });
        return;
      case 'b':
        fmt.bold = param !== 0;
        return;
      case 'i':
        fmt.italic = param !== 0;
        return;
      case 'ul':
        fmt.underline = param !== 0;
        return;
      case 'ulnone':
        fmt.underline = false;
        return;
      case 'fs':
        if (param) fmt.size = param;
        return;
      case 'uc':
        fmt.uc = param ?? 1;
        return;
      case 'u': {
        if (param === null) return;
        addText(String.fromCharCode(param < 0 ? param + 65536 : param));
        skipChars = fmt.uc;
        return;
      }
      case 'page':
        endParagraph();
        out.push('<div class="page-break"></div>');
        return;
      case 'pngblip':
        pictureType = 'png';
        return;
      case 'jpegblip':
        pictureType = 'jpeg';
        return;
      case 'picwgoal':
        pictureSize.w = (param ?? 0) / 20;
        return;
      case 'pichgoal':
        pictureSize.h = (param ?? 0) / 20;
        return;
    }
    if (word in SYMBOLS) addText(SYMBOLS[word]);
  };

  for (let i = 0; i < source.length; i++) {
    const ch = source[i];
    if (ch === '{') {
      stack.push(fmt);
      fmt = { ...fmt };
      groupStart = true;
      continue;
    }
    if (ch === '}') {
      if (fmt.picture && pictureType && pictureHex) {
        const bytes = pictureHex.match(/[0-9a-f]{2}/gi) ?? [];
        const base64 = btoa(bytes.map((h) => String.fromCharCode(parseInt(h, 16))).join(''));
        const size = pictureSize.w ? ` style="width:${pictureSize.w}pt"` : '';
        paragraph.html.push(`<img src="data:image/${pictureType};base64,${base64}"${size} alt="">`);
      }
      fmt = stack.pop() ?? fmt;
      groupStart = false;
      continue;
    }
    if (ch === '\\') {
      const next = source[i + 1];
      if (next === '\\' || next === '{' || next === '}') {
        groupStart = false;
        addText(next);
        i += 1;
        continue;
      }
      if (next === "'") {
        groupStart = false;
        const hex = source.slice(i + 2, i + 4);
        if (skipChars > 0) skipChars -= 1;
        else if (!fmt.skip) addText(cp1252.decode(Uint8Array.of(parseInt(hex, 16))));
        i += 3;
        continue;
      }
      if (next === '\n' || next === '\r') {
        control('par', null);
        i += 1;
        continue;
      }
      const match = /^([a-zA-Z]+)(-?\d+)? ?/.exec(source.slice(i + 1, i + 40));
      if (match) {
        control(match[1], match[2] !== undefined ? Number(match[2]) : null);
        i += match[0].length;
        continue;
      }
      // Control symbols such as \~ \- \_ \*
      control(next, null);
      i += 1;
      continue;
    }
    if (ch === '\r' || ch === '\n') continue;
    groupStart = false;
    if (fmt.picture) {
      if (/[0-9a-fA-F]/.test(ch)) pictureHex += ch;
      continue;
    }
    // Plain text up to the next special character.
    let j = i;
    while (j < source.length && !'{}\\\r\n'.includes(source[j])) j++;
    addText(source.slice(i, j));
    i = j - 1;
  }

  if (paragraph.runs.length || paragraph.html.length) endParagraph();
  flushTable();
  return out.join('\n');
}
