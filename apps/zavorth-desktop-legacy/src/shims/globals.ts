/**
 * src/shims/globals.ts
 *
 * Define os globais do Node.js que não existem no renderer do Electron
 * (sandboxed: `contextIsolation: true`, `sandbox: true`,
 * `nodeIntegration: false`) mas são acessados por código de backend
 * bundleado no renderer (logger, config, Zod, etc.) sem guarda de
 * ambiente.
 *
 * Este módulo deve ser importado no ponto de entrada do renderer (ex.:
 * `src/main.tsx`) ANTES de qualquer outro código da aplicação, para que
 * `globalThis.process`, `globalThis.Buffer` etc. existam quando o
 * restante do bundle for executado.
 *
 * Os shims são intencionalmente superficiais: implementam apenas a
 * superfície mínima necessária para não lançar exceções. Qualquer acesso
 * real a sistema de arquivos, processo ou rede continua indo pelo IPC via
 * `zavorthDesktop` (preload), que é a porta da frente correta do renderer.
 */

const noop = function () {}
const writeNoop = function () { return true }

/** Shima `globalThis.process` se ainda não existir. */
export function shimProcess(): void {
  if (typeof globalThis.process !== 'undefined') return

  globalThis.process = ({
    ...noop,
    env: {},
    cwd: function () { return '/' },
    nextTick: typeof setImmediate !== 'undefined' ? setImmediate : setTimeout,
    browser: true,
    version: '',
    versions: {} as any,
    stderr: { write: writeNoop, fd: 2, isTTY: false } as any,
    stdout: { write: writeNoop, fd: 1, isTTY: false } as any,
    stdin: { fd: 0, isTTY: false } as any,
    exit: noop,
    platform: 'win32',
    arch: 'x64',
    argv: [],
    pid: 0,
    ppid: 0,
    title: 'renderer',
    umask: noop,
    uptime: function () { return 0 },
    hrtime: function () { return [0, 0] },
    // eslint-disable-next-line no-undefined
    undefined: undefined,
  } as any)
}

/** Shima `globalThis.Buffer` se ainda não existir. */
export function shimBuffer(): void {
  if (typeof globalThis.Buffer !== 'undefined') return

  const _Uint8Array = globalThis.Uint8Array

  function BufferFrom(data?: string | Uint8Array | number[], encoding?: string): Uint8Array {
    if (data === undefined || data === null) return new _Uint8Array(0)

    if (typeof data === 'string') {
      const enc = encoding || 'utf8'
      if (enc === 'utf8' || enc === 'utf-8') {
        const bytes: number[] = []
        for (let i = 0; i < data.length; i++) {
          let c = data.charCodeAt(i)
          if (c < 0x80) {
            bytes.push(c)
          } else if (c < 0x800) {
            bytes.push(0xC0 | (c >> 6), 0x80 | (c & 0x3F))
          } else if (c < 0xD800 || c >= 0xE000) {
            bytes.push(0xE0 | (c >> 12), 0x80 | ((c >> 6) & 0x3F), 0x80 | (c & 0x3F))
          } else {
            i++
            c = 0x10000 + (((c & 0x3FF) << 10) | (data.charCodeAt(i) & 0x3FF))
            bytes.push(
              0xF0 | (c >> 18),
              0x80 | ((c >> 12) & 0x3F),
              0x80 | ((c >> 6) & 0x3F),
              0x80 | (c & 0x3F)
            )
          }
        }
        return new _Uint8Array(bytes)
      }
      // latin1 / ascii fallback
      const bytes2: number[] = []
      for (let j = 0; j < data.length; j++) {
        bytes2.push(data.charCodeAt(j) & 0xFF)
      }
      return new _Uint8Array(bytes2)
    }

    if (Array.isArray(data)) return new _Uint8Array(data)
    if (data instanceof _Uint8Array) return new _Uint8Array(data as Uint8Array)
    return new _Uint8Array(0)
  }

  BufferFrom.alloc = function (size: number): Uint8Array {
    return new _Uint8Array(size)
  }
  BufferFrom.allocUnsafe = function (size: number): Uint8Array {
    return new _Uint8Array(size)
  }
  BufferFrom.byteLength = function (str?: string): number {
    return str ? str.length : 0
  }
  BufferFrom.isBuffer = function (obj: unknown): boolean {
    return obj instanceof _Uint8Array
  }

  globalThis.Buffer = BufferFrom as any
}

/** Aplica todos os shims de globals do Node para o renderer. */
export function shimNodeGlobals(): void {
  shimProcess()
  shimBuffer()
}

// Executa imediatamente ao ser importado, para que os globals existam
// antes de qualquer outro módulo do bundle ser avaliado.
shimNodeGlobals()
