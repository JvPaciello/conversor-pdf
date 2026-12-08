import JSZip from 'jszip';
import { odtToHtml, splitPages } from '../odt-to-html';
import { readPptx } from '../pptx-to-html';
import { readEpub } from '../epub-to-html';
import { cleanHtml } from '../web-page';
import { resolvePath } from '../xml-util';
import { PAGE_BREAK } from '../prose-css';

const ODF = 'xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0" xmlns:style="urn:oasis:names:tc:opendocument:xmlns:style:1.0" xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0" xmlns:table="urn:oasis:names:tc:opendocument:xmlns:table:1.0" xmlns:fo="urn:oasis:names:tc:opendocument:xmlns:xsl-fo-compatible:1.0" xmlns:draw="urn:oasis:names:tc:opendocument:xmlns:drawing:1.0" xmlns:xlink="http://www.w3.org/1999/xlink" xmlns:svg="urn:oasis:names:tc:opendocument:xmlns:svg-compatible:1.0"';

describe('odtToHtml', () => {
  it('reads paragraphs, styles, lists, tables, pictures and page breaks', () => {
    const content = `<office:document-content ${ODF}><office:automatic-styles>
<style:style style:name="P1" style:family="paragraph"><style:paragraph-properties fo:text-align="center"/><style:text-properties fo:font-weight="bold"/></style:style>
<style:style style:name="P2" style:family="paragraph"><style:paragraph-properties fo:break-before="page"/></style:style>
<text:list-style style:name="L1"><text:list-level-style-number text:level="1"/></text:list-style>
</office:automatic-styles><office:body><office:text>
<text:h text:outline-level="2">Título</text:h>
<text:p text:style-name="P1">Centro<text:s text:c="2"/>fim<text:tab/>x</text:p>
<text:list text:style-name="L1"><text:list-item><text:p>Um</text:p></text:list-item></text:list>
<table:table><table:table-row><table:table-cell table:number-columns-spanned="2"><text:p>A &amp; B</text:p></table:table-cell></table:table-row></table:table>
<text:p text:style-name="P2">Nova página<draw:frame svg:width="2cm" svg:height="1cm"><draw:image xlink:href="Pictures/a.png"/></draw:frame></text:p>
</office:text></office:body></office:document-content>`;
    const styles = `<office:document-styles ${ODF}><office:automatic-styles><style:page-layout style:name="pm1"><style:page-layout-properties fo:page-width="21.59cm" fo:page-height="27.94cm" fo:margin-top="1cm" fo:margin-bottom="1cm" fo:margin-left="2cm" fo:margin-right="2cm"/></style:page-layout></office:automatic-styles><office:master-styles><style:master-page style:name="Standard" style:page-layout-name="pm1"/></office:master-styles></office:document-styles>`;
    const doc = odtToHtml({ content, styles, picture: (p) => (p === 'Pictures/a.png' ? 'data:image/png;base64,AA' : undefined) });
    expect(doc.pages).toHaveLength(2);
    expect(doc.pages[0]).toMatchObject({ width: '21.59cm', height: '27.94cm', padding: '1cm 2cm 1cm 2cm' });
    const first = doc.pages[0].html;
    expect(first).toContain('<h2>Título</h2>');
    expect(first).toContain('<p style="font-weight:bold;text-align:center;">Centro  fim<span class="tab"></span>x</p>');
    expect(first).toContain('<ol><li><p>Um</p></li></ol>');
    expect(first).toContain('<td colspan="2"><p>A &amp; B</p></td>');
    expect(doc.pages[1].html).toContain('<img src="data:image/png;base64,AA" style="width:2cm;height:1cm;" alt="">');
  });

  it('splits pages only at markers', () => {
    expect(splitPages(`a${PAGE_BREAK}b`)).toEqual(['a', 'b']);
    expect(splitPages('')).toEqual(['']);
  });
});

describe('cleanHtml', () => {
  it('drops scripts, handlers and frames but keeps styles', () => {
    const page = cleanHtml(`<html><head><title>T</title><style>p{color:red}</style><script>alert(1)</script></head>
<body><p onclick="x()">Oi</p><a href="javascript:alert(1)">l</a><iframe src="x"></iframe><img data-src="a.png"></body></html>`);
    expect(page.title).toBe('T');
    expect(page.styles).toBe('<style>p{color:red}</style>');
    expect(page.body).toContain('<p>Oi</p>');
    expect(page.body).not.toMatch(/script|onclick|javascript|iframe/);
    expect(page.body).toContain('src="a.png"');
  });
});

describe('resolvePath', () => {
  it('resolves relative paths inside archives', () => {
    expect(resolvePath('OEBPS/Text/c1.xhtml', '../Images/a%20b.png#x')).toBe('OEBPS/Images/a b.png');
    expect(resolvePath('ppt/slides/slide1.xml', '../media/image1.png')).toBe('ppt/media/image1.png');
  });
});

const P = 'xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"';
const rels = (items: [string, string, string][]) =>
  `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${items
    .map(([id, type, target]) => `<Relationship Id="${id}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/${type}" Target="${target}"/>`)
    .join('')}</Relationships>`;

describe('readPptx', () => {
  it('lays out visible slides with inherited placeholder positions, text and pictures', async () => {
    const zip = new JSZip();
    zip.file('ppt/presentation.xml', `<p:presentation ${P}><p:sldIdLst><p:sldId id="256" r:id="rId1"/><p:sldId id="257" r:id="rId2"/></p:sldIdLst><p:sldSz cx="9144000" cy="5143500"/></p:presentation>`);
    zip.file('ppt/_rels/presentation.xml.rels', rels([['rId1', 'slide', 'slides/slide1.xml'], ['rId2', 'slide', 'slides/slide2.xml']]));
    zip.file('ppt/slides/slide1.xml', `<p:sld ${P}><p:cSld><p:spTree>
<p:sp><p:nvSpPr><p:cNvPr id="2" name="T"/><p:cNvSpPr/><p:nvPr><p:ph type="title"/></p:nvPr></p:nvSpPr><p:spPr/>
<p:txBody><a:bodyPr/><a:p><a:r><a:rPr lang="pt-BR" b="1"><a:solidFill><a:schemeClr val="accent1"/></a:solidFill></a:rPr><a:t>Olá &lt;mundo&gt;</a:t></a:r></a:p></p:txBody></p:sp>
<p:pic><p:nvPicPr><p:cNvPr id="3" name="P"/><p:cNvPicPr/><p:nvPr/></p:nvPicPr><p:blipFill><a:blip r:embed="rId5"/></p:blipFill><p:spPr><a:xfrm><a:off x="12700" y="25400"/><a:ext cx="127000" cy="127000"/></a:xfrm></p:spPr></p:pic>
</p:spTree></p:cSld></p:sld>`);
    zip.file('ppt/slides/_rels/slide1.xml.rels', rels([['rId1', 'slideLayout', '../slideLayouts/slideLayout1.xml'], ['rId5', 'image', '../media/image1.png']]));
    zip.file('ppt/slides/slide2.xml', `<p:sld ${P} show="0"><p:cSld><p:spTree/></p:cSld></p:sld>`);
    zip.file('ppt/slides/_rels/slide2.xml.rels', rels([['rId1', 'slideLayout', '../slideLayouts/slideLayout1.xml']]));
    zip.file('ppt/slideLayouts/slideLayout1.xml', `<p:sldLayout ${P}><p:cSld><p:spTree>
<p:sp><p:nvSpPr><p:cNvPr id="2" name="T"/><p:cNvSpPr/><p:nvPr><p:ph type="title"/></p:nvPr></p:nvSpPr><p:spPr><a:xfrm><a:off x="635000" y="254000"/><a:ext cx="7620000" cy="1270000"/></a:xfrm></p:spPr></p:sp>
</p:spTree></p:cSld></p:sldLayout>`);
    zip.file('ppt/slideLayouts/_rels/slideLayout1.xml.rels', rels([['rId1', 'slideMaster', '../slideMasters/slideMaster1.xml']]));
    zip.file('ppt/slideMasters/slideMaster1.xml', `<p:sldMaster ${P}><p:cSld><p:bg><p:bgPr><a:solidFill><a:srgbClr val="FFEEDD"/></a:solidFill></p:bgPr></p:bg><p:spTree/></p:cSld>
<p:txStyles><p:titleStyle><a:lvl1pPr><a:defRPr sz="4000"/></a:lvl1pPr></p:titleStyle></p:txStyles></p:sldMaster>`);
    zip.file('ppt/slideMasters/_rels/slideMaster1.xml.rels', rels([['rId1', 'theme', '../theme/theme1.xml']]));
    zip.file('ppt/theme/theme1.xml', `<a:theme ${P}><a:themeElements><a:clrScheme name="x"><a:dk1><a:srgbClr val="111111"/></a:dk1><a:accent1><a:srgbClr val="FF0000"/></a:accent1></a:clrScheme>
<a:fontScheme name="f"><a:majorFont><a:latin typeface="Georgia"/></a:majorFont><a:minorFont><a:latin typeface="Arial"/></a:minorFont></a:fontScheme></a:themeElements></a:theme>`);
    zip.file('ppt/media/image1.png', new Uint8Array([137, 80, 78, 71]));

    const doc = await readPptx(zip);
    expect(doc.pages).toHaveLength(1);
    const [slide] = doc.pages;
    expect(slide).toMatchObject({ width: '720pt', height: '405pt', fixed: true, background: 'rgb(255,238,221)' });
    expect(slide.html).toContain('left:50pt;top:20pt;width:600pt;height:100pt;');
    expect(slide.html).toContain('font-size:40pt;font-weight:bold;color:rgb(255,0,0);font-family:\'Georgia\', serif;');
    expect(slide.html).toContain('Olá &lt;mundo&gt;');
    expect(slide.html).toContain('<img src="data:image/png;base64,iVBORw==" alt="">');
    expect(doc.css).toContain("font-family: 'Arial'");
  });
});

describe('readEpub', () => {
  it('follows the spine and embeds pictures', async () => {
    const zip = new JSZip();
    zip.file('META-INF/container.xml', '<container><rootfiles><rootfile full-path="OEBPS/content.opf"/></rootfiles></container>');
    zip.file('OEBPS/content.opf', `<package><manifest>
<item id="c2" href="Text/c2.xhtml" media-type="application/xhtml+xml"/><item id="c1" href="Text/c1.xhtml" media-type="application/xhtml+xml"/>
<item id="css" href="style.css" media-type="text/css"/><item id="img" href="Images/a.png" media-type="image/png"/>
</manifest><spine><itemref idref="c1"/><itemref idref="c2"/></spine></package>`);
    zip.file('OEBPS/style.css', 'h1 { color: navy; background: url(x.png); }');
    zip.file('OEBPS/Text/c1.xhtml', '<html><body><h1>Capítulo 1</h1><img src="../Images/a.png"/><script>x()</script></body></html>');
    zip.file('OEBPS/Text/c2.xhtml', '<html><body><p>Capítulo 2</p></body></html>');
    zip.file('OEBPS/Images/a.png', new Uint8Array([137, 80, 78, 71]));
    const doc = await readEpub(zip);
    expect(doc.pages.map((p) => p.html.replace(/<[^>]+>/g, ''))).toEqual(['Capítulo 1', 'Capítulo 2']);
    expect(doc.pages[0].html).toContain('src="data:image/png;base64,iVBORw=="');
    expect(doc.pages[0].html).not.toContain('script');
    expect(doc.css).toContain('h1 { color: navy; background: none; }');
  });
});
