import { extensionOf } from './format';
import { CODE_EXTS, PLAIN_TEXT_EXTS, SLIDE_EXTS } from './pdf/document-kinds';

export type ToolId =
  | 'word'
  | 'excel'
  | 'powerpoint'
  | 'imagem'
  | 'editar'
  | 'juntar'
  | 'pdf-word'
  | 'pdf-excel'
  | 'pdf-powerpoint'
  | 'pdf-jpg'
  | 'pdf-texto';
export type FormatFamily = 'doc' | 'sheet' | 'slides' | 'image' | 'pdf';

export interface FileFormat {
  ext: string;
  family: FormatFamily;
  /** False for variants that are accepted but not shown as badges (templates, code files…). */
  listed?: boolean;
}

export interface Tool {
  id: ToolId;
  path: string;
  name: string;
  navLabel: string;
  family: FormatFamily;
  formats: FileFormat[];
  /** Tools that turn a PDF into another format: what they produce. */
  output?: FileFormat;
  /** False keeps the tool out of the desktop header (the PDF-to-X tools share one entry). */
  nav?: boolean;
  multiple: boolean;
  headline: string;
  lead: string;
  summary: string;
  metaTitle: string;
  metaDescription: string;
  steps: { title: string; text: string }[];
  notes: string[];
  faqs: { q: string; a: string }[];
}

const format = (family: FormatFamily) => (ext: string, listed = true): FileFormat => ({ ext, family, listed });
const doc = format('doc');
const sheet = format('sheet');
const slides = format('slides');
const image = format('image');
const pdf = format('pdf');

export const MAX_IMAGES = 100;
export const MAX_MERGE_FILES = 50;

const DOC_FORMATS = [
  ...['docx', 'odt', 'rtf', 'txt', 'md', 'html', 'epub'].map((ext) => doc(ext)),
  ...['docm', 'dotx', 'dotm', 'markdown', 'htm', 'xhtml'].map((ext) => doc(ext, false)),
  ...[...PLAIN_TEXT_EXTS, ...CODE_EXTS].filter((ext) => ext !== 'txt').map((ext) => doc(ext, false)),
];
const SHEET_FORMATS = [
  ...['xlsx', 'xls', 'ods', 'csv', 'numbers'].map((ext) => sheet(ext)),
  ...['xlsm', 'xlsb', 'xltx', 'xltm', 'fods', 'tsv', 'dbf'].map((ext) => sheet(ext, false)),
];
const SLIDE_FORMATS = SLIDE_EXTS.map((ext) => slides(ext, ext === 'pptx' || ext === 'ppsx'));
const IMAGE_FORMATS = [
  ...['jpg', 'png', 'webp', 'heic', 'gif', 'tiff', 'svg', 'bmp', 'avif'].map((ext) => image(ext)),
  ...['jpeg', 'jfif', 'heif', 'tif', 'ico'].map((ext) => image(ext, false)),
];

export const TOOLS: Tool[] = [
  {
    id: 'word',
    path: '/conversores/word-para-pdf',
    name: 'Word para PDF',
    navLabel: 'Word',
    family: 'doc',
    formats: DOC_FORMATS,
    multiple: false,
    headline: 'Converter Word e outros documentos para PDF',
    lead: 'Transforme documentos Word, LibreOffice (.odt), RTF, Markdown, páginas HTML, e-books EPUB e arquivos de texto em PDF, mantendo fontes, tabelas, imagens e quebras de página. A conversão acontece no seu navegador.',
    summary: 'Word, ODT, RTF, Markdown, HTML, EPUB e texto, com tabelas e imagens.',
    metaTitle: 'Converter Word para PDF grátis: DOCX, ODT, RTF, EPUB e mais',
    metaDescription:
      'Converta Word (.docx), LibreOffice (.odt), RTF, Markdown, HTML, EPUB e .txt para PDF online, de graça e sem cadastro. O documento é processado no seu navegador e não é enviado para nenhum servidor.',
    steps: [
      { title: 'Escolha o documento', text: 'Arraste o arquivo (.docx, .odt, .rtf, .md, .html, .epub, .txt…) para a folha ou toque em “Escolher arquivo”.' },
      { title: 'Converta', text: 'Toque em “Converter para PDF”. O documento é montado página por página no seu aparelho.' },
      { title: 'Baixe o PDF', text: 'O download começa sozinho. Se precisar, baixe de novo pelo botão que aparece no fim.' },
    ],
    notes: [
      'Arquivos .doc (Word 97–2003) não são suportados. Abra no Word ou no LibreOffice e use “Salvar como” .docx.',
      'No PDF padrão, cada página vira uma imagem em alta resolução. Para ter texto selecionável, use “Imprimir como PDF” depois da conversão.',
      'Se o documento usa uma fonte que não está instalada no seu aparelho, o navegador usa uma fonte parecida.',
      'Modelos e arquivos com macros do Word (.dotx, .docm, .dotm) também são aceitos; as macros não são executadas.',
      'Arquivos de texto, registros (.log), legendas (.srt) e código-fonte (.json, .xml, .py, .js, .sql e outros) viram PDF com texto selecionável; código usa fonte de largura fixa.',
      'Páginas HTML salvas do navegador são convertidas sem executar scripts. Imagens que estavam em outros arquivos ou na internet podem não aparecer.',
      'E-books EPUB com proteção contra cópia (DRM) não podem ser convertidos.',
    ],
    faqs: [
      {
        q: 'Posso converter arquivos .doc antigos?',
        a: 'Não. O formato .doc é binário e não pode ser lido com segurança no navegador. Abra o arquivo no Word, Google Docs ou LibreOffice, salve como .docx e converta aqui.',
      },
      {
        q: 'Quais tipos de documento posso converter?',
        a: 'Word (.docx, .docm, .dotx, .dotm), LibreOffice e Google Docs exportado como .odt, RTF (WordPad), Markdown (.md), páginas HTML, e-books EPUB, arquivos .txt e arquivos de código ou configuração, como .json, .xml, .yaml e .sql.',
      },
      {
        q: 'O texto do PDF fica pesquisável?',
        a: 'No download padrão, as páginas são salvas como imagens de alta resolução, o que preserva a aparência do documento. Se precisar copiar ou pesquisar o texto, use “Imprimir como PDF” e escolha “Salvar como PDF” na janela de impressão. Arquivos de texto e código sempre geram texto selecionável.',
      },
      {
        q: 'A formatação é mantida?',
        a: 'Fontes, cores, tabelas, imagens, cabeçalhos, rodapés e quebras de página do .docx são reproduzidos. Recursos avançados, como caixas de texto flutuantes e gráficos, podem aparecer diferentes do Word.',
      },
      {
        q: 'Meu documento é enviado para algum servidor?',
        a: 'Não. O arquivo é lido e convertido pelo próprio navegador. Nada é enviado para o ConverterPDF BR nem para terceiros.',
      },
    ],
  },
  {
    id: 'excel',
    path: '/conversores/excel-para-pdf',
    name: 'Excel para PDF',
    navLabel: 'Excel',
    family: 'sheet',
    formats: SHEET_FORMATS,
    multiple: false,
    headline: 'Converter Excel para PDF',
    lead: 'Transforme planilhas Excel, LibreOffice, Numbers e CSV em PDF com tabelas legíveis, cores de preenchimento e células mescladas. Você escolhe quais abas entram no arquivo.',
    summary: 'Planilhas .xlsx, .xls, .ods, .numbers e .csv, com escolha de abas.',
    metaTitle: 'Converter Excel para PDF grátis e sem cadastro',
    metaDescription:
      'Converta planilhas Excel (.xlsx, .xls, .xlsm, .xlsb), LibreOffice (.ods), Numbers e CSV para PDF online e de graça. Escolha as abas, a orientação e ajuste à largura da página. Sem upload.',
    steps: [
      { title: 'Escolha a planilha', text: 'Arraste o arquivo .xlsx, .xls, .ods, .numbers ou .csv para a folha ou toque em “Escolher arquivo”.' },
      { title: 'Ajuste as opções', text: 'Marque as abas que quer converter, a orientação da página e se a tabela deve caber na largura da folha.' },
      { title: 'Baixe o PDF', text: 'Toque em “Converter para PDF”. O arquivo é gerado no seu aparelho e baixado em seguida.' },
    ],
    notes: [
      'O texto do PDF é selecionável e pesquisável.',
      'Cores de preenchimento, células mescladas, larguras de coluna e linhas e colunas ocultas são respeitadas. Cor e estilo da fonte não são lidos do arquivo.',
      'Gráficos, imagens e comentários da planilha não entram no PDF.',
      'Também são aceitos: planilhas com macros (.xlsm), binárias (.xlsb), modelos (.xltx, .xltm), .fods, .tsv e tabelas .dbf. As macros não são executadas.',
    ],
    faqs: [
      {
        q: 'Planilhas com várias abas são convertidas?',
        a: 'Sim. Todas as abas com conteúdo aparecem marcadas; desmarque as que não quiser. Cada aba começa em uma página nova.',
      },
      {
        q: 'E se a planilha tiver muitas colunas?',
        a: 'Com “Ajustar à largura da página” ligado, a tabela é reduzida para caber na folha. Desligado, as colunas que sobrarem continuam nas páginas seguintes.',
      },
      {
        q: 'Os números ficam no formato brasileiro?',
        a: 'Sim. Por padrão, valores como 1234.5 aparecem como 1.234,50, seguindo o formato definido na célula. Você pode desligar essa opção.',
      },
      {
        q: 'Arquivos CSV com ponto e vírgula funcionam?',
        a: 'Sim. O separador (vírgula, ponto e vírgula ou tabulação) é detectado automaticamente, e acentos em UTF-8 ou no padrão antigo do Windows são lidos corretamente.',
      },
    ],
  },
  {
    id: 'powerpoint',
    path: '/conversores/powerpoint-para-pdf',
    name: 'PowerPoint para PDF',
    navLabel: 'PowerPoint',
    family: 'slides',
    formats: SLIDE_FORMATS,
    multiple: false,
    headline: 'Converter PowerPoint para PDF',
    lead: 'Transforme apresentações .pptx e .ppsx em PDF, um slide por página, com textos, imagens, formas, tabelas e fundos do tema. A conversão acontece no seu navegador.',
    summary: 'Apresentações .pptx e .ppsx, um slide por página.',
    metaTitle: 'Converter PowerPoint para PDF grátis e sem cadastro',
    metaDescription:
      'Converta apresentações PowerPoint (.pptx, .ppsx) para PDF online, de graça e sem cadastro. Cada slide vira uma página. O arquivo é processado no seu navegador, sem upload.',
    steps: [
      { title: 'Escolha a apresentação', text: 'Arraste o arquivo .pptx ou .ppsx para a folha ou toque em “Escolher arquivo”.' },
      { title: 'Converta', text: 'Toque em “Converter para PDF”. Cada slide é montado no seu aparelho, no tamanho original da apresentação.' },
      { title: 'Baixe o PDF', text: 'O download começa sozinho. Se precisar, baixe de novo pelo botão que aparece no fim.' },
    ],
    notes: [
      'Arquivos .ppt (PowerPoint 97–2003) não são suportados. Abra no PowerPoint ou no LibreOffice e use “Salvar como” .pptx.',
      'Slides ocultos não entram no PDF. Anotações do apresentador, animações e transições também não.',
      'Gráficos, SmartArt e imagens nos formatos EMF/WMF podem não aparecer. Se for importante, exporte o PDF pelo próprio PowerPoint.',
      'Modelos (.potx) e apresentações com macros (.pptm, .ppsm) também são aceitos; as macros não são executadas.',
    ],
    faqs: [
      {
        q: 'Cada slide vira uma página?',
        a: 'Sim. O PDF tem uma página por slide visível, com o mesmo formato da apresentação (16:9, 4:3 ou personalizado).',
      },
      {
        q: 'A aparência fica igual à do PowerPoint?',
        a: 'Textos, cores, imagens, formas simples, tabelas e fundos do tema são reproduzidos. Recursos avançados, como gráficos, SmartArt, efeitos 3D e sombras, podem ficar diferentes ou não aparecer.',
      },
      {
        q: 'Posso converter apresentações do Google Slides ou do Keynote?',
        a: 'Sim, desde que você baixe a apresentação como PowerPoint (.pptx) antes. No Google Slides, use Arquivo > Fazer download > Microsoft PowerPoint.',
      },
      {
        q: 'Minha apresentação é enviada para algum servidor?',
        a: 'Não. O arquivo é lido e convertido pelo próprio navegador. Nada sai do seu aparelho.',
      },
    ],
  },
  {
    id: 'imagem',
    path: '/conversores/jpg-para-pdf',
    name: 'Imagem para PDF',
    navLabel: 'Imagens',
    family: 'image',
    formats: IMAGE_FORMATS,
    multiple: true,
    headline: 'Converter JPG, PNG e outras imagens para PDF',
    lead: 'Junte fotos e imagens JPG, PNG, WebP, HEIC (iPhone), GIF, TIFF, SVG e outras em um único PDF, na ordem que você escolher. Fotos tiradas com o celular ficam na posição certa.',
    summary: 'Uma ou várias fotos JPG, PNG, HEIC, TIFF e outras em um único PDF.',
    metaTitle: 'Converter JPG para PDF grátis: junte várias imagens em um PDF',
    metaDescription:
      'Converta imagens JPG, PNG, WebP, HEIC, GIF, TIFF, SVG e BMP para PDF online e de graça. Junte várias fotos em um único arquivo, escolha a ordem, o tamanho da página e as margens. Sem upload.',
    steps: [
      { title: 'Escolha as imagens', text: 'Arraste uma ou várias imagens para a folha ou toque em “Escolher imagens”. Dá para adicionar mais depois.' },
      { title: 'Organize', text: 'Mude a ordem com as setas, remova o que não quiser e escolha o tamanho da página e as margens.' },
      { title: 'Baixe o PDF', text: 'Toque em “Converter para PDF”. Cada imagem vira uma página, e o arquivo é baixado em seguida.' },
    ],
    notes: [
      'Imagens JPG e PNG entram no PDF sem recompressão, com a qualidade original.',
      'Fotos de celular com a rotação salva nos metadados (EXIF) são endireitadas automaticamente.',
      'Arquivos TIFF com várias páginas (comuns em digitalizações e fax) viram uma página do PDF para cada página da imagem.',
      'Fotos HEIC/HEIF do iPhone são convertidas no próprio aparelho; em celulares mais simples, isso pode levar alguns segundos por foto.',
      'Também são aceitos .jpeg, .jfif, .tif, .heif e ícones .ico. Em GIFs animados, só o primeiro quadro entra no PDF.',
      `Até ${MAX_IMAGES} imagens por PDF.`,
    ],
    faqs: [
      {
        q: 'Posso juntar várias imagens em um único PDF?',
        a: `Sim. Selecione até ${MAX_IMAGES} imagens de uma vez ou adicione aos poucos. Cada imagem ocupa uma página, na ordem da lista.`,
      },
      {
        q: 'A qualidade da imagem diminui?',
        a: 'Não. Arquivos JPG e PNG são colocados no PDF como estão. Os outros formatos e as fotos que precisam ser endireitadas são regravados em alta qualidade, e imagens SVG são desenhadas em alta resolução.',
      },
      {
        q: 'Posso converter fotos HEIC do iPhone?',
        a: 'Sim. Fotos .heic e .heif são lidas e convertidas no seu aparelho, sem precisar mudar a configuração da câmera nem usar outro aplicativo.',
      },
      {
        q: 'Qual tamanho de página devo usar?',
        a: 'A4 é o padrão para documentos no Brasil. “Tamanho da imagem” cria cada página com as proporções exatas da foto, sem bordas.',
      },
      {
        q: 'Minhas fotos são enviadas para algum servidor?',
        a: 'Não. As imagens são lidas e convertidas pelo navegador e não saem do seu aparelho.',
      },
    ],
  },
  {
    id: 'editar',
    path: '/conversores/editar-pdf',
    name: 'Editar PDF',
    navLabel: 'Editar PDF',
    family: 'pdf',
    formats: [pdf('pdf')],
    multiple: false,
    headline: 'Editar PDF online',
    lead: 'Escreva, assine, desenhe, destaque e tape trechos de um PDF. Também dá para girar e excluir páginas. Tudo acontece no seu navegador, sem enviar o arquivo.',
    summary: 'Texto, assinatura, desenhos, destaques e páginas giradas ou excluídas.',
    metaTitle: 'Editar PDF grátis: escreva, assine e destaque no PDF',
    metaDescription:
      'Edite PDF online, de graça e sem cadastro: adicione texto, assinatura e imagens, desenhe, destaque, tape trechos e gire ou exclua páginas. O arquivo não sai do seu aparelho.',
    steps: [
      { title: 'Escolha o PDF', text: 'Arraste o arquivo para a folha ou toque em “Escolher PDF”. As páginas aparecem logo abaixo das ferramentas.' },
      { title: 'Edite', text: 'Escolha uma ferramenta (Texto, Desenhar, Retângulo, Tapar, Destacar ou Imagem) e toque na página. Use “Selecionar” para mover e redimensionar.' },
      { title: 'Salve', text: 'Toque em “Salvar PDF editado”. O arquivo é gerado no seu aparelho e baixado em seguida.' },
    ],
    notes: [
      'As edições são desenhadas por cima da página. O conteúdo original continua no arquivo, com texto selecionável e a qualidade de antes.',
      'Para trocar um trecho de texto, use “Tapar” sobre ele e escreva o novo texto por cima com a ferramenta “Texto”.',
      'Ao mover um item, linhas de referência aparecem quando ele se alinha ao centro ou às bordas da página ou a outro item, e ele se encaixa sozinho. Segure Alt para mover livremente, ou use as setas do teclado para ajustes finos.',
      'Use o botão de tela cheia para editar com mais espaço, principalmente no celular.',
      'O texto adicionado usa a fonte Helvetica. Letras fora do alfabeto latino (como chinês ou árabe) não são suportadas.',
      'PDFs protegidos por senha ou com restrição de edição não podem ser editados.',
    ],
    faqs: [
      {
        q: 'Dá para alterar o texto que já está no PDF?',
        a: 'Não diretamente. Use a ferramenta “Tapar” para cobrir o trecho com um retângulo branco e escreva o texto novo por cima com “Texto”. No arquivo salvo, o trecho tapado fica escondido.',
      },
      {
        q: 'Como assino um PDF?',
        a: 'Use “Desenhar” para assinar com o dedo ou o mouse, ou “Imagem” para colocar uma foto da sua assinatura (PNG com fundo transparente fica melhor). Depois, arraste e redimensione com “Selecionar”.',
      },
      {
        q: 'Como alinho ou centralizo um texto?',
        a: 'Ao arrastar um item, linhas rosa aparecem quando ele fica alinhado à borda ou ao centro de outro item ou ao centro da página, e ele se encaixa nessa posição. Com um item selecionado, os botões de centralizar o colocam no meio da página, na horizontal ou na vertical.',
      },
      {
        q: 'O tapado esconde o texto de verdade?',
        a: 'Ele cobre o trecho visualmente, mas o texto original continua no arquivo e pode ser copiado. Para dados sigilosos, use um programa de tarjamento (redação) que remova o conteúdo.',
      },
      {
        q: 'Meu PDF é enviado para algum servidor?',
        a: 'Não. O PDF é aberto, editado e salvo pelo próprio navegador. Nada sai do seu aparelho.',
      },
    ],
  },
  {
    id: 'juntar',
    path: '/conversores/juntar-pdf',
    name: 'Juntar PDF',
    navLabel: 'Juntar PDF',
    family: 'pdf',
    formats: [pdf('pdf'), ...DOC_FORMATS, ...SHEET_FORMATS, ...SLIDE_FORMATS, ...IMAGE_FORMATS],
    multiple: true,
    headline: 'Juntar PDF e outros arquivos em um só PDF',
    lead: 'Combine vários PDFs em um único arquivo, na ordem que você escolher. Dá para misturar documentos Word, planilhas, apresentações e fotos: eles são convertidos e entram no mesmo PDF.',
    summary: 'Vários PDFs, documentos, planilhas, slides e imagens em um único PDF.',
    metaTitle: 'Juntar PDF grátis: combine vários arquivos em um único PDF',
    metaDescription:
      'Junte vários PDFs em um só arquivo online, de graça e sem cadastro. Misture também Word, Excel, PowerPoint e imagens, escolha a ordem e baixe um único PDF. Sem upload.',
    steps: [
      { title: 'Escolha os arquivos', text: 'Arraste PDFs, documentos, planilhas, apresentações ou imagens para a folha ou toque em “Escolher arquivos”. Dá para adicionar mais depois.' },
      { title: 'Organize', text: 'Coloque os arquivos na ordem certa com as setas e remova o que não quiser.' },
      { title: 'Baixe o PDF', text: 'Toque no botão “Juntar”. As páginas de todos os arquivos são combinadas e o PDF é baixado em seguida.' },
    ],
    notes: [
      'As páginas dos PDFs são copiadas como estão: o texto continua selecionável e as imagens mantêm a qualidade original. Marcadores (sumário lateral) e campos de formulário não são mantidos.',
      'Documentos, planilhas, apresentações e imagens são convertidos com as opções padrão (A4, todas as abas visíveis da planilha). Para ajustar, converta antes no conversor específico e junte o PDF aqui.',
      `Até ${MAX_MERGE_FILES} arquivos por vez. PDFs protegidos (por senha ou com restrição de edição) não podem ser juntados.`,
    ],
    faqs: [
      {
        q: 'Como juntar vários PDFs em um só?',
        a: 'Selecione os arquivos, coloque na ordem desejada com as setas e toque no botão “Juntar”. O arquivo combinado é baixado em seguida.',
      },
      {
        q: 'Posso juntar PDF com Word, Excel e fotos?',
        a: 'Sim. Documentos (Word, ODT, RTF, Markdown, HTML, EPUB, texto), planilhas (Excel, ODS, Numbers, CSV), apresentações PowerPoint e imagens (JPG, PNG, HEIC, TIFF e outras) são convertidos para PDF e entram na posição em que estão na lista.',
      },
      {
        q: 'A qualidade dos PDFs diminui?',
        a: 'Não. As páginas são copiadas sem recompressão, então o texto continua selecionável e as imagens mantêm a resolução original.',
      },
      {
        q: 'Meus arquivos são enviados para algum servidor?',
        a: 'Não. Tudo é lido, convertido e combinado pelo seu navegador. Os arquivos não saem do seu aparelho.',
      },
    ],
  },
];

const PRIVACY_FAQ = {
  q: 'Meu PDF é enviado para algum servidor?',
  a: 'Não. O PDF é aberto e convertido pelo próprio navegador. Nada sai do seu aparelho.',
};
const SCANNED_NOTE =
  'PDFs digitalizados (fotos ou scans de papel) não têm texto selecionável. Este site não faz reconhecimento de texto (OCR).';
const PASSWORD_NOTE = 'PDFs protegidos por senha não podem ser convertidos. Remova a senha e tente de novo.';

const fromPdf = (
  tool: Omit<Tool, 'family' | 'formats' | 'multiple' | 'nav'> & { output: FileFormat; nav?: boolean },
): Tool => ({ family: 'pdf', formats: [pdf('pdf')], multiple: false, nav: false, ...tool });

const PDF_EXPORT_TOOLS: Tool[] = [
  fromPdf({
    id: 'pdf-word',
    path: '/conversores/pdf-para-word',
    name: 'PDF para Word',
    navLabel: 'Converter PDF',
    nav: true,
    output: doc('docx'),
    headline: 'Converter PDF para Word',
    lead: 'Transforme um PDF em documento Word (.docx) editável: o texto vira parágrafos com as fontes, tamanhos, negrito e itálico do original, e as imagens são mantidas. Tudo no seu navegador.',
    summary: 'PDF em documento .docx editável, com texto e imagens.',
    metaTitle: 'Converter PDF para Word grátis: PDF em DOCX editável',
    metaDescription:
      'Converta PDF para Word (.docx) online, de graça e sem cadastro. O texto fica editável, com fontes e imagens do original. O arquivo é convertido no seu navegador, sem upload.',
    steps: [
      { title: 'Escolha o PDF', text: 'Arraste o arquivo para a folha ou toque em “Escolher PDF”.' },
      { title: 'Escolha o modo', text: '“Texto editável” para alterar o conteúdo no Word; “Igual ao original” para manter a aparência exata, com as páginas como imagens.' },
      { title: 'Baixe o .docx', text: 'Toque em “Converter para Word”. O documento é gerado no seu aparelho e baixado em seguida.' },
    ],
    notes: [
      'No modo “Texto editável”, o texto é reorganizado em parágrafos. Tabelas viram texto separado por tabulações, e gráficos e desenhos feitos com linhas e formas não são copiados.',
      'Fontes que não estão instaladas no computador em que o Word abrir o arquivo são trocadas por outras parecidas, o que pode mudar onde as linhas quebram.',
      'Páginas sem texto selecionável (digitalizadas) entram no Word como imagens.',
      PASSWORD_NOTE,
    ],
    faqs: [
      {
        q: 'O texto fica editável no Word?',
        a: 'Sim, no modo “Texto editável”. O texto é lido do PDF e montado em parágrafos, com fonte, tamanho, negrito, itálico e alinhamento. Se precisar só da aparência, escolha “Igual ao original”.',
      },
      {
        q: 'Funciona com PDF digitalizado?',
        a: 'Um PDF digitalizado é uma foto das páginas, sem texto. Ele é convertido, mas cada página entra no Word como imagem. Para editar o texto seria preciso reconhecimento de caracteres (OCR), que este site não faz.',
      },
      {
        q: 'A formatação fica igual à do PDF?',
        a: 'Fica parecida. O PDF guarda a posição de cada pedaço de texto, não os parágrafos e tabelas do documento original, então o conversor reconstrói essa estrutura. Documentos simples, como contratos e cartas, ficam muito próximos; layouts em colunas e tabelas complexas podem precisar de ajustes.',
      },
      PRIVACY_FAQ,
    ],
  }),
  fromPdf({
    id: 'pdf-excel',
    path: '/conversores/pdf-para-excel',
    name: 'PDF para Excel',
    navLabel: 'PDF para Excel',
    output: sheet('xlsx'),
    headline: 'Converter PDF para Excel',
    lead: 'Extraia tabelas de um PDF para uma planilha Excel (.xlsx): o texto é organizado em linhas e colunas, e valores, moedas, porcentagens e datas viram números de verdade.',
    summary: 'Tabelas do PDF em planilha .xlsx, com números prontos para calcular.',
    metaTitle: 'Converter PDF para Excel grátis: extraia tabelas para XLSX',
    metaDescription:
      'Converta PDF para Excel (.xlsx) online e de graça. As tabelas viram linhas e colunas, e valores em reais, porcentagens e datas viram números. Sem cadastro e sem upload.',
    steps: [
      { title: 'Escolha o PDF', text: 'Arraste o arquivo para a folha ou toque em “Escolher PDF”.' },
      { title: 'Escolha as abas', text: 'Junte todas as páginas em uma aba (bom para extratos e relatórios longos) ou crie uma aba por página.' },
      { title: 'Baixe o .xlsx', text: 'Toque em “Converter para Excel”. A planilha é gerada no seu aparelho e baixada em seguida.' },
    ],
    notes: [
      'As colunas são descobertas pela posição do texto na página. Funciona melhor com tabelas bem alinhadas, como extratos, faturas e relatórios.',
      'Valores como 1.234,56, R$ 99,90, 15% e 31/12/2026 viram números, moedas, porcentagens e datas. Códigos com zero à esquerda (CEP, matrícula) continuam como texto.',
      'Em “Tudo em uma aba”, um cabeçalho repetido no topo de cada página aparece só uma vez.',
      SCANNED_NOTE,
      PASSWORD_NOTE,
    ],
    faqs: [
      {
        q: 'Como converter um extrato bancário em PDF para Excel?',
        a: 'Escolha o PDF do extrato, deixe “Tudo em uma aba” marcado e converta. Cada lançamento vira uma linha, com data, descrição e valor em colunas separadas, e os valores já podem ser somados.',
      },
      {
        q: 'As fórmulas e a formatação da planilha original voltam?',
        a: 'Não. O PDF guarda só o texto que aparece na página, não as fórmulas, cores ou bordas. Os valores são recuperados, e números em formato brasileiro viram números de verdade.',
      },
      {
        q: 'Por que algumas colunas ficaram juntas ou separadas?',
        a: 'As colunas são deduzidas pela posição do texto. Quando duas colunas ficam muito próximas, ou o texto de uma célula é longo, o resultado pode precisar de um ajuste manual no Excel.',
      },
      PRIVACY_FAQ,
    ],
  }),
  fromPdf({
    id: 'pdf-powerpoint',
    path: '/conversores/pdf-para-powerpoint',
    name: 'PDF para PowerPoint',
    navLabel: 'PDF para PowerPoint',
    output: slides('pptx'),
    headline: 'Converter PDF para PowerPoint',
    lead: 'Transforme cada página de um PDF em um slide do PowerPoint (.pptx), no tamanho original, pronto para apresentar ou para usar como base de uma apresentação nova.',
    summary: 'Cada página do PDF vira um slide .pptx.',
    metaTitle: 'Converter PDF para PowerPoint grátis: PDF em PPTX',
    metaDescription:
      'Converta PDF para PowerPoint (.pptx) online, de graça e sem cadastro. Cada página vira um slide no tamanho original. O arquivo é convertido no seu navegador, sem upload.',
    steps: [
      { title: 'Escolha o PDF', text: 'Arraste o arquivo para a folha ou toque em “Escolher PDF”.' },
      { title: 'Converta', text: 'Toque em “Converter para PowerPoint”. Cada página é desenhada em alta resolução e colocada em um slide.' },
      { title: 'Baixe o .pptx', text: 'A apresentação é gerada no seu aparelho e baixada em seguida.' },
    ],
    notes: [
      'Cada slide tem a página inteira como imagem: a aparência fica idêntica, mas o texto não é editável. Para editar o conteúdo, use o PDF para Word.',
      'O tamanho dos slides segue a primeira página. Páginas de outro tamanho ficam centralizadas.',
      'Abre no PowerPoint, Google Slides, Keynote e LibreOffice Impress.',
      PASSWORD_NOTE,
    ],
    faqs: [
      {
        q: 'Dá para editar o texto dos slides?',
        a: 'Não. Cada página entra como imagem, o que mantém a aparência exata do PDF. Você pode escrever por cima, adicionar slides e animações normalmente.',
      },
      {
        q: 'Funciona com apresentações exportadas como PDF?',
        a: 'Sim. É o caso mais comum: slides salvos em PDF voltam a ser uma apresentação, com um slide por página e no mesmo formato (16:9 ou 4:3).',
      },
      PRIVACY_FAQ,
    ],
  }),
  fromPdf({
    id: 'pdf-jpg',
    path: '/conversores/pdf-para-jpg',
    name: 'PDF para JPG',
    navLabel: 'PDF para JPG',
    output: image('jpg'),
    headline: 'Converter PDF para JPG ou PNG',
    lead: 'Transforme cada página de um PDF em uma imagem JPG ou PNG, na resolução que você escolher. Com várias páginas, as imagens vêm juntas em um arquivo .zip.',
    summary: 'Cada página do PDF em uma imagem JPG ou PNG.',
    metaTitle: 'Converter PDF para JPG grátis: páginas em imagem',
    metaDescription:
      'Converta PDF para JPG ou PNG online, de graça e sem cadastro. Cada página vira uma imagem em alta resolução, até 300 dpi. O arquivo é convertido no seu navegador, sem upload.',
    steps: [
      { title: 'Escolha o PDF', text: 'Arraste o arquivo para a folha ou toque em “Escolher PDF”.' },
      { title: 'Ajuste a imagem', text: 'Escolha JPG (arquivos menores, bom para fotos) ou PNG (sem perda, bom para texto) e a resolução.' },
      { title: 'Baixe as imagens', text: 'Uma página baixa como imagem; várias páginas vêm em um arquivo .zip, uma imagem por página.' },
    ],
    notes: [
      '150 dpi é bom para ver na tela e enviar por mensagem; 300 dpi é ideal para imprimir.',
      'Em PNG, áreas sem fundo no PDF ficam transparentes; em JPG, ficam brancas.',
      'Páginas muito grandes têm a resolução reduzida para caber na memória do aparelho.',
      PASSWORD_NOTE,
    ],
    faqs: [
      {
        q: 'Como converter só uma página do PDF em imagem?',
        a: 'Converta o PDF e abra o .zip: cada página vem em um arquivo separado, numerado. Se o PDF tem uma página só, a imagem é baixada direto, sem .zip.',
      },
      {
        q: 'JPG ou PNG?',
        a: 'JPG gera arquivos menores e é o mais aceito por sites e aplicativos. PNG não perde qualidade e deixa texto e linhas mais nítidos, mas os arquivos são maiores.',
      },
      {
        q: 'Como abrir o arquivo .zip no celular?',
        a: 'No Android, abra pelo aplicativo Arquivos (Files) e toque em “Extrair”. No iPhone, toque no .zip no app Arquivos e ele é descompactado na mesma pasta.',
      },
      PRIVACY_FAQ,
    ],
  }),
  fromPdf({
    id: 'pdf-texto',
    path: '/conversores/pdf-para-texto',
    name: 'PDF para Texto',
    navLabel: 'PDF para Texto',
    output: doc('txt'),
    headline: 'Converter PDF para texto (TXT)',
    lead: 'Extraia todo o texto de um PDF para um arquivo .txt simples, organizado em parágrafos, para copiar, pesquisar ou colar em outro programa.',
    summary: 'O texto do PDF em um arquivo .txt organizado em parágrafos.',
    metaTitle: 'Converter PDF para TXT grátis: extraia o texto do PDF',
    metaDescription:
      'Extraia o texto de um PDF para .txt online, de graça e sem cadastro. Os parágrafos são reconstruídos e as palavras quebradas com hífen no fim da linha são juntadas. Sem upload.',
    steps: [
      { title: 'Escolha o PDF', text: 'Arraste o arquivo para a folha ou toque em “Escolher PDF”.' },
      { title: 'Converta', text: 'Toque em “Converter para texto”. O texto de cada página é lido e organizado em parágrafos.' },
      { title: 'Baixe o .txt', text: 'O arquivo é gerado no seu aparelho e baixado em seguida. Abre em qualquer editor de texto.' },
    ],
    notes: [
      'As linhas de cada parágrafo são juntadas, e palavras divididas com hífen no fim da linha voltam a ficar inteiras. Colunas de tabelas são separadas por tabulação.',
      'O arquivo usa UTF-8, então acentos e símbolos aparecem corretamente.',
      SCANNED_NOTE,
      PASSWORD_NOTE,
    ],
    faqs: [
      {
        q: 'Por que o arquivo saiu vazio ou com pouco texto?',
        a: 'O PDF provavelmente é uma digitalização: as páginas são fotos e não têm texto. Para isso seria preciso reconhecimento de caracteres (OCR), que este site não faz.',
      },
      {
        q: 'A ordem do texto fica certa em PDFs com duas colunas?',
        a: 'O texto é lido de cima para baixo. Em páginas com duas colunas lado a lado, as linhas das duas colunas podem aparecer intercaladas.',
      },
      PRIVACY_FAQ,
    ],
  }),
];

TOOLS.push(...PDF_EXPORT_TOOLS);

export const HOME_FAQS = [
  {
    q: 'O ConverterPDF BR é gratuito?',
    a: 'Sim. Todas as ferramentas são gratuitas, sem cadastro e sem limite de uso. O site é mantido por anúncios.',
  },
  {
    q: 'Meus arquivos são enviados para a internet?',
    a: 'Não. A conversão é feita pelo seu navegador, no seu aparelho. Os arquivos não são enviados para o nosso servidor nem para serviços de terceiros.',
  },
  {
    q: 'Quais formatos posso converter?',
    a: 'Para PDF: documentos (Word, ODT, RTF, Markdown, HTML, EPUB, texto e código), planilhas (Excel, ODS, Numbers, CSV), apresentações PowerPoint (.pptx, .ppsx) e imagens (JPG, PNG, WebP, HEIC, GIF, TIFF, SVG, BMP, AVIF). Do PDF: Word (.docx), Excel (.xlsx), PowerPoint (.pptx), JPG ou PNG e texto (.txt). Também dá para juntar vários PDFs, e misturar esses formatos, em um único arquivo, e editar PDFs.',
  },
  {
    q: 'Funciona no celular?',
    a: 'Sim. O site funciona nos navegadores atuais de Android, iPhone, tablets e computadores. Arquivos muito grandes podem demorar mais em aparelhos com pouca memória.',
  },
];

export function getTool(id: ToolId): Tool {
  const tool = TOOLS.find((t) => t.id === id);
  if (!tool) throw new Error(`Ferramenta desconhecida: ${id}`);
  return tool;
}

export function acceptAttr(formats: FileFormat[]): string {
  return formats.map((f) => `.${f.ext}`).join(',');
}

export function matchesFormats(fileName: string, formats: FileFormat[]): boolean {
  const ext = extensionOf(fileName);
  return formats.some((f) => f.ext === ext);
}

/** The tool that opens a file: converters to PDF first, so a PDF opens the editor. */
export function toolForFile(fileName: string): Tool | undefined {
  return TOOLS.find((t) => !t.output && matchesFormats(fileName, t.formats));
}

/** Tools that turn a PDF into another format. */
export const PDF_EXPORTS: Tool[] = TOOLS.filter((t) => t.output);

/** The formats shown as badges and in lists (no variants such as .jpeg or code files). */
export function shownFormats(formats: FileFormat[]): FileFormat[] {
  return formats.filter((f) => f.listed !== false);
}

/** Every format, once each. */
export const ACCEPTED_FORMATS: FileFormat[] = TOOLS.flatMap((t) => t.formats).filter(
  (f, i, all) => all.findIndex((g) => g.ext === f.ext) === i,
);

/** Every listed format, for display. */
export const ALL_FORMATS: FileFormat[] = shownFormats(ACCEPTED_FORMATS);
