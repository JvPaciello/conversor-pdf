'use client';

import { Info } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { ExportOptions } from '@/lib/pdf/pdf-export';
import { getTool, type ToolId } from '@/lib/tools';
import { Dropzone } from './dropzone';
import { ErrorNote, FileRow, Progress, ResultPanel, Segmented } from './parts';
import { useConversion } from './use-conversion';

type ExportToolId = Extract<ToolId, 'pdf-word' | 'pdf-excel' | 'pdf-powerpoint' | 'pdf-jpg' | 'pdf-texto'>;

const LABELS: Record<ExportToolId, string> = {
  'pdf-word': 'Word',
  'pdf-excel': 'Excel',
  'pdf-powerpoint': 'PowerPoint',
  'pdf-jpg': 'imagem',
  'pdf-texto': 'texto',
};

/** PDF to Word, Excel, PowerPoint, pictures or text. */
export function PdfExportConverter({ toolId, initialFiles }: { toolId: ExportToolId; initialFiles?: File[] }) {
  const tool = getTool(toolId);
  const [file, setFile] = useState<File | null>(initialFiles?.[0] ?? null);
  const [wordMode, setWordMode] = useState<'editable' | 'exact'>('editable');
  const [sheets, setSheets] = useState<'single' | 'per-page'>('single');
  const [imageFormat, setImageFormat] = useState<'jpg' | 'png'>('jpg');
  const [dpi, setDpi] = useState<'72' | '150' | '300'>('150');
  const [note, setNote] = useState<string | undefined>();
  const { state, run, reset } = useConversion();

  const hasFile = file !== null;
  useEffect(() => {
    if (!hasFile) return;
    // Fetch the converter while the person is still choosing options.
    const loads: Promise<unknown>[] = [import('@/lib/pdf/pdf-export')];
    if (toolId === 'pdf-excel') loads.push(import('xlsx'));
    if (toolId === 'pdf-jpg') loads.push(import('jszip'));
    Promise.all(loads).catch(() => {});
  }, [hasFile, toolId]);

  const restart = () => {
    setFile(null);
    setNote(undefined);
    reset();
  };

  const options = (): ExportOptions => {
    switch (toolId) {
      case 'pdf-word':
        return { target: 'docx', mode: wordMode };
      case 'pdf-excel':
        return { target: 'xlsx', sheets };
      case 'pdf-powerpoint':
        return { target: 'pptx' };
      case 'pdf-jpg':
        return { target: 'images', format: imageFormat, dpi: Number(dpi) };
      case 'pdf-texto':
        return { target: 'txt' };
    }
  };

  const convert = () => {
    if (!file) return;
    setNote(undefined);
    run(async (progress) => {
      const { exportPdf } = await import('@/lib/pdf/pdf-export');
      const result = await exportPdf(file, options(), progress);
      setNote(result.note);
      return result;
    });
  };

  if (!file) {
    return <Dropzone formats={tool.formats} onFiles={([picked]) => setFile(picked)} title="Solte o PDF aqui" buttonLabel="Escolher PDF" />;
  }

  if (state.status === 'done') {
    const ext = state.result.fileName.split('.').pop()!.toUpperCase();
    return (
      <ResultPanel result={state.result} onRestart={restart} restartLabel="Converter outro PDF" format={ext}>
        {note && (
          <p className="mt-6 flex max-w-md gap-2 rounded-lg bg-desk px-4 py-3 text-left text-sm text-ink-2">
            <Info aria-hidden size={18} className="mt-0.5 shrink-0" />
            {note}
          </p>
        )}
      </ResultPanel>
    );
  }

  const working = state.status === 'working';
  return (
    <div className="space-y-6">
      <FileRow file={file} family="pdf" onRemove={restart} disabled={working} />

      {toolId === 'pdf-word' && (
        <div>
          <Segmented
            legend="Modo"
            value={wordMode}
            onChange={setWordMode}
            disabled={working}
            options={[
              { value: 'editable', label: 'Texto editável' },
              { value: 'exact', label: 'Igual ao original' },
            ]}
          />
          <p className="mt-2 text-sm text-ink-2">
            {wordMode === 'editable'
              ? 'O texto vira parágrafos que você pode alterar no Word. A aparência fica parecida com a do PDF.'
              : 'Cada página entra como imagem: aparência idêntica, mas sem texto editável.'}
          </p>
        </div>
      )}
      {toolId === 'pdf-excel' && (
        <Segmented
          legend="Abas da planilha"
          value={sheets}
          onChange={setSheets}
          disabled={working}
          options={[
            { value: 'single', label: 'Tudo em uma aba' },
            { value: 'per-page', label: 'Uma aba por página' },
          ]}
        />
      )}
      {toolId === 'pdf-jpg' && (
        <div className="flex flex-wrap gap-x-8 gap-y-5">
          <Segmented
            legend="Formato"
            value={imageFormat}
            onChange={setImageFormat}
            disabled={working}
            options={[
              { value: 'jpg', label: 'JPG' },
              { value: 'png', label: 'PNG' },
            ]}
          />
          <Segmented
            legend="Resolução"
            value={dpi}
            onChange={setDpi}
            disabled={working}
            options={[
              { value: '72', label: 'Leve (72 dpi)' },
              { value: '150', label: 'Normal (150 dpi)' },
              { value: '300', label: 'Alta (300 dpi)' },
            ]}
          />
        </div>
      )}

      {working && (
        <Progress
          done={state.done}
          total={state.total}
          label={state.total ? `Convertendo página ${Math.min(state.done + 1, state.total)} de ${state.total}` : 'Abrindo o PDF…'}
        />
      )}
      {state.status === 'error' && <ErrorNote message={state.message} />}
      <button type="button" onClick={convert} disabled={working} className="btn btn-primary w-full">
        {working ? 'Convertendo…' : `Converter para ${LABELS[toolId]}`}
      </button>
    </div>
  );
}

export const exportConverter = (toolId: ExportToolId) =>
  function ExportConverter({ initialFiles }: { initialFiles?: File[] }) {
    return <PdfExportConverter toolId={toolId} initialFiles={initialFiles} />;
  };
