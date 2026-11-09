/**
 * Shim síncrono de `node:fs` para o renderer do Electron.
 *
 * O renderer roda com `nodeIntegration: false` + `sandbox: true`, então
 * built-ins do Node não estão disponíveis. Qualquer código que realmente
 * precise de FS deve usar o IPC via `zavorthDesktop` (preload). Este shim
 * existe apenas para evitar que dependências (ex.: Zod, logger) que importam
 * `node:fs` quebrem no momento do build/import — todos os métodos são no-op
 * ou retornam valores seguros padrão. Nenhum acesso real ao sistema de
 * arquivos é exposto.
 */

const noop = function () {}
const writeNoop = function () { return true }
const emptyString = ''
const emptyBuffer = Buffer ? Buffer.from([]) : new Uint8Array(0)
const emptyStats = {
  isFile: () => false,
  isDirectory: () => false,
  isBlockDevice: () => false,
  isCharacterDevice: () => false,
  isSymbolicLink: () => false,
  isFIFO: () => false,
  isSocket: () => false,
  dev: 0,
  ino: 0,
  mode: 0,
  nlink: 0,
  uid: 0,
  gid: 0,
  rdev: 0,
  size: 0,
  blksize: 0,
  blocks: 0,
  atimeMs: 0,
  mtimeMs: 0,
  ctimeMs: 0,
  birthtimeMs: 0,
  atime: new Date(0),
  mtime: new Date(0),
  ctime: new Date(0),
  birthtime: new Date(0),
}

/** Verifica se um caminho existe (sempre falso no renderer). */
export function existsSync(_path: string): boolean {
  return false
}

/** Lê um arquivo síncronamente (retorna string vazia no renderer). */
export function readFileSync(_path: string, _encoding?: string): string {
  return emptyString
}

/** Cria diretório recursivamente (no-op no renderer). */
export function mkdirSync(_path: string, _options?: unknown): void {
  // no-op
}

/** Lê entradas de diretório (retorna vazio no renderer). */
export function readdirSync(_path: string): string[] {
  return []
}

/** Renomeia/move um arquivo (no-op no renderer). */
export function renameSync(_oldPath: string, _newPath: string): void {
  // no-op
}

/** Remove um arquivo (no-op no renderer). */
export function unlinkSync(_path: string): void {
  // no-op
}

/** Estatísticas de um arquivo (retorna stats vazios no renderer). */
export function statSync(_path: string): typeof emptyStats {
  return emptyStats
}

/** Escreve arquivo síncronamente (no-op no renderer). */
export function writeFileSync(
  _path: string,
  _data: string | Uint8Array,
  _options?: unknown
): void {
  // no-op
}

export default {
  existsSync,
  readFileSync,
  mkdirSync,
  readdirSync,
  renameSync,
  unlinkSync,
  statSync,
  writeFileSync,
  // eslint-disable-next-line no-undefined
  undefined: undefined,
}
