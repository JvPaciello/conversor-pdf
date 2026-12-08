import { jsPDF } from 'jspdf';
import { detectImageType, readJpegInfo, readPngInfo } from './image-info';
import { placeImage, type PageOptions } from './page-layout';
import { ConversionError, finish, type PdfResult } from './result';

// iOS Safari refuses canvases above ~16.7 million pixels.
const MAX_CANVAS_PIXELS = 16_000_000;

export interface PreparedImage {
  data: Uint8Array;
  format: 'JPEG' | 'PNG';
  width: number;
  height: number;
}

export type ProgressFn = (done: number, total: number) => void;

export async function imagesToPdf(files: File[], options: PageOptions, onProgress?: ProgressFn): Promise<PdfResult> {
  if (files.length === 0) throw new ConversionError('Nenhuma imagem selecionada.');
  let pdf: jsPDF | null = null;

  for (let i = 0; i < files.length; i++) {
    // A TIFF can hold several pages; every other format is one image.
    for (const image of await prepareImages(files[i])) {
      const place = placeImage(image.width, image.height, options);
      const orientation = place.pageWidth > place.pageHeight ? 'l' : 'p';
      const format: [number, number] = [place.pageWidth, place.pageHeight];

      if (!pdf) pdf = new jsPDF({ unit: 'pt', format, orientation, compress: true });
      else pdf.addPage(format, orientation);

      pdf.addImage(image.data, image.format, place.x, place.y, place.width, place.height, undefined, 'FAST');
      await nextFrame();
    }
    onProgress?.(i + 1, files.length);
  }

  return finish(pdf!);
}

/** The first (usually only) image of a file, for the PDF editor. Keeps transparency. */
export async function prepareImage(file: File): Promise<PreparedImage> {
  const [first] = await prepareImages(file, { keepAlpha: true });
  return first;
}

/**
 * Turns an image file into JPEG or PNG data jsPDF and pdf-lib can embed.
 * JPEG and PNG go in as they are when possible; other formats are decoded
 * (by the browser, or by a library when the browser can't) and re-encoded.
 */
export async function prepareImages(file: File, { keepAlpha = false } = {}): Promise<PreparedImage[]> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const type = detectImageType(bytes);
  // Photos become JPEG (small); graphics that may be transparent become PNG.
  const photo = keepAlpha ? 'image/png' : 'image/jpeg';

  switch (type) {
    case 'jpeg': {
      const info = readJpegInfo(bytes);
      // Upright RGB/greyscale JPEGs go in untouched. Rotated photos (EXIF
      // orientation) and CMYK files are redrawn so viewers show them correctly.
      if (info && info.orientation === 1 && info.components !== 4) {
        return [{ data: bytes, format: 'JPEG', width: info.width, height: info.height }];
      }
      return [await redraw(file, file.name, 'image/jpeg')];
    }
    case 'png': {
      const info = readPngInfo(bytes);
      if (info && !info.interlaced && info.bitDepth <= 8) {
        return [{ data: bytes, format: 'PNG', width: info.width, height: info.height }];
      }
      return [await redraw(file, file.name, 'image/png')];
    }
    case 'webp':
    case 'avif':
    case 'bmp':
      return [await redraw(file, file.name, photo)];
    case 'gif':
    case 'ico':
      return [await redraw(file, file.name, 'image/png')];
    case 'svg':
      return [await redraw(new Blob([bytes], { type: 'image/svg+xml' }), file.name, 'image/png', { vector: true })];
    case 'tiff':
      return decodeTiff(bytes, file.name, photo);
    case 'heic':
      return [await decodeHeic(file, photo)];
    default:
      throw new ConversionError(`“${file.name}” não é uma imagem em um formato suportado, ou está corrompido.`);
  }
}

type Mime = 'image/jpeg' | 'image/png';

/** Decodes with the browser (which applies EXIF rotation) and re-encodes. */
async function redraw(source: Blob, name: string, mime: Mime, { vector = false } = {}): Promise<PreparedImage> {
  const url = URL.createObjectURL(source);
  try {
    const img = new Image();
    img.src = url;
    await img.decode().catch(() => {
      throw new ConversionError(`Não foi possível abrir “${name}”. O arquivo pode estar corrompido.`);
    });

    let width = img.naturalWidth;
    let height = img.naturalHeight;
    if (vector) {
      // SVGs without a size get a default one; all are drawn sharp at ~2000 px.
      if (!width || !height) [width, height] = [1000, 1000];
      const up = 2000 / Math.max(width, height);
      if (up > 1) [width, height] = [width * up, height * up];
    }
    const scale = Math.min(1, Math.sqrt(MAX_CANVAS_PIXELS / (width * height)));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(width * scale));
    canvas.height = Math.max(1, Math.round(height * scale));
    const ctx = canvas.getContext('2d')!;
    if (mime === 'image/jpeg') {
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    }
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    return encode(canvas, name, mime);
  } finally {
    URL.revokeObjectURL(url);
  }
}

async function encode(canvas: HTMLCanvasElement, name: string, mime: Mime): Promise<PreparedImage> {
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, mime, 0.92));
  if (!blob) throw new ConversionError(`Não foi possível processar “${name}”.`);
  const prepared: PreparedImage = {
    data: new Uint8Array(await blob.arrayBuffer()),
    format: mime === 'image/png' ? 'PNG' : 'JPEG',
    width: canvas.width,
    height: canvas.height,
  };
  canvas.width = canvas.height = 0;
  return prepared;
}

/** Every page of a TIFF (scans and faxes often have several). */
async function decodeTiff(bytes: Uint8Array, name: string, mime: Mime): Promise<PreparedImage[]> {
  const UTIF = await import('utif');
  let pages: PreparedImage[] = [];
  try {
    const ifds = UTIF.decode(bytes);
    for (const ifd of ifds) {
      UTIF.decodeImage(bytes, ifd, ifds);
      if (!ifd.width || !ifd.height) continue;
      const rgba = UTIF.toRGBA8(ifd);
      const canvas = document.createElement('canvas');
      canvas.width = ifd.width;
      canvas.height = ifd.height;
      const ctx = canvas.getContext('2d')!;
      ctx.putImageData(new ImageData(new Uint8ClampedArray(rgba), ifd.width, ifd.height), 0, 0);
      if (mime === 'image/jpeg') {
        // Flatten transparency onto white.
        ctx.globalCompositeOperation = 'destination-over';
        ctx.fillStyle = '#fff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
      }
      pages.push(await encode(canvas, name, mime));
    }
  } catch {
    pages = [];
  }
  if (pages.length === 0) throw new ConversionError(`Não foi possível ler “${name}”. O TIFF pode estar corrompido ou usar uma compressão não suportada.`);
  return pages;
}

/** iPhone photos. Safari opens HEIC itself; other browsers use a decoder loaded only when needed. */
async function decodeHeic(file: File, mime: Mime): Promise<PreparedImage> {
  try {
    return await redraw(file, file.name, mime);
  } catch {
    // Not supported by this browser.
  }
  try {
    const { default: heic2any } = await import('heic2any');
    const out = await heic2any({ blob: file, toType: mime, quality: 0.92 });
    const blob = Array.isArray(out) ? out[0] : out;
    return await redraw(blob, file.name, mime);
  } catch {
    throw new ConversionError(`Não foi possível abrir “${file.name}”. A foto HEIC pode estar corrompida.`);
  }
}

function nextFrame() {
  return new Promise<void>((resolve) => setTimeout(resolve, 0));
}
