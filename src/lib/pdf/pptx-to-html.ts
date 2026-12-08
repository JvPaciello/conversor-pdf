import type JSZip from 'jszip';
import type { HtmlDocument, HtmlPage } from './docx-to-pdf';
import { attr, child, children, escapeHtml, find, imageMime, parseXml, resolvePath } from './xml-util';

/**
 * Reads a PowerPoint presentation (.pptx) into one fixed-size HTML page per
 * slide: text boxes with their fonts, sizes and colours, pictures, simple
 * shapes, tables and backgrounds, including what the slide inherits from its
 * layout and master.
 */

const EMU_PER_PT = 12700;
const REL_NS = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const pt = (emu: number) => `${+(emu / EMU_PER_PT).toFixed(2)}pt`;
const num = (value: string | null, fallback = 0) => (value === null || value === '' ? fallback : Number(value) || 0);

/** A part of the package (slide, layout, master) with its relationships. */
interface Part {
  path: string;
  doc: Document;
  rels: Map<string, string>;
}

interface Theme {
  colors: Map<string, string>;
  majorFont: string;
  minorFont: string;
}

interface Transform {
  x: number;
  y: number;
  w: number;
  h: number;
}

interface Context {
  zip: JSZip;
  theme: Theme;
  /** Pictures already turned into data URLs, by path. */
  pictures: Map<string, string>;
}

/** Slide, then its layout, then the master. */
interface Chain {
  slide: Part;
  layout: Part | null;
  master: Part | null;
}

export async function readPptx(zip: JSZip): Promise<HtmlDocument> {
  const presentation = await loadPart(zip, 'ppt/presentation.xml');
  if (!presentation) throw new Error('Apresentação sem presentation.xml');
  const size = find(presentation.doc, 'sldSz');
  const width = num(attr(size, 'cx'), 12192000);
  const height = num(attr(size, 'cy'), 6858000);

  const slidePaths = children(find(presentation.doc, 'sldIdLst'), 'sldId')
    // Both `id` and `r:id` are present; the relationship is the namespaced one.
    .map((id) => presentation.rels.get(id.getAttributeNS(REL_NS, 'id') ?? id.getAttribute('r:id') ?? ''))
    .filter((p): p is string => !!p);

  const context: Context = { zip, theme: { colors: new Map(), majorFont: '', minorFont: '' }, pictures: new Map() };
  const parts = new Map<string, Part | null>();
  const load = async (path: string | undefined) => {
    if (!path) return null;
    if (!parts.has(path)) parts.set(path, await loadPart(zip, path));
    return parts.get(path)!;
  };

  const pages: HtmlPage[] = [];
  let themeLoaded = false;
  for (const path of slidePaths) {
    const slide = await load(path);
    if (!slide || attr(slide.doc.documentElement, 'show') === '0') continue;
    const layout = await load(relOfType(slide, 'slideLayout'));
    const master = layout ? await load(relOfType(layout, 'slideMaster')) : null;
    if (!themeLoaded && master) {
      const theme = await load(relOfType(master, 'theme'));
      if (theme) context.theme = readTheme(theme.doc);
      themeLoaded = true;
    }
    const chain: Chain = { slide, layout, master };
    pages.push({
      html: await renderSlide(chain, context, { x: 0, y: 0, w: width, h: height }),
      width: pt(width),
      height: pt(height),
      padding: '0',
      fixed: true,
      background: await background(chain, context),
    });
  }
  if (pages.length === 0) throw new Error('Apresentação sem slides');

  return {
    css: `
section.docx { font-family: ${fontStack(context.theme.minorFont)}; color: ${context.theme.colors.get('dk1') ?? '#000'}; line-height: 1.2; }
.shape { position: absolute; box-sizing: border-box; display: flex; flex-direction: column; overflow: visible; }
.shape p { margin: 0; white-space: pre-wrap; }
.shape img { position: absolute; inset: 0; width: 100%; height: 100%; }
.shape table { border-collapse: collapse; width: 100%; table-layout: fixed; }
.shape td { border: 1px solid #fff; padding: 4pt 6pt; vertical-align: top; }
.bullet { display: inline-block; width: 1.2em; margin-left: -1.2em; text-align: left; }`,
    pages,
  };
}

async function loadPart(zip: JSZip, path: string): Promise<Part | null> {
  const text = await zip.file(path)?.async('string');
  if (!text) return null;
  const relsPath = `${path.split('/').slice(0, -1).join('/')}/_rels/${path.split('/').pop()}.rels`;
  const relsText = await zip.file(relsPath)?.async('string');
  const rels = new Map<string, string>();
  if (relsText) {
    for (const rel of children(parseXml(relsText).documentElement, 'Relationship')) {
      if (attr(rel, 'TargetMode') === 'External') continue;
      rels.set(attr(rel, 'Id') ?? '', resolvePath(path, attr(rel, 'Target') ?? ''));
      rels.set(`type:${(attr(rel, 'Type') ?? '').split('/').pop()}`, resolvePath(path, attr(rel, 'Target') ?? ''));
    }
  }
  return { path, doc: parseXml(text), rels };
}

const relOfType = (part: Part, type: string) => part.rels.get(`type:${type}`);

function readTheme(doc: Document): Theme {
  const colors = new Map<string, string>();
  for (const color of children(find(doc, 'clrScheme'))) {
    const value = child(color, 'srgbClr') ?? child(color, 'sysClr');
    const hex = attr(value, 'val') === 'windowText' ? '000000' : (attr(value, 'lastClr') ?? attr(value, 'val'));
    if (hex) colors.set(color.localName, `#${hex}`);
  }
  return {
    colors,
    majorFont: attr(child(find(doc, 'majorFont'), 'latin'), 'typeface') ?? '',
    minorFont: attr(child(find(doc, 'minorFont'), 'latin'), 'typeface') ?? '',
  };
}

const SCHEME_ALIAS: Record<string, string> = { tx1: 'dk1', tx2: 'dk2', bg1: 'lt1', bg2: 'lt2' };

/** A colour element (srgbClr, schemeClr, …) with its modifiers, as CSS. */
function color(el: Element | null, theme: Theme): string | null {
  if (!el) return null;
  const value = children(el).find((c) => /Clr$/.test(c.localName));
  if (!value) return null;
  let hex: string | undefined;
  const val = attr(value, 'val') ?? '';
  if (value.localName === 'srgbClr') hex = `#${val}`;
  else if (value.localName === 'schemeClr') hex = theme.colors.get(SCHEME_ALIAS[val] ?? val);
  else if (value.localName === 'sysClr') hex = `#${attr(value, 'lastClr') ?? '000000'}`;
  else if (value.localName === 'prstClr') hex = val === 'white' ? '#ffffff' : val === 'black' ? '#000000' : val;
  if (!hex) return null;
  if (!hex.startsWith('#')) return hex;

  let [r, g, b] = [1, 3, 5].map((i) => parseInt(hex!.slice(i, i + 2), 16) / 255);
  let alpha = 1;
  for (const mod of children(value)) {
    const amount = num(attr(mod, 'val')) / 100000;
    if (mod.localName === 'alpha') alpha = amount;
    else if (mod.localName === 'lumMod' || mod.localName === 'lumOff') {
      const [h, s, l] = toHsl(r, g, b);
      [r, g, b] = fromHsl(h, s, Math.min(1, Math.max(0, mod.localName === 'lumMod' ? l * amount : l + amount)));
    } else if (mod.localName === 'tint') {
      [r, g, b] = [r, g, b].map((c) => c + (1 - c) * (1 - amount));
    } else if (mod.localName === 'shade') {
      [r, g, b] = [r, g, b].map((c) => c * amount);
    }
  }
  const [R, G, B] = [r, g, b].map((c) => Math.round(Math.min(1, Math.max(0, c)) * 255));
  return alpha < 1 ? `rgba(${R},${G},${B},${+alpha.toFixed(3)})` : `rgb(${R},${G},${B})`;
}

function toHsl(r: number, g: number, b: number): [number, number, number] {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  const h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h / 6, s, l];
}

function fromHsl(h: number, s: number, l: number): [number, number, number] {
  if (s === 0) return [l, l, l];
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  const hue = (t: number) => {
    if (t < 0) t += 1;
    if (t > 1) t -= 1;
    if (t < 1 / 6) return p + (q - p) * 6 * t;
    if (t < 1 / 2) return q;
    if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
    return p;
  };
  return [hue(h + 1 / 3), hue(h), hue(h - 1 / 3)];
}

function fontStack(face: string): string {
  const fallback = /times|georgia|garamond|cambria|serif|palatino/i.test(face) ? 'serif' : "Carlito, Arial, sans-serif";
  return face ? `'${face.replace(/'/g, '')}', ${fallback}` : fallback;
}

async function picture(part: Part, id: string | null, context: Context): Promise<string | null> {
  const path = id ? part.rels.get(id) : undefined;
  if (!path) return null;
  if (context.pictures.has(path)) return context.pictures.get(path)!;
  const mime = imageMime(path);
  const file = mime ? context.zip.file(path) : null;
  if (!file || !mime) return null; // EMF/WMF can't be drawn by the browser
  const url = `data:${mime};base64,${await file.async('base64')}`;
  context.pictures.set(path, url);
  return url;
}

async function background(chain: Chain, context: Context): Promise<string> {
  for (const part of [chain.slide, chain.layout, chain.master]) {
    const bg = part ? find(part.doc, 'cSld', 'bg') : null;
    if (!bg || !part) continue;
    const props = child(bg, 'bgPr');
    if (props) {
      const fill = await fillCss(props, part, context);
      if (fill) return fill;
    }
    const ref = child(bg, 'bgRef');
    const refColor = color(ref, context.theme);
    if (refColor) return refColor;
  }
  return '#ffffff';
}

/** Fill of a shape or background: solid, first gradient stop or picture. */
async function fillCss(props: Element, part: Part, context: Context): Promise<string | null> {
  const solid = child(props, 'solidFill');
  if (solid) return color(solid, context.theme);
  const gradient = child(props, 'gradFill');
  if (gradient) {
    const stops = children(child(gradient, 'gsLst'), 'gs')
      .map((gs) => `${color(gs, context.theme) ?? 'transparent'} ${num(attr(gs, 'pos')) / 1000}%`)
      .join(', ');
    const angle = num(attr(child(gradient, 'lin'), 'ang')) / 60000;
    return stops ? `linear-gradient(${angle + 90}deg, ${stops})` : null;
  }
  const blip = child(child(props, 'blipFill'), 'blip');
  if (blip) {
    const url = await picture(part, attr(blip, 'embed'), context);
    return url ? `center / cover no-repeat url("${url}")` : null;
  }
  return null;
}

function readTransform(el: Element | null): Transform | null {
  const xfrm = child(el, 'xfrm');
  const off = child(xfrm, 'off');
  const ext = child(xfrm, 'ext');
  if (!off || !ext) return null;
  return { x: num(attr(off, 'x')), y: num(attr(off, 'y')), w: num(attr(ext, 'cx')), h: num(attr(ext, 'cy')) };
}

interface Placeholder {
  type: string;
  idx: string | null;
}

function placeholderOf(shape: Element): Placeholder | null {
  const nv = children(shape).find((c) => c.localName.startsWith('nv'));
  const ph = find(nv ?? null, 'ph');
  if (!ph) return null;
  return { type: attr(ph, 'type') ?? 'body', idx: attr(ph, 'idx') };
}

/** The matching placeholder shape in a layout or master. */
function inheritedShape(part: Part | null, ph: Placeholder): Element | null {
  if (!part) return null;
  const shapes = Array.from(part.doc.getElementsByTagName('*')).filter((e) => e.localName === 'sp');
  const kind = (t: string) => (t === 'ctrTitle' ? 'title' : t === 'subTitle' || t === 'obj' ? 'body' : t);
  const withPh = shapes.map((s) => ({ s, p: placeholderOf(s) })).filter((x) => x.p);
  return (
    (ph.idx !== null ? withPh.find((x) => x.p!.idx === ph.idx)?.s : undefined) ??
    withPh.find((x) => x.p!.type === ph.type)?.s ??
    withPh.find((x) => kind(x.p!.type) === kind(ph.type))?.s ??
    null
  );
}

async function renderSlide(chain: Chain, context: Context, frame: Transform): Promise<string> {
  const html: string[] = [];
  const showMaster = (part: Part) => attr(part.doc.documentElement, 'showMasterSp') !== '0';
  // Decorative shapes of the master and layout (logos, bars), behind the slide's own.
  if (chain.master && chain.layout && showMaster(chain.layout) && showMaster(chain.slide)) {
    html.push(await renderTree(find(chain.master.doc, 'spTree'), { ...chain, slide: chain.master, layout: null, master: null }, context, frame, true));
  }
  if (chain.layout && showMaster(chain.slide)) {
    html.push(await renderTree(find(chain.layout.doc, 'spTree'), { ...chain, slide: chain.layout, layout: chain.master, master: null }, context, frame, true));
  }
  html.push(await renderTree(find(chain.slide.doc, 'spTree'), chain, context, frame, false));
  return html.join('');
}

async function renderTree(tree: Element | null, chain: Chain, context: Context, frame: Transform, decorOnly: boolean): Promise<string> {
  const out: string[] = [];
  for (const el of children(tree)) {
    if (decorOnly && placeholderOf(el)) continue;
    switch (el.localName) {
      case 'sp':
      case 'cxnSp':
        out.push(await renderShape(el, chain, context, frame));
        break;
      case 'pic':
        out.push(await renderPicture(el, chain, context, frame));
        break;
      case 'graphicFrame':
        out.push(renderTable(el, chain, context, frame));
        break;
      case 'grpSp':
        out.push(await renderGroup(el, chain, context, frame, decorOnly));
        break;
      case 'AlternateContent': {
        const fallback = child(el, 'Fallback') ?? child(el, 'Choice');
        if (fallback) out.push(await renderTree(fallback, chain, context, frame, decorOnly));
        break;
      }
    }
  }
  return out.join('');
}

/** Groups map their children's coordinates into the group's box. */
async function renderGroup(el: Element, chain: Chain, context: Context, frame: Transform, decorOnly: boolean) {
  const props = child(el, 'grpSpPr');
  const box = readTransform(props);
  const xfrm = child(props, 'xfrm');
  const chOff = child(xfrm, 'chOff');
  const chExt = child(xfrm, 'chExt');
  if (!box || !chOff || !chExt) return renderTree(el, chain, context, frame, decorOnly);
  const sx = num(attr(chExt, 'cx'), 1) ? box.w / num(attr(chExt, 'cx'), 1) : 1;
  const sy = num(attr(chExt, 'cy'), 1) ? box.h / num(attr(chExt, 'cy'), 1) : 1;
  const inner = await renderTree(el, chain, context, { x: 0, y: 0, w: box.w, h: box.h }, decorOnly);
  // Children are placed in child coordinates; scale them into the group box.
  const ox = num(attr(chOff, 'x'));
  const oy = num(attr(chOff, 'y'));
  return `<div style="position:absolute;left:${pt(box.x - frame.x)};top:${pt(box.y - frame.y)};width:${pt(box.w)};height:${pt(box.h)};">
<div style="position:absolute;left:0;top:0;transform-origin:0 0;transform:scale(${sx},${sy}) translate(${pt(-ox)},${pt(-oy)});">${inner}</div></div>`;
}

function position(box: Transform, frame: Transform, props: Element | null): string {
  const xfrm = child(props, 'xfrm');
  const rot = num(attr(xfrm, 'rot')) / 60000;
  const flip = [attr(xfrm, 'flipH') === '1' ? 'scaleX(-1)' : '', attr(xfrm, 'flipV') === '1' ? 'scaleY(-1)' : '']
    .filter(Boolean)
    .join(' ');
  const transform = [rot ? `rotate(${rot}deg)` : '', flip].filter(Boolean).join(' ');
  return `left:${pt(box.x - frame.x)};top:${pt(box.y - frame.y)};width:${pt(box.w)};height:${pt(box.h)};${transform ? `transform:${transform};` : ''}`;
}

async function renderShape(el: Element, chain: Chain, context: Context, frame: Transform): Promise<string> {
  const props = child(el, 'spPr');
  const ph = placeholderOf(el);
  const fromLayout = ph ? inheritedShape(chain.layout, ph) : null;
  const masterShape = ph ? inheritedShape(chain.master, (fromLayout && placeholderOf(fromLayout)) || ph) : null;
  const box =
    readTransform(props) ?? readTransform(child(fromLayout, 'spPr')) ?? readTransform(child(masterShape, 'spPr'));
  if (!box) return '';

  const css: string[] = [position(box, frame, props)];
  const fill = props ? await fillCss(props, chain.slide, context) : null;
  if (fill) css.push(`background:${fill};`);
  else if (!child(props, 'noFill') && !ph) {
    // Theme style reference (shapes drawn with the default style).
    const fillRef = find(child(el, 'style'), 'fillRef');
    const refColor = fillRef && attr(fillRef, 'idx') !== '0' ? color(fillRef, context.theme) : null;
    if (refColor) css.push(`background:${refColor};`);
  }
  const line = child(props, 'ln');
  if (line && !child(line, 'noFill')) {
    const lineColor = color(child(line, 'solidFill'), context.theme);
    const width = Math.max(0.5, num(attr(line, 'w'), 9525) / EMU_PER_PT);
    if (lineColor) css.push(`border:${width}pt solid ${lineColor};`);
  } else if (!line && !ph) {
    const lnRef = find(child(el, 'style'), 'lnRef');
    const refColor = lnRef && attr(lnRef, 'idx') !== '0' ? color(lnRef, context.theme) : null;
    if (refColor && el.localName === 'cxnSp') css.push(`border-top:1pt solid ${refColor};`);
  }
  const geometry = attr(child(props, 'prstGeom'), 'prst');
  if (geometry === 'ellipse') css.push('border-radius:50%;');
  else if (geometry === 'roundRect') css.push('border-radius:8%;');

  const body = child(el, 'txBody');
  const text = body ? renderText(body, ph, [fromLayout, masterShape], chain, context) : null;
  if (text) {
    const bodyPr = child(body, 'bodyPr');
    const inherited = [fromLayout, masterShape].map((s) => find(s, 'bodyPr'));
    const inset = (name: string, fallback: number) => {
      const value = [bodyPr, ...inherited].map((b) => attr(b, name)).find((v) => v !== null);
      return num(value ?? null, fallback);
    };
    css.push(`padding:${pt(inset('tIns', 45720))} ${pt(inset('rIns', 91440))} ${pt(inset('bIns', 45720))} ${pt(inset('lIns', 91440))};`);
    const anchor = [bodyPr, ...inherited].map((b) => attr(b, 'anchor')).find((v) => v) ?? (ph?.type.includes('itle') ? 'ctr' : 't');
    css.push(`justify-content:${anchor === 'ctr' ? 'center' : anchor === 'b' ? 'flex-end' : 'flex-start'};`);
    if (attr(bodyPr, 'vert') === 'vert270') css.push('writing-mode:vertical-rl;transform:rotate(180deg);');
    else if (attr(bodyPr, 'vert') === 'vert') css.push('writing-mode:vertical-rl;');
  }
  return `<div class="shape" style="${css.join('')}">${text ?? ''}</div>`;
}

interface RunDefaults {
  size: number;
  color: string | null;
  bold: boolean;
  italic: boolean;
  font: string | null;
  bullet: string | null;
}

/** Defaults of a paragraph level from a list style (lstStyle, or the master's text styles). */
function levelDefaults(list: Element | null, level: number, theme: Theme): Partial<RunDefaults> {
  const pPr = child(list, `lvl${level + 1}pPr`);
  if (!pPr) return {};
  const rPr = child(pPr, 'defRPr');
  const out: Partial<RunDefaults> = {};
  if (attr(rPr, 'sz')) out.size = num(attr(rPr, 'sz')) / 100;
  const c = color(child(rPr, 'solidFill'), theme);
  if (c) out.color = c;
  if (attr(rPr, 'b') !== null) out.bold = attr(rPr, 'b') === '1';
  if (attr(rPr, 'i') !== null) out.italic = attr(rPr, 'i') === '1';
  const font = attr(child(rPr, 'latin'), 'typeface');
  if (font) out.font = font;
  if (child(pPr, 'buNone')) out.bullet = null;
  else if (child(pPr, 'buChar')) out.bullet = attr(child(pPr, 'buChar'), 'char') ?? '•';
  else if (child(pPr, 'buAutoNum')) out.bullet = '#';
  return out;
}

function resolveFont(face: string | null, theme: Theme): string | null {
  if (!face) return null;
  if (face === '+mj-lt') return theme.majorFont;
  if (face === '+mn-lt') return theme.minorFont;
  return face;
}

function renderText(body: Element, ph: Placeholder | null, inherited: (Element | null)[], chain: Chain, context: Context): string | null {
  const theme = context.theme;
  const paragraphs = children(body, 'p');
  if (!paragraphs.some((p) => (p.textContent ?? '').trim())) return null;

  const txStyles = chain.master ? find(chain.master.doc, 'txStyles') : null;
  const isTitle = ph?.type === 'title' || ph?.type === 'ctrTitle';
  const isBody = !!ph && !isTitle && !['dt', 'ftr', 'sldNum', 'hdr'].includes(ph.type);
  const masterList = child(txStyles, isTitle ? 'titleStyle' : isBody ? 'bodyStyle' : 'otherStyle');
  const scale = num(attr(child(child(body, 'bodyPr'), 'normAutofit'), 'fontScale'), 100000) / 100000;
  const lists = [child(body, 'lstStyle'), ...inherited.map((s) => find(s, 'lstStyle'))];
  const counters: number[] = [];

  return paragraphs
    .map((p) => {
      const pPr = child(p, 'pPr');
      const level = num(attr(pPr, 'lvl'));
      // Most specific first: the shape's own list style, then layout, master shape, master text styles.
      const base: RunDefaults = {
        size: isTitle ? 44 : isBody ? 28 - level * 4 : 18,
        color: null,
        bold: false,
        italic: false,
        font: isTitle ? theme.majorFont : null,
        bullet: null,
      };
      for (const list of [masterList, ...lists.slice().reverse()]) Object.assign(base, levelDefaults(list, level, theme));
      if (child(pPr, 'buNone')) base.bullet = null;
      else if (child(pPr, 'buChar')) base.bullet = attr(child(pPr, 'buChar'), 'char') ?? '•';
      else if (child(pPr, 'buAutoNum')) base.bullet = '#';
      const defRPr = child(pPr, 'defRPr');
      if (attr(defRPr, 'sz')) base.size = num(attr(defRPr, 'sz')) / 100;

      const align = attr(pPr, 'algn') ?? [...lists, masterList].map((l) => attr(child(l, `lvl${level + 1}pPr`), 'algn')).find((v) => v);
      const style: string[] = [];
      if (align) style.push(`text-align:${{ ctr: 'center', r: 'right', just: 'justify', dist: 'justify' }[align] ?? 'left'};`);
      const marL = attr(pPr, 'marL') ?? [...lists, masterList].map((l) => attr(child(l, `lvl${level + 1}pPr`), 'marL')).find((v) => v);
      if (marL) style.push(`padding-left:${pt(num(marL))};`);
      const spaceBefore = attr(child(child(pPr, 'spcBef'), 'spcPts'), 'val');
      if (spaceBefore) style.push(`margin-top:${num(spaceBefore) / 100}pt;`);
      const spaceAfter = attr(child(child(pPr, 'spcAft'), 'spcPts'), 'val');
      if (spaceAfter) style.push(`margin-bottom:${num(spaceAfter) / 100}pt;`);
      const lineSpacing = attr(child(child(pPr, 'lnSpc'), 'spcPct'), 'val');
      if (lineSpacing) style.push(`line-height:${(num(lineSpacing) / 100000) * 1.2};`);

      let firstSize = base.size;
      const runs = children(p)
        .map((r, i) => {
          if (r.localName === 'br') return '<br>';
          if (r.localName !== 'r' && r.localName !== 'fld') return '';
          const rPr = child(r, 'rPr');
          const size = attr(rPr, 'sz') ? num(attr(rPr, 'sz')) / 100 : base.size;
          if (i === 0) firstSize = size;
          const bold = attr(rPr, 'b') !== null ? attr(rPr, 'b') === '1' : base.bold;
          const italic = attr(rPr, 'i') !== null ? attr(rPr, 'i') === '1' : base.italic;
          const underline = attr(rPr, 'u') && attr(rPr, 'u') !== 'none';
          const strike = attr(rPr, 'strike') && attr(rPr, 'strike') !== 'noStrike';
          const runColor = color(child(rPr, 'solidFill'), theme) ?? base.color;
          const font = resolveFont(attr(child(rPr, 'latin'), 'typeface'), theme) ?? resolveFont(base.font, theme);
          const css = [
            `font-size:${+(size * scale).toFixed(2)}pt;`,
            bold ? 'font-weight:bold;' : '',
            italic ? 'font-style:italic;' : '',
            underline || strike ? `text-decoration:${[underline ? 'underline' : '', strike ? 'line-through' : ''].join(' ').trim()};` : '',
            runColor ? `color:${runColor};` : '',
            font ? `font-family:${fontStack(font)};` : '',
            attr(rPr, 'baseline') && num(attr(rPr, 'baseline')) > 0 ? 'vertical-align:super;' : '',
            attr(rPr, 'baseline') && num(attr(rPr, 'baseline')) < 0 ? 'vertical-align:sub;' : '',
          ].join('');
          return `<span style="${css}">${escapeHtml(child(r, 't')?.textContent ?? '')}</span>`;
        })
        .join('');

      const empty = !(p.textContent ?? '').trim();
      if (empty) {
        const end = attr(child(p, 'endParaRPr'), 'sz');
        const size = end ? num(end) / 100 : base.size;
        return `<p style="${style.join('')}font-size:${+(size * scale).toFixed(2)}pt;">&nbsp;</p>`;
      }
      let bullet = '';
      if (base.bullet && (isBody || child(pPr, 'buChar') || child(pPr, 'buAutoNum'))) {
        counters[level] = (counters[level] ?? 0) + 1;
        counters.length = level + 1;
        const mark = base.bullet === '#' ? `${counters[level]}.` : base.bullet;
        const bulletColor = color(child(pPr, 'buClr'), theme) ?? base.color;
        bullet = `<span class="bullet" style="font-size:${+(firstSize * scale).toFixed(2)}pt;${bulletColor ? `color:${bulletColor};` : ''}">${escapeHtml(mark ?? '')}</span>`;
        if (!marL) style.push(`padding-left:${0.3 + level * 0.5}in;`);
      }
      return `<p style="${style.join('')}">${bullet}${runs}</p>`;
    })
    .join('');
}

function renderTable(el: Element, chain: Chain, context: Context, frame: Transform): string {
  const table = find(el, 'tbl');
  const box = readTransform(el);
  if (!table || !box) return '';
  const cols = children(child(table, 'tblGrid'), 'gridCol').map((c) => num(attr(c, 'w')));
  const colgroup = `<colgroup>${cols.map((w) => `<col style="width:${pt(w)}">`).join('')}</colgroup>`;
  const rows = children(table, 'tr')
    .map((tr, rowIndex) => {
      const cells = children(tr, 'tc')
        .filter((tc) => attr(tc, 'hMerge') !== '1' && attr(tc, 'vMerge') !== '1')
        .map((tc) => {
          const span = num(attr(tc, 'gridSpan'), 1);
          const rowSpan = num(attr(tc, 'rowSpan'), 1);
          const tcPr = child(tc, 'tcPr');
          const fill = color(child(tcPr, 'solidFill'), context.theme) ?? (rowIndex === 0 ? context.theme.colors.get('accent1') : null);
          const text = renderText(child(tc, 'txBody') ?? tc, null, [], chain, context) ?? '';
          const textColor = rowIndex === 0 && !child(tcPr, 'solidFill') ? 'color:#fff;' : '';
          return `<td${span > 1 ? ` colspan="${span}"` : ''}${rowSpan > 1 ? ` rowspan="${rowSpan}"` : ''} style="${fill ? `background:${fill};` : ''}${textColor}">${text}</td>`;
        })
        .join('');
      return `<tr style="height:${pt(num(attr(tr, 'h')))}">${cells}</tr>`;
    })
    .join('');
  return `<div class="shape" style="${position(box, frame, el)}"><table>${colgroup}${rows}</table></div>`;
}

async function renderPicture(el: Element, chain: Chain, context: Context, frame: Transform): Promise<string> {
  const props = child(el, 'spPr');
  const box = readTransform(props);
  if (!box) return '';
  const blipFill = child(el, 'blipFill');
  const url = await picture(chain.slide, attr(child(blipFill, 'blip'), 'embed'), context);
  if (!url) return '';
  // Cropping: srcRect gives what's cut from each side, in thousandths of a percent.
  const crop = child(blipFill, 'srcRect');
  let img = `<img src="${url}" alt="">`;
  if (crop) {
    const [l, t, r, b] = ['l', 't', 'r', 'b'].map((k) => num(attr(crop, k)) / 100000);
    const w = 1 - l - r;
    const h = 1 - t - b;
    if (w > 0 && h > 0) {
      img = `<img src="${url}" alt="" style="width:${100 / w}%;height:${100 / h}%;left:${(-l / w) * 100}%;top:${(-t / h) * 100}%;">`;
    }
  }
  const radius = attr(child(props, 'prstGeom'), 'prst') === 'ellipse' ? 'border-radius:50%;' : '';
  return `<div class="shape" style="${position(box, frame, props)}overflow:hidden;${radius}">${img}</div>`;
}
