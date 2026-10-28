/**
 * renderer-shims.js
 *
 * Shim de globais do Node.js para o renderer do Electron (sandboxado:
 * contextIsolation + sandbox + nodeIntegration=false).
 *
 * Injetado como <script> não-module ANTES do bundle do renderer, garantindo
 * que globalThis.process, globalThis.Buffer e globalThis.require existam
 * quando qualquer módulo ES for avaliado.
 *
 * O Rolldown transforma `import path from 'node:path'` em
 * `__importDefault(require('node:path'))`. Como o renderer é sandboxado e
 * não tem `require`, definimos um `globalThis.require` mínimo que retorna
 * shims puros de JS para os built-ins que o código do desktop usa.
 *
 * Isso resolve definitivamente:
 *   · ReferenceError: process is not defined
 *   · ReferenceError: Buffer is not defined
 *   · TypeError: R.default.join is not a function (path.join via require)
 */

(function () {
  // ── globalThis.process ──────────────────────────────────────────────
  if (typeof globalThis.process === 'undefined') {
    var noop = function () {}
    var writeNoop = function () { return true }
    globalThis.process = {
      env: {},
      cwd: function () { return '/' },
      nextTick: typeof setImmediate !== 'undefined' ? setImmediate : setTimeout,
      browser: true,
      version: '',
      versions: {},
      stderr: { write: writeNoop, fd: 2, isTTY: false },
      stdout: { write: writeNoop, fd: 1, isTTY: false },
      stdin: { fd: 0, isTTY: false },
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
      undefined: undefined,
    }
  }

  // ── globalThis.Buffer ───────────────────────────────────────────────
  if (typeof globalThis.Buffer === 'undefined') {
    var _Uint8Array = globalThis.Uint8Array
    function BufferFrom(data, encoding) {
      if (data === undefined || data === null) return new _Uint8Array(0)
      if (typeof data === 'string') {
        var enc = encoding || 'utf8'
        if (enc === 'utf8' || enc === 'utf-8') {
          var bytes = []
          for (var i = 0; i < data.length; i++) {
            var cc = data.charCodeAt(i)
            if (cc < 0x80) { bytes.push(cc) }
            else if (cc < 0x800) { bytes.push(0xC0 | (cc >> 6), 0x80 | (cc & 0x3F)) }
            else if (cc < 0xD800 || cc >= 0xE000) { bytes.push(0xE0 | (cc >> 12), 0x80 | ((cc >> 6) & 0x3F), 0x80 | (cc & 0x3F)) }
            else { i++; cc = 0x10000 + (((cc & 0x3FF) << 10) | (data.charCodeAt(i) & 0x3FF)); bytes.push(0xF0 | (cc >> 18), 0x80 | ((cc >> 12) & 0x3F), 0x80 | ((cc >> 6) & 0x3F), 0x80 | (cc & 0x3F)) }
          }
          return new _Uint8Array(bytes)
        }
        var bytes2 = []
        for (var j = 0; j < data.length; j++) { bytes2.push(data.charCodeAt(j) & 0xFF) }
        return new _Uint8Array(bytes2)
      }
      if (Array.isArray(data)) return new _Uint8Array(data)
      if (data instanceof _Uint8Array) return new _Uint8Array(data)
      return new _Uint8Array(0)
    }
    BufferFrom.alloc = function (size) { return new _Uint8Array(size) }
    BufferFrom.allocUnsafe = function (size) { return new _Uint8Array(size) }
    BufferFrom.byteLength = function (str) { return str ? str.length : 0 }
    BufferFrom.isBuffer = function (obj) { return obj instanceof _Uint8Array }
    BufferFrom.from = BufferFrom
    globalThis.Buffer = BufferFrom
  }

  // ── globalThis.require para built-ins do Node ───────────────────────
  if (typeof globalThis.require === 'undefined') {
    // Shims CommonJS envolvidos em IIFE que criam module.exports local.
    var shims_path = (function () {
      var module = { exports: {} }
      var exports = module.exports
      var SEP = '\\'
      function isAbsolute(p) {
        if (typeof p !== 'string') return false
        return /^[A-Za-z]:[\\/]/.test(p) || p.startsWith('\\\\')
      }
      function normalizeString(p, allowAboveRoot) {
        var parts = p.split(SEP)
        var out = []
        for (var _i = 0; _i < parts.length; _i++) {
          var part = parts[_i]
          if (part === '' || part === '.') continue
          if (part === '..') {
            if (!allowAboveRoot && out.length === 0) continue
            if (out.length > 0 && out[out.length - 1] !== '..') { out.pop(); continue }
          }
          out.push(part)
        }
        return out.join(SEP)
      }
      function join() {
        var paths = []
        for (var _a = 0; _a < arguments.length; _a++) {
          paths[_a] = arguments[_a]
        }
        var joined = ''
        for (var _b = 0; _b < paths.length; _b++) {
          var p = paths[_b]
          if (typeof p !== 'string') continue
          if (p.length === 0) continue
          if (joined.length > 0 && !joined.endsWith(SEP)) joined += SEP
          joined += p
        }
        return joined || '.'
      }
      function resolve() {
        var pathSegments = []
        for (var _c = 0; _c < arguments.length; _c++) {
          pathSegments[_c] = arguments[_c]
        }
        var resolved = ''
        var resolvedAbsolute = false
        for (var i = pathSegments.length - 1; i >= -1; i--) {
          var p = void 0
          if (i >= 0) {
            p = pathSegments[i]
            if (typeof p !== 'string' || p.length === 0) continue
          } else {
            try { p = process.cwd() } catch { p = '' }
            if (p.length === 0) break
          }
          resolved = p + SEP + resolved
          if (isAbsolute(p)) { resolvedAbsolute = true; break }
        }
        resolved = normalizeString(resolved, !resolvedAbsolute)
        return resolvedAbsolute ? resolved : join(process.cwd(), resolved)
      }
      function dirname(p) {
        if (typeof p !== 'string') return ''
        var idx = p.lastIndexOf(SEP)
        return idx === -1 ? '.' : p.slice(0, idx)
      }
      function basename(p) {
        if (typeof p !== 'string') return ''
        var idx = p.lastIndexOf(SEP)
        return idx === -1 ? p : p.slice(idx + 1)
      }
      function extname(p) {
        if (typeof p !== 'string') return ''
        var idx = p.lastIndexOf('.')
        return idx === -1 || idx === 0 ? '' : p.slice(idx)
      }
      module.exports = {
        join: join,
        resolve: resolve,
        dirname: dirname,
        basename: basename,
        extname: extname,
        sep: SEP,
        delimiter: ';',
        isAbsolute: isAbsolute,
        posix: {
          sep: '/',
          join: function () {
            var ps = []
            for (var _i = 0; _i < arguments.length; _i++) {
              ps[_i] = arguments[_i]
            }
            return ps.filter(Boolean).join('/')
          },
          resolve: function () {
            var ps = []
            for (var _i = 0; _i < arguments.length; _i++) {
              ps[_i] = arguments[_i]
            }
            return ps.filter(Boolean).join('/')
          },
        },
        win32: {
          sep: '\\',
          join: join,
          resolve: resolve,
        },
      }
      return module.exports
    })()
    var shims_fs = (function () {
      var module = { exports: {} }
      var exports = module.exports
      var noop = function () {}
      var writeNoop = function () { return true }
      var emptyString = ''
      var emptyStats = {
        isFile: function () { return false },
        isDirectory: function () { return false },
        isBlockDevice: function () { return false },
        isCharacterDevice: function () { return false },
        isSymbolicLink: function () { return false },
        isFIFO: function () { return false },
        isSocket: function () { return false },
        dev: 0, ino: 0, mode: 0, nlink: 0, uid: 0, gid: 0, rdev: 0,
        size: 0, blksize: 0, blocks: 0,
        atimeMs: 0, mtimeMs: 0, ctimeMs: 0, birthtimeMs: 0,
        atime: new Date(0), mtime: new Date(0), ctime: new Date(0), birthtime: new Date(0),
      }
      function existsSync() { return false }
      function readFileSync() { return emptyString }
      function mkdirSync() { /* no-op */ }
      function readdirSync() { return [] }
      function renameSync() { /* no-op */ }
      function unlinkSync() { /* no-op */ }
      function statSync() { return emptyStats }
      function writeFileSync() { /* no-op */ }
      module.exports = {
        existsSync: existsSync,
        readFileSync: readFileSync,
        mkdirSync: mkdirSync,
        readdirSync: readdirSync,
        renameSync: renameSync,
        unlinkSync: unlinkSync,
        statSync: statSync,
        writeFileSync: writeFileSync,
        constants: {},
      }
      return module.exports
    })()
    globalThis.require = function (id) {
      if (id === 'node:path' || id === 'path') return shims_path
      if (id === 'node:fs' || id === 'fs') return shims_fs
      throw new Error('require not available for: ' + id)
    }
  }
})()
