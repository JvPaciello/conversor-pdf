# ConverterPDF BR

[converterpdfbr.com.br](https://www.converterpdfbr.com.br/) converte Word, Excel e imagens para PDF de graça, sem cadastro e **sem enviar arquivos para nenhum servidor**: toda a conversão roda no navegador.

## Conversores

| Rota | Aceita | Como funciona |
| --- | --- | --- |
| `/conversores/word-para-pdf` | `.docx`/`.docm`/`.dotx`/`.dotm`, `.odt`, `.rtf`, `.md`, `.html`, `.epub`, `.txt` e arquivos de código | O Word é montado com `docx-preview` num iframe isolado, respeitando as quebras de página salvas pelo Word. ODT, RTF, Markdown (`marked`), HTML (sem scripts) e EPUB (capítulos em A5) são lidos para HTML e montados no mesmo tipo de iframe (com `sandbox`). Cada página é capturada com `html2canvas-pro`, sem cortar linhas ao meio, e também dá para imprimir como PDF com texto selecionável. Texto e código (`.json`, `.xml`, `.py`…) viram PDF com texto real (UTF-8 ou Windows-1252); código em fonte de largura fixa. |
| `/conversores/excel-para-pdf` | `.xlsx`, `.xls`, `.ods`, `.numbers`, `.csv`, `.xlsm`, `.xlsb`, `.xltx`, `.xltm`, `.fods`, `.tsv`, `.dbf` | Lido com SheetJS e desenhado com `jspdf-autotable`: texto selecionável, uma aba por página, cores de preenchimento, células mescladas, colunas e linhas ocultas, números no formato brasileiro. |
| `/conversores/powerpoint-para-pdf` | `.pptx`, `.ppsx`, `.potx`, `.pptm`, `.ppsm` | Os slides são lidos com `jszip` (posições, textos, cores do tema, imagens, formas, tabelas e fundos, herdando do layout e do mestre) e montados como páginas de tamanho fixo, uma por slide. |
| `/conversores/jpg-para-pdf` | `.jpg`, `.png`, `.webp`, `.heic`/`.heif`, `.gif`, `.tiff`, `.svg`, `.bmp`, `.avif`, `.ico`, `.jfif` | JPG e PNG entram no PDF sem recompressão. Fotos com rotação EXIF são endireitadas. TIFF com várias páginas (`utif`) vira várias páginas; HEIC é decodificado com `heic2any` quando o navegador não abre sozinho; SVG é desenhado em alta resolução. Permite reordenar as imagens e escolher tamanho de página, orientação e margem. |
| `/conversores/editar-pdf` | `.pdf` | As páginas são desenhadas com `pdf.js`. Dá para escrever, desenhar/assinar, fazer retângulos, tapar e destacar trechos, inserir imagens, girar e excluir páginas. As edições são gravadas por cima das páginas originais com `pdf-lib`. |
| `/conversores/juntar-pdf` | `.pdf` e todos os formatos acima | Junta vários arquivos em um único PDF, na ordem escolhida. As páginas dos PDFs são copiadas com `pdf-lib`, sem recompressão; os outros formatos são convertidos com as opções padrão antes de entrar. |
| `/conversores/pdf-para-word` | `.pdf` → `.docx` | O texto é lido com `pdf.js` (posição, tamanho, fonte, negrito e itálico) e remontado em linhas, parágrafos e tabelas com paradas de tabulação (`pdf-layout`); as imagens são recortadas de uma renderização da página. Modo “Igual ao original” coloca cada página como imagem. Páginas sem texto (digitalizadas) entram como imagem. O `.docx` é escrito à mão com `jszip` (`office-writer`). |
| `/conversores/pdf-para-excel` | `.pdf` → `.xlsx` | Colunas descobertas pela cobertura do texto no eixo x; números, moedas (R$), porcentagens e datas no formato brasileiro viram valores. Uma aba para tudo (sem cabeçalho repetido) ou uma por página. |
| `/conversores/pdf-para-powerpoint` | `.pdf` → `.pptx` | Cada página renderizada vira um slide (imagem), no tamanho da primeira página. |
| `/conversores/pdf-para-jpg` | `.pdf` → `.jpg`/`.png` | Cada página em imagem a 72, 150 ou 300 dpi; várias páginas vêm num `.zip`. |
| `/conversores/pdf-para-texto` | `.pdf` → `.txt` | Texto em parágrafos (hifenização desfeita, colunas de tabela separadas por tabulação), UTF-8. |

A página inicial tem um conversor universal que identifica o tipo de arquivo e abre o conversor certo. Um PDF sozinho abre o Editar PDF; vários PDFs, arquivos de tipos diferentes ou vários documentos vão para o Juntar PDF.

## Stack

- [Next.js 16](https://nextjs.org/) (App Router, páginas estáticas) e React 19, em TypeScript
- Tailwind CSS v4 com tokens em CSS e tema claro/escuro pelo `prefers-color-scheme`
- `jspdf`, `jspdf-autotable`, `pdf-lib`, `pdfjs-dist`, `docx-preview`, `html2canvas-pro`, `jszip`, `marked`, `utif`, `heic2any` e SheetJS (`xlsx`, via CDN oficial), todos carregados sob demanda
- Jest + Testing Library

## Desenvolvimento

```bash
npm install
npm run dev        # http://localhost:3000
npm test           # testes
npm run lint       # ESLint
npm run typecheck  # TypeScript
npm run build      # build de produção
```

## Estrutura

```
src/
  app/                 rotas, metadados, sitemap, robots e imagens de Open Graph
  components/          layout e componentes de página
    converter/         interface dos conversores (área de arquivos, opções, resultado)
  lib/
    tools.ts           cadastro dos conversores e textos de cada página
    pdf/               geração de PDF (sem React); testada em Node
```

## Deploy

Hospedado na Vercel, sem variáveis de ambiente. O AdSense é carregado no layout raiz e `public/ads.txt` declara o publisher.
