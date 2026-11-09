/**
 * Shim síncrono de `node:path` para o renderer do Electron.
 *
 * O renderer roda com `nodeIntegration: false` + `sandbox: true`, então
 * built-ins do Node não estão disponíveis. O Rolldown substitui
 * `require('node:path')` por `{}` no build do renderer, o que quebra
 * dependências (ex.: Zod) que chamam `path.join` sem guarda de ambiente.
 *
 * Este shim implementa apenas as operações de string que tais dependências
 * usam — nenhuma toca o sistema de arquivos. Suficiente para montar e
 * resolver caminhos no renderer; qualquer operação real de FS continua
 * indo pelo IPC via `zavorthDesktop` (preload).
 */

const SEP = '\\'

function isAbsolute(p: string): boolean {
  return /^[A-Za-z]:[\\/]/.test(p) || p.startsWith('\\\\')
}

function normalizeString(p: string, allowAboveRoot: boolean): string {
  const parts = p.split(SEP)
  const out: string[] = []
  for (const part of parts) {
    if (part === '' || part === '.') continue
    if (part === '..') {
      if (!allowAboveRoot && out.length === 0) continue
      if (out.length > 0 && out[out.length - 1] !== '..') { out.pop(); continue }
    }
    out.push(part)
  }
  return out.join(SEP)
}

/** Join all path segments using the Windows separator. */
export function join(...paths: string[]): string {
  let joined = ''
  for (const p of paths) {
    if (typeof p !== 'string') continue
    if (p.length === 0) continue
    if (joined.length > 0 && !joined.endsWith(SEP)) joined += SEP
    joined += p
  }
  return joined || '.'
}

/** Resolve a sequence of paths to an absolute path. */
export function resolve(...pathSegments: string[]): string {
  let resolved = ''
  let resolvedAbsolute = false
  for (let i = pathSegments.length - 1; i >= -1; i--) {
    let p: string
    if (i >= 0) {
      p = pathSegments[i]
      if (typeof p !== 'string' || p.length === 0) continue
    } else {
      // No absolute segment found — anchor against cwd.
      try { p = process.cwd() } catch { p = '' }
      if (p.length === 0) break
    }
    resolved = p + SEP + resolved
    if (isAbsolute(p)) { resolvedAbsolute = true; break }
  }
  resolved = normalizeString(resolved, !resolvedAbsolute)
  return resolvedAbsolute ? resolved : join(process.cwd(), resolved)
}

/** Directory name of a path. */
export function dirname(p: string): string {
  if (typeof p !== 'string') return ''
  const idx = p.lastIndexOf(SEP)
  return idx === -1 ? '.' : p.slice(0, idx)
}

/** Last portion of a path. */
export function basename(p: string): string {
  if (typeof p !== 'string') return ''
  const idx = p.lastIndexOf(SEP)
  return idx === -1 ? p : p.slice(idx + 1)
}

/** Extension of the last portion of a path. */
export function extname(p: string): string {
  if (typeof p !== 'string') return ''
  const idx = p.lastIndexOf('.')
  return idx === -1 || idx === 0 ? '' : p.slice(idx)
}

export const sep = SEP
export const delimiter = ';'

export default {
  join,
  resolve,
  dirname,
  basename,
  extname,
  sep,
  delimiter,
  isAbsolute,
  posix: { sep: '/', join: (...ps: string[]) => ps.filter(Boolean).join('/') },
  win32: { sep: '\\', join },
}
