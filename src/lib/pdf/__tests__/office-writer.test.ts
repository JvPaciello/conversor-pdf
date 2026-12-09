/** @jest-environment node */
import JSZip from 'jszip';
import { writeFileSync } from 'fs';
import { writeDocx, writePptx } from '../office-writer';

const PNG = Uint8Array.from(
  Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64'),
);
const run = (text: string, extra = {}) => ({ text, size: 11, bold: false, italic: false, family: 'sans' as const, ...extra });

async function unzip(blob: Blob) {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  if (process.env.OFFICE_OUT) writeFileSync(process.env.OFFICE_OUT + (blob.type.includes('word') ? '.docx' : '.pptx'), bytes);
  return JSZip.loadAsync(bytes);
}

describe('writeDocx', () => {
  it('writes paragraphs, formatting, pictures and one section per page', async () => {
    const zip = await unzip(
      await writeDocx([
        {
          width: 595,
          height: 842,
          margins: { top: 50, right: 50, bottom: 40, left: 60 },
          blocks: [
            { kind: 'paragraph', runs: [run('Título & <cia>', { bold: true, size: 18 })], align: 'center' },
            { kind: 'paragraph', runs: [run('Nome\tValor'), run(' itálico', { italic: true, family: 'serif' })], spaceBefore: 12, indent: 10, firstLine: -5, lineHeight: 14, tabs: [100] },
          ],
        },
        { width: 842, height: 595, margins: { top: 0, right: 0, bottom: 0, left: 0 }, blocks: [{ kind: 'image', image: { data: PNG, type: 'png', width: 842, height: 594 } }] },
      ]),
    );
    const doc = await zip.file('word/document.xml')!.async('string');
    expect(doc).toContain('<w:jc w:val="center"/>');
    expect(doc).toContain('<w:b/><w:sz w:val="36"/>');
    expect(doc).toContain('Título &amp; &lt;cia&gt;');
    expect(doc).toContain('<w:t xml:space="preserve">Nome</w:t><w:tab/><w:t xml:space="preserve">Valor</w:t>');
    expect(doc).toContain('w:rFonts w:ascii="Times New Roman"');
    expect(doc).toContain('<w:tabs><w:tab w:val="left" w:pos="2000"/></w:tabs><w:spacing w:before="240" w:after="0" w:line="280" w:lineRule="exact"/><w:ind w:left="200" w:hanging="100"/>');
    expect(doc.match(/<w:sectPr>/g)).toHaveLength(2);
    expect(doc).toContain('<w:pgSz w:w="16840" w:h="11900" w:orient="landscape"/>');
    expect(doc).toContain('<a:blip r:embed="rIdImg1"/>');
    expect(zip.file('word/media/image1.png')).not.toBeNull();
    expect(await zip.file('word/_rels/document.xml.rels')!.async('string')).toContain('Target="media/image1.png"');
  });
});

describe('writePptx', () => {
  it('puts each picture on a slide the size of the first one', async () => {
    const zip = await unzip(
      await writePptx([
        { data: PNG, type: 'png', width: 720, height: 405 },
        { data: PNG, type: 'jpeg', width: 405, height: 720 },
      ]),
    );
    const pres = await zip.file('ppt/presentation.xml')!.async('string');
    expect(pres).toContain('<p:sldSz cx="9144000" cy="5143500"/>');
    expect(pres.match(/<p:sldId /g)).toHaveLength(2);
    const second = await zip.file('ppt/slides/slide2.xml')!.async('string');
    // Portrait page fitted inside the landscape slide, centred.
    expect(second).toContain('<a:ext cx="2893219" cy="5143500"/>');
    expect(zip.file('ppt/media/slide2.jpeg')).not.toBeNull();
  });
});
