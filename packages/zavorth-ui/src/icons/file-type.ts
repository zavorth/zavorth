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
  ts: { icon: 'editor.lang-ts', tone: 'accent', kind: 'TypeScript source' },
  mts: { icon: 'editor.lang-ts', tone: 'accent', kind: 'TypeScript module' },
  cts: { icon: 'editor.lang-ts', tone: 'accent', kind: 'TypeScript module' },
  tsx: { icon: 'editor.lang-react', tone: 'accent', kind: 'TypeScript React component' },
  js: { icon: 'editor.lang-js', tone: 'warning', kind: 'JavaScript source' },
  jsx: { icon: 'editor.lang-react', tone: 'warning', kind: 'JavaScript React component' },
  mjs: { icon: 'editor.lang-js', tone: 'warning', kind: 'JavaScript module' },
  cjs: { icon: 'editor.lang-js', tone: 'warning', kind: 'JavaScript module' },
  py: { icon: 'editor.lang-python', tone: 'warning', kind: 'Python source' },
  pyi: { icon: 'editor.lang-python', tone: 'warning', kind: 'Python stub' },
  rs: { icon: 'editor.lang-rust', tone: 'danger', kind: 'Rust source' },
  go: { icon: 'editor.lang-go', tone: 'accent', kind: 'Go source' },
  c: { icon: 'editor.lang-cpp', tone: 'accent', kind: 'C source' },
  h: { icon: 'editor.lang-cpp', tone: 'accent', kind: 'C header' },
  cpp: { icon: 'editor.lang-cpp', tone: 'accent', kind: 'C++ source' },
  cc: { icon: 'editor.lang-cpp', tone: 'accent', kind: 'C++ source' },
  hpp: { icon: 'editor.lang-cpp', tone: 'accent', kind: 'C++ header' },
  rb: { icon: 'editor.file-code', tone: 'danger', kind: 'Ruby source' },
  java: { icon: 'editor.file-code', tone: 'warning', kind: 'Java source' },
  kt: { icon: 'editor.file-code', tone: 'accent', kind: 'Kotlin source' },
  swift: { icon: 'editor.file-code', tone: 'warning', kind: 'Swift source' },
  cs: { icon: 'editor.file-code', tone: 'accent', kind: 'C# source' },
  php: { icon: 'editor.file-code', tone: 'accent', kind: 'PHP source' },
  sql: { icon: 'editor.model-catalog', tone: 'accent', kind: 'SQL query' },
  css: { icon: 'editor.lang-css', tone: 'accent', kind: 'Stylesheet' },
  scss: { icon: 'editor.lang-css', tone: 'accent', kind: 'Stylesheet' },
  less: { icon: 'editor.lang-css', tone: 'accent', kind: 'Stylesheet' },
  html: { icon: 'editor.lang-html', tone: 'warning', kind: 'HTML document' },
  htm: { icon: 'editor.lang-html', tone: 'warning', kind: 'HTML document' },
  vue: { icon: 'editor.lang-vue', tone: 'success', kind: 'Vue component' },
  svelte: { icon: 'editor.lang-svelte', tone: 'danger', kind: 'Svelte component' },
  json: { icon: 'editor.json', tone: 'warning', kind: 'JSON document' },
  geojson: { icon: 'editor.json', tone: 'warning', kind: 'GeoJSON document' },
  yml: { icon: 'editor.file-code', tone: 'success', kind: 'YAML document' },
  yaml: { icon: 'editor.file-code', tone: 'success', kind: 'YAML document' },
  toml: { icon: 'editor.file-code', tone: 'success', kind: 'TOML document' },
  md: { icon: 'editor.markdown', tone: 'neutral', kind: 'Markdown document' },
  mdx: { icon: 'editor.markdown', tone: 'neutral', kind: 'Markdown document' },
  txt: { icon: 'chrome.file-text', tone: 'neutral', kind: 'Text document' },
  log: { icon: 'chrome.file-text', tone: 'neutral', kind: 'Log file' },
  csv: { icon: 'editor.file-sheet', tone: 'success', kind: 'Delimited data' },
  sh: { icon: 'editor.terminal-bash', tone: 'success', kind: 'Shell script' },
  bash: { icon: 'editor.terminal-bash', tone: 'success', kind: 'Shell script' },
  zsh: { icon: 'editor.terminal-bash', tone: 'success', kind: 'Shell script' },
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
  pdf: { icon: 'editor.file-pdf', tone: 'danger', kind: 'PDF document' },
  doc: { icon: 'editor.file-doc', tone: 'accent', kind: 'Word document' },
  docx: { icon: 'editor.file-doc', tone: 'accent', kind: 'Word document' },
  odt: { icon: 'editor.file-doc', tone: 'accent', kind: 'OpenDocument text' },
  rtf: { icon: 'editor.file-doc', tone: 'accent', kind: 'Rich text document' },
  xls: { icon: 'editor.file-sheet', tone: 'success', kind: 'Spreadsheet' },
  xlsx: { icon: 'editor.file-sheet', tone: 'success', kind: 'Spreadsheet' },
  ods: { icon: 'editor.file-sheet', tone: 'success', kind: 'OpenDocument spreadsheet' },
  tsv: { icon: 'editor.file-sheet', tone: 'success', kind: 'Tab-separated data' },
  ppt: { icon: 'editor.file-slides', tone: 'warning', kind: 'Presentation' },
  pptx: { icon: 'editor.file-slides', tone: 'warning', kind: 'Presentation' },
  odp: { icon: 'editor.file-slides', tone: 'warning', kind: 'OpenDocument presentation' },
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
