/** @jest-environment node */
import { detectImageType } from '../image-info';

const bytes = (...parts: (string | number[])[]) =>
  Uint8Array.from(parts.flatMap((p) => (typeof p === 'string' ? Array.from(p, (c) => c.charCodeAt(0)) : p)));
const ftyp = (major: string, ...compatible: string[]) => {
  const size = 16 + compatible.length * 4;
  return bytes([0, 0, 0, size], 'ftyp', major, [0, 0, 0, 0], ...compatible);
};

describe('detectImageType', () => {
  it('recognises the formats by their content, not their name', () => {
    expect(detectImageType(bytes('GIF89a'))).toBe('gif');
    expect(detectImageType(bytes('BM', [0, 0, 0, 0]))).toBe('bmp');
    expect(detectImageType(bytes('II*', [0]))).toBe('tiff');
    expect(detectImageType(bytes('MM', [0], '*'))).toBe('tiff');
    expect(detectImageType(bytes([0, 0, 1, 0, 1, 0]))).toBe('ico');
    expect(detectImageType(ftyp('heic', 'mif1', 'heic'))).toBe('heic');
    expect(detectImageType(ftyp('mif1', 'mif1', 'heix'))).toBe('heic');
    expect(detectImageType(ftyp('avif', 'mif1', 'avif'))).toBe('avif');
    expect(detectImageType(bytes('﻿<?xml version="1.0"?>\n<svg xmlns="http://www.w3.org/2000/svg">'))).toBe(null);
    expect(detectImageType(new TextEncoder().encode('<?xml version="1.0"?>\n<svg width="10">'))).toBe('svg');
    expect(detectImageType(ftyp('isom', 'mp41'))).toBe(null);
  });
});
