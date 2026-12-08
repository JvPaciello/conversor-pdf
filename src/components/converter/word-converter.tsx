'use client';

import { Printer } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { RenderedDocx } from '@/lib/pdf/docx-to-pdf';
import { documentKind } from '@/lib/pdf/document-kinds';
import { extensionOf, pdfName } from '@/lib/format';
import { getTool, type ToolId } from '@/lib/tools';
import { Dropzone } from './dropzone';
import { ErrorNote, FileRow, Progress, ResultPanel } from './parts';
import { useConversion } from './use-conversion';

/** Documents and presentations: one file, laid out page by page (or written as text). */
function DocumentConverter({ toolId, initialFiles }: { toolId: ToolId; initialFiles?: File[] }) {
  const tool = getTool(toolId);
  const [file, setFile] = useState<File | null>(initialFiles?.[0] ?? null);
  const { state, run, reset } = useConversion();
  const rendered = useRef<RenderedDocx | null>(null);
  const kind = file ? documentKind(extensionOf(file.name)) : null;
  const isText = kind === 'text' || kind === 'code';
  const fileName = file?.name ?? null;

  useEffect(() => {
    if (!fileName) return;
    // Fetch the converter while the person is still looking at the button.
    const load = isText
      ? Promise.all([import('@/lib/pdf/text-to-pdf'), import('@/lib/pdf/win-ansi')])
      : import('@/lib/pdf/documents-to-pdf').then((lib) => lib.preloadDocument(fileName));
    load.catch(() => {});
  }, [fileName, isText]);

  useEffect(() => () => rendered.current?.dispose(), []);

  const restart = () => {
    rendered.current?.dispose();
    rendered.current = null;
    setFile(null);
    reset();
  };

  const convert = () => {
    if (!file) return;
    run(async (progress) => {
      if (isText) {
        const [{ textToPdf }, { decodeText }] = await Promise.all([
          import('@/lib/pdf/text-to-pdf'),
          import('@/lib/pdf/win-ansi'),
        ]);
        const text = decodeText(new Uint8Array(await file.arrayBuffer()));
        const { blob, pages } = textToPdf(text, { monospace: kind === 'code' });
        return { blob, pages, fileName: pdfName(file.name) };
      }
      const [lib, { renderDocument }] = await Promise.all([
        import('@/lib/pdf/docx-to-pdf'),
        import('@/lib/pdf/documents-to-pdf'),
      ]);
      rendered.current?.dispose();
      rendered.current = await renderDocument(file);
      const { blob, pages } = await lib.renderedDocxToPdf(rendered.current, progress);
      return { blob, pages, fileName: pdfName(file.name) };
    });
  };

  const print = async () => {
    const lib = await import('@/lib/pdf/docx-to-pdf');
    if (rendered.current) lib.printRenderedDocx(rendered.current);
  };

  if (!file) {
    return (
      <Dropzone
        formats={tool.formats}
        onFiles={([picked]) => setFile(picked)}
        title={toolId === 'powerpoint' ? 'Solte a apresentação aqui' : 'Solte o documento aqui'}
        buttonLabel="Escolher arquivo"
      />
    );
  }

  if (state.status === 'done') {
    return (
      <ResultPanel result={state.result} onRestart={restart}>
        {!isText && (
          <div className="mt-8 w-full border-t border-rule pt-6 text-sm text-ink-2">
            <p>Precisa copiar ou pesquisar o texto?</p>
            <button type="button" onClick={print} className="link mt-1 inline-flex items-center gap-1.5 font-semibold">
              <Printer aria-hidden size={16} />
              Imprimir como PDF
            </button>
            <p className="mt-1 text-ink-3">Na janela de impressão, escolha “Salvar como PDF”.</p>
          </div>
        )}
      </ResultPanel>
    );
  }

  const working = state.status === 'working';
  return (
    <div className="space-y-5">
      <FileRow file={file} family={tool.family} onRemove={restart} disabled={working} />
      {working && (
        <Progress
          done={state.done}
          total={state.total}
          label={
            state.total
              ? `Montando ${toolId === 'powerpoint' ? 'slide' : 'página'} ${state.done} de ${state.total}`
              : toolId === 'powerpoint'
                ? 'Lendo a apresentação…'
                : 'Lendo o documento…'
          }
        />
      )}
      {state.status === 'error' && <ErrorNote message={state.message} />}
      <button type="button" onClick={convert} disabled={working} className="btn btn-primary w-full">
        {working ? 'Convertendo…' : 'Converter para PDF'}
      </button>
    </div>
  );
}

export function WordConverter({ initialFiles }: { initialFiles?: File[] }) {
  return <DocumentConverter toolId="word" initialFiles={initialFiles} />;
}

export function PowerPointConverter({ initialFiles }: { initialFiles?: File[] }) {
  return <DocumentConverter toolId="powerpoint" initialFiles={initialFiles} />;
}
