import type { IconName } from './registry';

/**
 * Visual weight of a file type.
 *
 * The tone is a hint, not a verdict: it lets an operator scan a tree and find
 * the source files without reading every name.
 */
export type FileTypeTone = 'neutral' | 'accent' | 'success' | 'warning' | 'danger';

export interface FileTypeDescriptor {
  /** Icon that represents the file kind. */
  readonly icon: IconName;
  /** Visual weight used when the descriptor is rendered as a badge. */
  readonly tone: FileTypeTone;
  /** Human-readable kind, already in English so it can be reused as a label. */
  readonly kind: string;
}

const FILE_TYPES: Readonly<Record<string, FileTypeDescriptor>> = {
  ts: { icon: 'editor.file-code', tone: 'accent', kind: 'TypeScript source' },
  tsx: { icon: 'editor.file-code', tone: 'accent', kind: 'TypeScript component' },
  js: { icon: 'editor.file-code', tone: 'accent', kind: 'JavaScript source' },
  jsx: { icon: 'editor.file-code', tone: 'accent', kind: 'JavaScript component' },
  mjs: { icon: 'editor.file-code', tone: 'accent', kind: 'JavaScript module' },
  cjs: { icon: 'editor.file-code', tone: 'accent', kind: 'JavaScript module' },
  py: { icon: 'editor.file-code', tone: 'accent', kind: 'Python source' },
  rs: { icon: 'editor.file-code', tone: 'accent', kind: 'Rust source' },
  go: { icon: 'editor.file-code', tone: 'accent', kind: 'Go source' },
  rb: { icon: 'editor.file-code', tone: 'accent', kind: 'Ruby source' },
  java: { icon: 'editor.file-code', tone: 'accent', kind: 'Java source' },
  cs: { icon: 'editor.file-code', tone: 'accent', kind: 'C# source' },
  php: { icon: 'editor.file-code', tone: 'accent', kind: 'PHP source' },
  css: { icon: 'editor.file-code', tone: 'accent', kind: 'Stylesheet' },
  scss: { icon: 'editor.file-code', tone: 'accent', kind: 'Stylesheet' },
  less: { icon: 'editor.file-code', tone: 'accent', kind: 'Stylesheet' },
  html: { icon: 'editor.file-code', tone: 'accent', kind: 'HTML document' },
  vue: { icon: 'editor.file-code', tone: 'accent', kind: 'Vue component' },
  svelte: { icon: 'editor.file-code', tone: 'accent', kind: 'Svelte component' },
  json: { icon: 'editor.json', tone: 'warning', kind: 'JSON document' },
  yml: { icon: 'editor.file-code', tone: 'success', kind: 'YAML document' },
  yaml: { icon: 'editor.file-code', tone: 'success', kind: 'YAML document' },
  toml: { icon: 'editor.file-code', tone: 'success', kind: 'TOML document' },
  md: { icon: 'editor.markdown', tone: 'neutral', kind: 'Markdown document' },
  mdx: { icon: 'editor.markdown', tone: 'neutral', kind: 'Markdown document' },
  txt: { icon: 'chrome.file-text', tone: 'neutral', kind: 'Text document' },
  log: { icon: 'chrome.file-text', tone: 'neutral', kind: 'Log file' },
  csv: { icon: 'chrome.file-text', tone: 'neutral', kind: 'Delimited data' },
  sh: { icon: 'editor.terminal-bash', tone: 'accent', kind: 'Shell script' },
  bash: { icon: 'editor.terminal-bash', tone: 'accent', kind: 'Shell script' },
  zsh: { icon: 'editor.terminal-bash', tone: 'accent', kind: 'Shell script' },
  ps1: { icon: 'editor.terminal-powershell', tone: 'accent', kind: 'PowerShell script' },
  lock: { icon: 'editor.package', tone: 'warning', kind: 'Lock file' },
  png: { icon: 'chrome.photo', tone: 'success', kind: 'Image' },
  jpg: { icon: 'chrome.photo', tone: 'success', kind: 'Image' },
  jpeg: { icon: 'chrome.photo', tone: 'success', kind: 'Image' },
  gif: { icon: 'chrome.photo', tone: 'success', kind: 'Image' },
  webp: { icon: 'chrome.photo', tone: 'success', kind: 'Image' },
  svg: { icon: 'chrome.photo', tone: 'success', kind: 'Image' },
  ico: { icon: 'chrome.photo', tone: 'success', kind: 'Image' },
  zip: { icon: 'editor.package', tone: 'neutral', kind: 'Archive' },
  tar: { icon: 'editor.package', tone: 'neutral', kind: 'Archive' },
  gz: { icon: 'editor.package', tone: 'neutral', kind: 'Archive' },
  wasm: { icon: 'editor.package', tone: 'neutral', kind: 'Compiled module' },
  pdf: { icon: 'chrome.file-text', tone: 'danger', kind: 'PDF document' },
  doc: { icon: 'chrome.file-text', tone: 'accent', kind: 'Word document' },
  docx: { icon: 'chrome.file-text', tone: 'accent', kind: 'Word document' },
  odt: { icon: 'chrome.file-text', tone: 'accent', kind: 'OpenDocument text' },
  rtf: { icon: 'chrome.file-text', tone: 'accent', kind: 'Rich text document' },
  xls: { icon: 'chrome.file-text', tone: 'success', kind: 'Spreadsheet' },
  xlsx: { icon: 'chrome.file-text', tone: 'success', kind: 'Spreadsheet' },
  ods: { icon: 'chrome.file-text', tone: 'success', kind: 'OpenDocument spreadsheet' },
  tsv: { icon: 'chrome.file-text', tone: 'success', kind: 'Tab-separated data' },
  ppt: { icon: 'chrome.file-text', tone: 'warning', kind: 'Presentation' },
  pptx: { icon: 'chrome.file-text', tone: 'warning', kind: 'Presentation' },
  odp: { icon: 'chrome.file-text', tone: 'warning', kind: 'OpenDocument presentation' },
};

const UNKNOWN_FILE: FileTypeDescriptor = {
  icon: 'chrome.file',
  tone: 'neutral',
  kind: 'File',
};

/**
 * Describes a file by its extension.
 *
 * The extension is read from the last dot of the file name, so a dot in a
 * directory never changes the answer.
 */
export function describeFileType(fileName: string): FileTypeDescriptor {
  const separator = fileName.lastIndexOf('.');
  if (separator < 0 || separator === fileName.length - 1) {
    return UNKNOWN_FILE;
  }
  return describeFileExtension(fileName.slice(separator + 1));
}

/**
 * Describes a file by its extension alone.
 *
 * A host that already knows the extension — because it listed a tree — does
 * not have to invent a file name to ask the question.
 */
export function describeFileExtension(extension: string): FileTypeDescriptor {
  const normalized = extension.trim().toLowerCase().replace(/^\./, '');
  if (normalized.length === 0) {
    return UNKNOWN_FILE;
  }
  return FILE_TYPES[normalized] ?? UNKNOWN_FILE;
}
