/**
 * Shim síncrono de `node:process` para o renderer do Electron (sandboxado:
 * contextIsolation + sandbox + nodeIntegration=false).
 *
 * O Rolldown substitui built-ins do Node por `{}` em tempo de build no renderer,
 * então qualquer dependência que acesse `process.env`, `process.nextTick`,
 * `process.cwd()`, etc., recebe `{}` e quebra com `X is not a function`.
 *
 * Este shim expõe uma superfície mínima o suficiente para que dependências
 * (ex.: Zod, logger, React em dev) não quebrem. Não expõe nada de sensível.
 */

const noop = function () {}
const writeNoop = function () { return true }

export const env = {}
export const version = ''
export const versions = {}
export const browser = true
export const platform = 'win32'
export const arch = 'x64'
export const argv = []
export const pid = 0
export const ppid = 0
export const title = 'renderer'
export const umask = noop
export const uptime = function () { return 0 }
export const hrtime = function () { return [0, 0] }
export const nextTick = typeof setImmediate !== 'undefined' ? setImmediate : setTimeout
export const cwd = function () { return '/' }
export const exit = noop
export const stderr = { write: writeNoop, fd: 2, isTTY: false }
export const stdout = { write: writeNoop, fd: 1, isTTY: false }
export const stdin = { fd: 0, isTTY: false }
export const arch = 'x64'

export default {
  env,
  version,
  versions,
  browser,
  platform,
  arch,
  argv,
  pid,
  ppid,
  title,
  umask,
  uptime,
  hrtime,
  nextTick,
  cwd,
  exit,
  stderr,
  stdout,
  stdin,
}
