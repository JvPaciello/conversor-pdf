# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Commands

```bash
npm run dev        # dev server (Turbopack)
npm run build      # production build (also type-checks)
npm start          # serve the production build
npm run lint       # eslint . (Next 16 removed `next lint`)
npm run typecheck  # tsc --noEmit
npm test           # Jest
npx jest src/lib/pdf/__tests__/page-cuts.test.ts   # single test file
```

## Architecture

**ConverterPDF BR** converts files to PDF entirely in the browser — nothing is uploaded, and there is no backend. All user-facing copy is Brazilian Portuguese.

- Next.js 16 App Router, every route statically prerendered. TypeScript, React 19.
- Tailwind CSS v4. Design tokens are CSS variables in `src/app/globals.css` (`--desk`, `--paper`, `--ink`, `--stamp`…) exposed as Tailwind colors via `@theme inline`; dark mode comes from `prefers-color-scheme`, not a class. Reusable classes there: `.sheet` (paper with folded corner), `.display`/`.heading` (Archivo with the `wdth` axis), `.btn`, `.badge`, `.prose-doc`.
- Path alias `@/*` → `src/*`.

### Layers

- `src/lib/tools.ts` — single source of truth for the tools (Word, Excel, PowerPoint, Imagem, Editar, Juntar, and the PDF-to-X tools `pdf-word`, `pdf-excel`, `pdf-powerpoint`, `pdf-jpg`, `pdf-texto`, which have an `output` format and `nav: false` except one desktop entry, “Converter PDF”): route, accepted formats (`listed: false` hides variants such as `.jpeg` or code files from badges; use `shownFormats`), page copy (lead, steps, notes, FAQs), metadata. Home, nav, footer, sitemap and tool pages all read from it.
- `src/lib/pdf/` — framework-free PDF generation. Pure modules (`win-ansi`, `image-info`, `page-layout`, `page-cuts`, `sheet-table`, `excel-to-pdf`, `text-to-pdf`, `rtf-to-html`, `document-kinds`, `pdf-layout`, `office-writer`) are unit-tested under the Node environment; the HTML readers (`odt-to-html`, `epub-to-html`, `pptx-to-html`, `web-page`, which need `DOMParser`) under jsdom. `merge-pdf`, `edit-pdf` (pdf-lib) and `edit-geometry` are pure too. `docx-to-pdf`, `images-to-pdf` and `files-to-pdf` (converts any accepted file with default options, then merges) need a real browser (iframe, canvas, `Image`), as does `pdf-render` (pdf.js, used by the editor to draw pages; its worker is loaded with `new Worker(new URL(...))`).
- `src/components/converter/` — client components. `useConversion` holds idle/working/done/error state and triggers the download; each converter loads its `lib/pdf` module with dynamic `import()` (and preloads it once a file is chosen) so heavy libraries stay out of the initial bundle.
- `src/components/tool-page.tsx` — shared server layout for the tool routes (breadcrumb, JSON-LD, steps, FAQ).

### Things that are easy to break

- jsPDF's built-in fonts only render WinAnsi (cp1252). Any string passed to `pdf.text`/autotable must go through `toWinAnsi()` or the whole string turns into garbage.
- `document-kinds` decides how each document extension is read: Word → docx-preview; ODT/RTF/Markdown/HTML/EPUB/PowerPoint → HTML pages (`HtmlDocument`) laid out by `renderHtmlDocument` in a `sandbox="allow-same-origin"` iframe (no scripts run); text and code → `textToPdf`. `documents-to-pdf` is the entry point; the result is the same `RenderedDocx` as Word, so PDF capture and “Imprimir como PDF” work for all of them. Forced page breaks are `PAGE_BREAK` markers split into separate pages (`splitPages`); slides are `fixed` pages.
- `decodeText` only falls back to Windows-1252 when the bytes aren't valid UTF-8 (`fatal: true`).
- PDF to other formats (`pdf-export`, browser): `readPage` drops vertical text and reads bold/italic from the font objects in `page.commonObjs` (loaded by `getOperatorList`; real font names need `openPdf(bytes, { fontNames: true })`). `pdf-layout` (pure) rebuilds lines, paragraphs and tables. pdf.js fills gaps with whitespace items, which must be ignored or table columns can't be found. `office-writer` writes minimal .docx/.pptx with jszip; check output with LibreOffice when changing it. `toolForFile` skips tools with an `output`, so a PDF still opens the editor.
- The Word converter renders inside an off-screen same-origin iframe so Tailwind's preflight can't alter the document; `planPages` moves page breaks to gaps between text lines (atoms come from `Range.getClientRects`). `ignoreLastRenderedPageBreak: false` makes docx-preview follow Word's own pagination.
- In PowerPoint XML, `<p:sldId>` has both `id` and `r:id`; read relationship ids with `getAttributeNS`, not by local name.
- `xlsx` is installed from the SheetJS CDN tarball (the npm package is outdated and has advisories). The community build only exposes cell fills, not fonts.
- PDF editor (`components/converter/pdf-editor/`): items are stored in PDF space (`edit-geometry`), each with the view rotation it was created at, so they stay attached to the content when a page is rotated. Text is drawn with Helvetica (WinAnsi); `sanitizeText` replaces characters it can't encode. The page overlay must `preventDefault` on pointerdown while drawing, or the next drag turns into native drag-and-drop and gets cancelled. Snapping and reference lines come from `edit-snap` (boxes in view space; text widths measured with a canvas in `pdf-editor/measure.ts`). The toolbar keeps every control rendered (disabled when not applicable) so its height never changes when an item gets selected mid-drag. Full screen is the same editor in a `fixed` layer, plus the Fullscreen API where available.
- `public/` must not contain `robots.txt` or `sitemap.xml`; they are generated by `src/app/robots.ts` and `src/app/sitemap.ts`.
- Cookie consent is stored in `localStorage['cookie-consent']` (same key as the previous version of the site).
- The logo's source is `public/logo.svg`. After editing it, run `npm run icons` to regenerate `src/app/favicon.ico`, `icon.png`, `apple-icon.png` and `public/logo.png` (small sizes use a simplified variant).

## Deployment

Vercel, no environment variables. Site URL and AdSense client live in `src/lib/site.ts`; `public/ads.txt` must match the AdSense publisher ID.
