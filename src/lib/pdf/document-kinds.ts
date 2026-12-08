/**
 * Which reader each document extension goes through. Shared by the tool list
 * (accepted formats) and the converters.
 */

/** Word files, rendered with docx-preview. Macro-enabled files and templates share the format. */
export const WORD_EXTS = ['docx', 'docm', 'dotx', 'dotm'];

/** Laid out as HTML in an isolated frame. */
export const HTML_DOC_EXTS = ['odt', 'rtf', 'md', 'markdown', 'html', 'htm', 'xhtml', 'epub'];

/** PowerPoint, one PDF page per slide. */
export const SLIDE_EXTS = ['pptx', 'ppsx', 'potx', 'pptm', 'ppsm'];

/** Plain text, written as real PDF text. */
export const PLAIN_TEXT_EXTS = ['txt', 'log', 'srt', 'vtt', 'tex'];

/** Source code and configuration files, in a monospaced font. */
export const CODE_EXTS = [
  'json', 'xml', 'yaml', 'yml', 'toml', 'ini', 'cfg', 'conf', 'properties', 'sql',
  'js', 'mjs', 'cjs', 'jsx', 'ts', 'tsx', 'py', 'java', 'kt', 'c', 'h', 'cpp', 'hpp', 'cs',
  'php', 'rb', 'go', 'rs', 'swift', 'dart', 'lua', 'r', 'sh', 'bat', 'ps1', 'css', 'scss', 'vue',
];

export type DocumentKind = 'word' | 'html' | 'slides' | 'text' | 'code';

export function documentKind(ext: string): DocumentKind | null {
  if (WORD_EXTS.includes(ext)) return 'word';
  if (HTML_DOC_EXTS.includes(ext)) return 'html';
  if (SLIDE_EXTS.includes(ext)) return 'slides';
  if (PLAIN_TEXT_EXTS.includes(ext)) return 'text';
  if (CODE_EXTS.includes(ext)) return 'code';
  return null;
}
