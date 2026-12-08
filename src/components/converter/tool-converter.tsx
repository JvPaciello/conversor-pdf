'use client';

import type { ToolId } from '@/lib/tools';
import { ExcelConverter } from './excel-converter';
import { ImageConverter } from './image-converter';
import { MergeConverter } from './merge-converter';
import { EditConverter } from './pdf-editor/edit-converter';
import { PowerPointConverter, WordConverter } from './word-converter';

const CONVERTERS = {
  word: WordConverter,
  excel: ExcelConverter,
  powerpoint: PowerPointConverter,
  imagem: ImageConverter,
  editar: EditConverter,
  juntar: MergeConverter,
} satisfies Record<ToolId, React.ComponentType<{ initialFiles?: File[] }>>;

export function ToolConverter({ id, initialFiles }: { id: ToolId; initialFiles?: File[] }) {
  const Converter = CONVERTERS[id];
  return <Converter initialFiles={initialFiles} />;
}
