import { ACCEPTED_FORMATS, acceptAttr, ALL_FORMATS, getTool, matchesFormats, PDF_EXPORTS, toolForFile, TOOLS } from '../tools';

describe('tools', () => {
  it('routes files to the right converter by extension', () => {
    expect(toolForFile('contrato.DOCX')?.id).toBe('word');
    expect(toolForFile('notas.txt')?.id).toBe('word');
    expect(toolForFile('vendas.ods')?.id).toBe('excel');
    expect(toolForFile('dados.csv')?.id).toBe('excel');
    expect(toolForFile('foto.jpeg')?.id).toBe('imagem');
    expect(toolForFile('relatorio.pdf')?.id).toBe('editar');
    expect(toolForFile('antigo.doc')).toBeUndefined();
    expect(toolForFile('livro.epub')?.id).toBe('word');
    expect(toolForFile('config.json')?.id).toBe('word');
    expect(toolForFile('aula.pptx')?.id).toBe('powerpoint');
    expect(toolForFile('contas.numbers')?.id).toBe('excel');
    expect(toolForFile('IMG_0001.HEIC')?.id).toBe('imagem');
    expect(toolForFile('scan.tif')?.id).toBe('imagem');
  });

  it('builds the accept attribute for file inputs', () => {
    expect(acceptAttr(getTool('powerpoint').formats)).toBe('.pptx,.ppsx,.potx,.pptm,.ppsm');
    expect(matchesFormats('a.webp', getTool('imagem').formats)).toBe(true);
  });

  it('lists the PDF-to-other-format tools without taking PDFs from the editor', () => {
    expect(PDF_EXPORTS.map((t) => t.output?.ext)).toEqual(['docx', 'xlsx', 'pptx', 'jpg', 'txt']);
    expect(toolForFile('a.pdf')?.id).toBe('editar');
    expect(TOOLS.filter((t) => t.nav !== false).map((t) => t.navLabel)).toContain('Converter PDF');
  });

  it('keeps tool paths unique', () => {
    expect(new Set(TOOLS.map((t) => t.path)).size).toBe(TOOLS.length);
  });

  it('lets the merge tool take every format, and lists each format once', () => {
    const merge = getTool('juntar');
    for (const f of ACCEPTED_FORMATS) expect(matchesFormats(`a.${f.ext}`, merge.formats)).toBe(true);
    expect(new Set(ACCEPTED_FORMATS.map((f) => f.ext)).size).toBe(ACCEPTED_FORMATS.length);
  });

  it('hides variants from the listed formats', () => {
    const shown = ALL_FORMATS.map((f) => f.ext);
    expect(shown).toEqual(expect.arrayContaining(['docx', 'odt', 'epub', 'pptx', 'heic', 'numbers', 'pdf']));
    expect(shown).not.toEqual(expect.arrayContaining(['jpeg']));
    expect(shown).not.toContain('json');
  });
});
