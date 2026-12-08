/** Marker that splits converted documents into pages. */
export const PAGE_BREAK = '<div class="page-break"></div>';

/** Readable defaults for documents converted to HTML (Markdown, RTF, ODT, e-books). */
export const PROSE_CSS = `
section.docx { font: 11pt/1.5 'Liberation Serif', 'Times New Roman', Georgia, serif; color: #111; }
section.docx.sans { font-family: Carlito, Calibri, 'Segoe UI', Arial, sans-serif; }
section.docx > :first-child { margin-top: 0; }
section.docx p { margin: 0 0 0.6em; }
section.docx h1, section.docx h2, section.docx h3, section.docx h4, section.docx h5, section.docx h6 { line-height: 1.25; margin: 1.1em 0 0.5em; break-after: avoid; }
section.docx h1 { font-size: 1.9em; } section.docx h2 { font-size: 1.5em; } section.docx h3 { font-size: 1.25em; }
section.docx h4 { font-size: 1.1em; } section.docx h5, section.docx h6 { font-size: 1em; }
section.docx ul, section.docx ol { margin: 0 0 0.6em; padding-left: 1.6em; }
section.docx li > p { margin: 0; }
section.docx table { border-collapse: collapse; margin: 0 0 0.8em; max-width: 100%; }
section.docx td, section.docx th { border: 1px solid #888; padding: 3pt 5pt; vertical-align: top; text-align: left; }
section.docx th { background: #f0f0f0; }
section.docx table.odt-table td { border: 0; }
section.docx img { max-width: 100%; height: auto; }
section.docx pre { font: 9.5pt/1.45 'Liberation Mono', Consolas, Menlo, monospace; background: #f5f5f5; padding: 8pt 10pt; white-space: pre-wrap; border-radius: 3pt; }
section.docx code { font-family: 'Liberation Mono', Consolas, Menlo, monospace; font-size: 0.9em; background: #f2f2f2; padding: 0 2pt; border-radius: 2pt; }
section.docx pre code { background: none; padding: 0; font-size: inherit; }
section.docx blockquote { margin: 0 0 0.8em; padding-left: 1em; border-left: 3pt solid #ccc; color: #444; }
section.docx hr { border: 0; border-top: 1px solid #bbb; margin: 1em 0; }
section.docx a, section.docx .link { color: #1a4fa0; text-decoration: underline; }
section.docx .tab { display: inline-block; width: 1.27cm; }
`;
