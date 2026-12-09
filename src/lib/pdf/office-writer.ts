import JSZip from 'jszip';
import type { Run } from './pdf-layout';

/**
 * Minimal writers for Word (.docx) and PowerPoint (.pptx) files: just the
 * parts the converters need (paragraphs with formatting, pictures, page sizes).
 */

const xml = (body: string) => `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n${body}`;
const esc = (text: string) =>
  text
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f￾￿]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
const twips = (pt: number) => Math.max(0, Math.round(pt * 20));
const emu = (pt: number) => Math.max(1, Math.round(pt * 12700));

export interface OfficeImage {
  data: Uint8Array;
  type: 'png' | 'jpeg';
  /** Size on the page, in points. */
  width: number;
  height: number;
}

export type DocxBlock =
  | {
      kind: 'paragraph';
      runs: Run[];
      align?: 'left' | 'center' | 'right';
      /** Space above, left indent and first-line indent, in points. */
      spaceBefore?: number;
      indent?: number;
      firstLine?: number;
      /** Exact distance between lines, in points. */
      lineHeight?: number;
      /** Left tab stops, in points from the left margin (table columns). */
      tabs?: number[];
    }
  | { kind: 'image'; image: OfficeImage; spaceBefore?: number; indent?: number };

export interface DocxSection {
  width: number;
  height: number;
  margins: { top: number; right: number; bottom: number; left: number };
  blocks: DocxBlock[];
}

const FONTS: Record<Run['family'], string> = { sans: 'Arial', serif: 'Times New Roman', mono: 'Courier New' };

export async function writeDocx(sections: DocxSection[]): Promise<Blob> {
  const zip = new JSZip();
  const media: { id: string; path: string; data: Uint8Array }[] = [];
  let drawing = 0;

  const runXml = (run: Run) => {
    const font = esc(run.font || FONTS[run.family]);
    const half = Math.max(2, Math.round(run.size * 2));
    const props = `<w:rPr><w:rFonts w:ascii="${font}" w:hAnsi="${font}" w:cs="${font}"/>${run.bold ? '<w:b/>' : ''}${
      run.italic ? '<w:i/>' : ''
    }<w:sz w:val="${half}"/><w:szCs w:val="${half}"/></w:rPr>`;
    const parts = run.text.split('\t').map((t) => (t ? `<w:t xml:space="preserve">${esc(t)}</w:t>` : ''));
    return `<w:r>${props}${parts.join('<w:tab/>')}</w:r>`;
  };

  const imageXml = (image: OfficeImage) => {
    drawing += 1;
    const id = `rIdImg${drawing}`;
    const path = `media/image${drawing}.${image.type === 'png' ? 'png' : 'jpeg'}`;
    media.push({ id, path, data: image.data });
    const cx = emu(image.width);
    const cy = emu(image.height);
    return `<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${cx}" cy="${cy}"/><wp:docPr id="${drawing}" name="Imagem ${drawing}"/><wp:cNvGraphicFramePr><a:graphicFrameLocks noChangeAspect="1"/></wp:cNvGraphicFramePr><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic><pic:nvPicPr><pic:cNvPr id="${drawing}" name="Imagem ${drawing}"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="${id}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>`;
  };

  const sectPr = (s: DocxSection) =>
    `<w:sectPr><w:pgSz w:w="${twips(s.width)}" w:h="${twips(s.height)}"${s.width > s.height ? ' w:orient="landscape"' : ''}/><w:pgMar w:top="${twips(
      s.margins.top,
    )}" w:right="${twips(s.margins.right)}" w:bottom="${twips(s.margins.bottom)}" w:left="${twips(
      s.margins.left,
    )}" w:header="0" w:footer="0" w:gutter="0"/></w:sectPr>`;

  const body: string[] = [];
  sections.forEach((section, si) => {
    const last = si === sections.length - 1;
    const blocks = section.blocks.length ? section.blocks : [{ kind: 'paragraph', runs: [] } as DocxBlock];
    blocks.forEach((block, bi) => {
      // A section ends with the paragraph that carries its properties; the last one goes in <w:body>.
      const closes = !last && bi === blocks.length - 1 ? sectPr(section) : '';
      const spacing = `<w:spacing w:before="${twips(block.spaceBefore ?? 0)}" w:after="0"${
        block.kind === 'paragraph' && block.lineHeight ? ` w:line="${twips(block.lineHeight)}" w:lineRule="exact"` : ' w:line="240" w:lineRule="auto"'
      }/>`;
      const indent =
        block.indent || (block.kind === 'paragraph' && block.firstLine)
          ? `<w:ind w:left="${twips(block.indent ?? 0)}"${
              block.kind === 'paragraph' && block.firstLine
                ? block.firstLine > 0
                  ? ` w:firstLine="${twips(block.firstLine)}"`
                  : ` w:hanging="${twips(-block.firstLine)}"`
                : ''
            }/>`
          : '';
      const tabs =
        block.kind === 'paragraph' && block.tabs?.length
          ? `<w:tabs>${block.tabs.map((t) => `<w:tab w:val="left" w:pos="${twips(t)}"/>`).join('')}</w:tabs>`
          : '';
      const jc = block.kind === 'paragraph' && block.align && block.align !== 'left' ? `<w:jc w:val="${block.align}"/>` : '';
      const content = block.kind === 'paragraph' ? block.runs.map(runXml).join('') : imageXml(block.image);
      body.push(`<w:p><w:pPr>${tabs}${spacing}${indent}${jc}${closes}</w:pPr>${content}</w:p>`);
    });
    if (last) body.push(sectPr(section));
  });

  zip.file(
    'word/document.xml',
    xml(
      `<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><w:body>${body.join('')}</w:body></w:document>`,
    ),
  );
  zip.file(
    'word/styles.xml',
    xml(
      `<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial" w:cs="Arial" w:eastAsia="Arial"/><w:sz w:val="22"/><w:szCs w:val="22"/><w:lang w:val="pt-BR"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="0" w:line="240" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style></w:styles>`,
    ),
  );
  for (const m of media) zip.file(`word/${m.path}`, m.data);
  zip.file(
    'word/_rels/document.xml.rels',
    xml(
      `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rIdStyles" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>${media
        .map((m) => `<Relationship Id="${m.id}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="${m.path}"/>`)
        .join('')}</Relationships>`,
    ),
  );
  zip.file(
    '_rels/.rels',
    xml(
      `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`,
    ),
  );
  zip.file(
    '[Content_Types].xml',
    xml(
      `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Default Extension="jpeg" ContentType="image/jpeg"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/></Types>`,
    ),
  );
  return zip.generateAsync({
    type: 'blob',
    mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    compression: 'DEFLATE',
  });
}

const P_NS =
  'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"';
const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const EMPTY_TREE =
  '<p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>';
const rels = (items: [string, string, string][]) =>
  xml(
    `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${items
      .map(([id, type, target]) => `<Relationship Id="${id}" Type="${REL}/${type}" Target="${target}"/>`)
      .join('')}</Relationships>`,
  );

const THEME = `<a:theme ${P_NS} name="Office"><a:themeElements><a:clrScheme name="Office"><a:dk1><a:srgbClr val="000000"/></a:dk1><a:lt1><a:srgbClr val="FFFFFF"/></a:lt1><a:dk2><a:srgbClr val="44546A"/></a:dk2><a:lt2><a:srgbClr val="E7E6E6"/></a:lt2><a:accent1><a:srgbClr val="4472C4"/></a:accent1><a:accent2><a:srgbClr val="ED7D31"/></a:accent2><a:accent3><a:srgbClr val="A5A5A5"/></a:accent3><a:accent4><a:srgbClr val="FFC000"/></a:accent4><a:accent5><a:srgbClr val="5B9BD5"/></a:accent5><a:accent6><a:srgbClr val="70AD47"/></a:accent6><a:hlink><a:srgbClr val="0563C1"/></a:hlink><a:folHlink><a:srgbClr val="954F72"/></a:folHlink></a:clrScheme><a:fontScheme name="Office"><a:majorFont><a:latin typeface="Calibri Light"/><a:ea typeface=""/><a:cs typeface=""/></a:majorFont><a:minorFont><a:latin typeface="Calibri"/><a:ea typeface=""/><a:cs typeface=""/></a:minorFont></a:fontScheme><a:fmtScheme name="Office"><a:fillStyleLst><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:fillStyleLst><a:lnStyleLst><a:ln w="6350"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln><a:ln w="12700"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln><a:ln w="19050"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln></a:lnStyleLst><a:effectStyleLst><a:effectStyle><a:effectLst/></a:effectStyle><a:effectStyle><a:effectLst/></a:effectStyle><a:effectStyle><a:effectLst/></a:effectStyle></a:effectStyleLst><a:bgFillStyleLst><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:bgFillStyleLst></a:fmtScheme></a:themeElements></a:theme>`;

/** A presentation with one picture per slide, filling it (the slide size comes from the first picture). */
export async function writePptx(slides: OfficeImage[]): Promise<Blob> {
  const zip = new JSZip();
  // PowerPoint accepts slides from 1 to 56 inches on each side.
  const fit = Math.min(1, 51206400 / emu(slides[0].width), 51206400 / emu(slides[0].height));
  const cx = Math.max(914400, Math.round(emu(slides[0].width) * fit));
  const cy = Math.max(914400, Math.round(emu(slides[0].height) * fit));

  zip.file(
    '[Content_Types].xml',
    xml(
      `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Default Extension="jpeg" ContentType="image/jpeg"/><Override PartName="/ppt/presentation.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml"/><Override PartName="/ppt/slideMasters/slideMaster1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideMaster+xml"/><Override PartName="/ppt/slideLayouts/slideLayout1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideLayout+xml"/><Override PartName="/ppt/theme/theme1.xml" ContentType="application/vnd.openxmlformats-officedocument.theme+xml"/>${slides
        .map((_, i) => `<Override PartName="/ppt/slides/slide${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slide+xml"/>`)
        .join('')}</Types>`,
    ),
  );
  zip.file('_rels/.rels', rels([['rId1', 'officeDocument', 'ppt/presentation.xml']]));
  zip.file(
    'ppt/presentation.xml',
    xml(
      `<p:presentation ${P_NS} saveSubsetFonts="1"><p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rId1"/></p:sldMasterIdLst><p:sldIdLst>${slides
        .map((_, i) => `<p:sldId id="${256 + i}" r:id="rId${i + 3}"/>`)
        .join('')}</p:sldIdLst><p:sldSz cx="${cx}" cy="${cy}"/><p:notesSz cx="6858000" cy="9144000"/></p:presentation>`,
    ),
  );
  zip.file(
    'ppt/_rels/presentation.xml.rels',
    rels([
      ['rId1', 'slideMaster', 'slideMasters/slideMaster1.xml'],
      ['rId2', 'theme', 'theme/theme1.xml'],
      ...slides.map((_, i): [string, string, string] => [`rId${i + 3}`, 'slide', `slides/slide${i + 1}.xml`]),
    ]),
  );
  zip.file('ppt/theme/theme1.xml', xml(THEME));
  zip.file(
    'ppt/slideMasters/slideMaster1.xml',
    xml(
      `<p:sldMaster ${P_NS}><p:cSld><p:bg><p:bgRef idx="1001"><a:schemeClr val="bg1"/></p:bgRef></p:bg>${EMPTY_TREE}</p:spTree></p:cSld><p:clrMap bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"/><p:sldLayoutIdLst><p:sldLayoutId id="2147483649" r:id="rId1"/></p:sldLayoutIdLst></p:sldMaster>`,
    ),
  );
  zip.file(
    'ppt/slideMasters/_rels/slideMaster1.xml.rels',
    rels([
      ['rId1', 'slideLayout', '../slideLayouts/slideLayout1.xml'],
      ['rId2', 'theme', '../theme/theme1.xml'],
    ]),
  );
  zip.file(
    'ppt/slideLayouts/slideLayout1.xml',
    xml(`<p:sldLayout ${P_NS} type="blank" preserve="1"><p:cSld name="Em branco">${EMPTY_TREE}</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sldLayout>`),
  );
  zip.file('ppt/slideLayouts/_rels/slideLayout1.xml.rels', rels([['rId1', 'slideMaster', '../slideMasters/slideMaster1.xml']]));

  slides.forEach((image, i) => {
    const n = i + 1;
    const ext = image.type === 'png' ? 'png' : 'jpeg';
    zip.file(`ppt/media/slide${n}.${ext}`, image.data);
    // Fit pages of another size inside the slide, centred.
    const scale = Math.min(cx / emu(image.width), cy / emu(image.height));
    const w = Math.round(emu(image.width) * scale);
    const h = Math.round(emu(image.height) * scale);
    zip.file(
      `ppt/slides/slide${n}.xml`,
      xml(
        `<p:sld ${P_NS}><p:cSld>${EMPTY_TREE}<p:pic><p:nvPicPr><p:cNvPr id="2" name="Página ${n}"/><p:cNvPicPr><a:picLocks noChangeAspect="1"/></p:cNvPicPr><p:nvPr/></p:nvPicPr><p:blipFill><a:blip r:embed="rId2"/><a:stretch><a:fillRect/></a:stretch></p:blipFill><p:spPr><a:xfrm><a:off x="${Math.round(
          (cx - w) / 2,
        )}" y="${Math.round((cy - h) / 2)}"/><a:ext cx="${w}" cy="${h}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr></p:pic></p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sld>`,
      ),
    );
    zip.file(
      `ppt/slides/_rels/slide${n}.xml.rels`,
      rels([
        ['rId1', 'slideLayout', '../slideLayouts/slideLayout1.xml'],
        ['rId2', 'image', `../media/slide${n}.${ext}`],
      ]),
    );
  });

  return zip.generateAsync({
    type: 'blob',
    mimeType: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    compression: 'DEFLATE',
  });
}
