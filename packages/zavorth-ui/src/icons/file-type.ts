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
  jsonc: { icon: 'editor.json', tone: 'warning', kind: 'JSON with Comments' },
  json5: { icon: 'editor.json', tone: 'warning', kind: 'JSON5 document' },
  astro: { icon: 'editor.lang-html', tone: 'warning', kind: 'Astro component' },
  prisma: { icon: 'editor.model-catalog', tone: 'accent', kind: 'Prisma schema' },
  graphql: { icon: 'editor.file-code', tone: 'danger', kind: 'GraphQL schema' },
  gql: { icon: 'editor.file-code', tone: 'danger', kind: 'GraphQL query' },
  proto: { icon: 'editor.file-code', tone: 'accent', kind: 'Protocol Buffers' },
  tf: { icon: 'editor.file-code', tone: 'accent', kind: 'Terraform config' },
  tfvars: { icon: 'editor.file-code', tone: 'accent', kind: 'Terraform variables' },
  hcl: { icon: 'editor.file-code', tone: 'accent', kind: 'HCL config' },
  nix: { icon: 'editor.file-code', tone: 'accent', kind: 'Nix expression' },
  zig: { icon: 'editor.file-code', tone: 'warning', kind: 'Zig source' },
  ex: { icon: 'editor.file-code', tone: 'accent', kind: 'Elixir source' },
  exs: { icon: 'editor.file-code', tone: 'accent', kind: 'Elixir script' },
  dart: { icon: 'editor.file-code', tone: 'accent', kind: 'Dart source' },
  lua: { icon: 'editor.file-code', tone: 'accent', kind: 'Lua script' },
  scala: { icon: 'editor.file-code', tone: 'danger', kind: 'Scala source' },
  clj: { icon: 'editor.file-code', tone: 'success', kind: 'Clojure source' },
  sol: { icon: 'editor.file-code', tone: 'accent', kind: 'Solidity contract' },
  dockerfile: { icon: 'editor.package', tone: 'accent', kind: 'Dockerfile' },
  env: { icon: 'chrome.file-text', tone: 'warning', kind: 'Environment config' },
  ini: { icon: 'chrome.file-text', tone: 'neutral', kind: 'INI config' },
  conf: { icon: 'chrome.file-text', tone: 'neutral', kind: 'Config file' },
  xml: { icon: 'editor.lang-html', tone: 'warning', kind: 'XML document' },
  plist: { icon: 'editor.lang-html', tone: 'neutral', kind: 'Property list' },
  pem: { icon: 'chrome.file-text', tone: 'danger', kind: 'Certificate key' },
  key: { icon: 'chrome.file-text', tone: 'danger', kind: 'Private key' },
  crt: { icon: 'chrome.file-text', tone: 'success', kind: 'Certificate' },
  db: { icon: 'editor.model-catalog', tone: 'accent', kind: 'Database file' },
  sqlite: { icon: 'editor.model-catalog', tone: 'accent', kind: 'SQLite database' },
  sqlite3: { icon: 'editor.model-catalog', tone: 'accent', kind: 'SQLite database' },
  parquet: { icon: 'editor.file-sheet', tone: 'accent', kind: 'Parquet dataset' },
  bat: { icon: 'editor.terminal-bash', tone: 'success', kind: 'Batch script' },
  cmd: { icon: 'editor.terminal-bash', tone: 'success', kind: 'Command script' },
  fish: { icon: 'editor.terminal-bash', tone: 'success', kind: 'Fish shell script' },
};

const SPECIAL_FILE_NAMES: Readonly<Record<string, FileTypeDescriptor>> = {
  dockerfile: { icon: 'editor.package', tone: 'accent', kind: 'Dockerfile' },
  'docker-compose.yml': { icon: 'editor.package', tone: 'accent', kind: 'Docker Compose' },
  'docker-compose.yaml': { icon: 'editor.package', tone: 'accent', kind: 'Docker Compose' },
  makefile: { icon: 'editor.terminal-bash', tone: 'warning', kind: 'Makefile' },
  'cmakelists.txt': { icon: 'editor.file-code', tone: 'accent', kind: 'CMake configuration' },
  'package.json': { icon: 'editor.package', tone: 'success', kind: 'Package manifest' },
  'package-lock.json': { icon: 'editor.package', tone: 'warning', kind: 'Package lock' },
  'pnpm-lock.yaml': { icon: 'editor.package', tone: 'warning', kind: 'PNPM lock' },
  'yarn.lock': { icon: 'editor.package', tone: 'warning', kind: 'Yarn lock' },
  'tsconfig.json': { icon: 'editor.lang-ts', tone: 'accent', kind: 'TypeScript config' },
  'cargo.toml': { icon: 'editor.lang-rust', tone: 'danger', kind: 'Cargo manifest' },
  'cargo.lock': { icon: 'editor.package', tone: 'warning', kind: 'Cargo lock' },
  'go.mod': { icon: 'editor.lang-go', tone: 'accent', kind: 'Go module' },
  'go.sum': { icon: 'editor.package', tone: 'warning', kind: 'Go checksums' },
  '.gitignore': { icon: 'chrome.file-text', tone: 'neutral', kind: 'Git ignore rules' },
  '.gitattributes': { icon: 'chrome.file-text', tone: 'neutral', kind: 'Git attributes' },
  '.dockerignore': { icon: 'chrome.file-text', tone: 'neutral', kind: 'Docker ignore rules' },
  '.env': { icon: 'chrome.file-text', tone: 'warning', kind: 'Environment variables' },
  '.env.local': { icon: 'chrome.file-text', tone: 'warning', kind: 'Local environment' },
  '.env.example': { icon: 'chrome.file-text', tone: 'neutral', kind: 'Environment template' },
  'readme.md': { icon: 'editor.markdown', tone: 'accent', kind: 'README documentation' },
  'changelog.md': { icon: 'editor.markdown', tone: 'success', kind: 'Changelog' },
  'soul.md': { icon: 'editor.markdown', tone: 'accent', kind: 'Agent soul profile' },
  'identity.md': { icon: 'editor.markdown', tone: 'accent', kind: 'Agent identity profile' },
  'agents.md': { icon: 'editor.markdown', tone: 'accent', kind: 'Agent guidelines' },
  license: { icon: 'chrome.file-text', tone: 'neutral', kind: 'License' },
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
  const baseName = fileName.split(/[\\/]/).pop()?.trim().toLowerCase() ?? '';
  if (!baseName) return UNKNOWN_FILE;

  const exactMatch = SPECIAL_FILE_NAMES[baseName];
  if (exactMatch) return exactMatch;

  if (baseName.startsWith('.env.')) {
    return SPECIAL_FILE_NAMES['.env']!;
  }
  if (baseName.startsWith('dockerfile.')) {
    return SPECIAL_FILE_NAMES.dockerfile!;
  }

  const separator = baseName.lastIndexOf('.');
  if (separator < 0 || separator === baseName.length - 1) {
    return UNKNOWN_FILE;
  }
  return describeFileExtension(baseName.slice(separator + 1));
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
