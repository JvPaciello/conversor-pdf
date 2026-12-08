/** @jest-environment node */
import { isRtf, rtfToHtml } from '../rtf-to-html';

describe('rtfToHtml', () => {
  it('keeps paragraphs, formatting, alignment and accents', () => {
    const rtf = String.raw`{\rtf1\ansi\ansicpg1252\deff0{\fonttbl{\f0 Calibri;}}{\colortbl;\red0\green0\blue0;}
{\*\generator Riched20;}\pard\qc\b T\'edtulo\b0\par
\pard Contrato de presta\'e7\'e3o com \i it\'e1lico\i0  e \ul sublinhado\ulnone .\par
\fs32 Grande\fs24  EURO fim\par}`.replace('EURO', '\\u8364?');
    const html = rtfToHtml(rtf);
    expect(html).toContain('<p style="text-align:center"><b>Título</b></p>');
    expect(html).toContain('Contrato de prestação com <i>itálico</i> e <u>sublinhado</u>.');
    expect(html).toContain('<span style="font-size:16pt">Grande</span>');
    expect(html).toContain(' € fim');
    expect(html).not.toMatch(/Calibri|Riched20/);
  });

  it('builds tables and embedded pictures', () => {
    const rtf = String.raw`{\rtf1\ansi\trowd\cellx1000\cellx2000\pard\intbl A\cell B\cell\row\pard Depois\par
{\*\shppict{\pict\pngblip\picwgoal2000\pichgoal1000 89504e47}}{\nonshppict{\pict\wmetafile8 0102}}\par}`;
    const html = rtfToHtml(rtf);
    expect(html).toContain('<table><tr><td><p>A</p></td><td><p>B</p></td></tr></table>');
    expect(html).toContain('<p>Depois</p>');
    expect(html).toContain('<img src="data:image/png;base64,iVBORw==" style="width:100pt" alt="">');
    expect(html.match(/<img/g)).toHaveLength(1);
  });

  it('recognises RTF files', () => {
    expect(isRtf('  {\\rtf1\\ansi')).toBe(true);
    expect(isRtf('texto')).toBe(false);
  });
});
