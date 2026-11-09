/**
 * Minimal `process` shim for the sandboxed Electron renderer.
 *
 * The renderer runs with `contextIsolation: true`, `sandbox: true` and
 * `nodeIntegration: false`, so the Node `process` global is unavailable.
 * Some backend code bundled into the renderer (logger, config resolution)
 * accesses `process.cwd()`, `process.stderr.write`, etc. without a `typeof`
 * guard. This shim provides just enough surface to keep those code paths
 * from throwing — every method is a no-op or returns a safe default. No
 * real filesystem or process access is exposed.
 */
(function () {
  if (typeof globalThis.process !== 'undefined') return

  const noop = function () {}
  const writeNoop = function () { return true }

  globalThis.process = {
    // Environment — safe empty default; no real env vars are exposed.
    env: {},
    // cwd — renderer has no meaningful working directory.
    cwd: function () { return '/' },
    // nextTick — schedule on the microtask/macrotask boundary.
    nextTick: typeof setImmediate !== 'undefined' ? setImmediate : setTimeout,
    // browser — signals we're in a browser-like context.
    browser: true,
    // version / versions — safe defaults.
    version: '',
    versions: {},
    // stderr / stdout — no-op writes so logger code doesn't throw.
    stderr: { write: writeNoop, fd: 2, isTTY: false },
    stdout: { write: writeNoop, fd: 1, isTTY: false },
    stdin: { fd: 0, isTTY: false },
    // exit — no-op in the renderer (the real process is in main).
    exit: noop,
    // platform / arch — harmless defaults.
    platform: 'win32',
    arch: 'x64',
    // argv / pid / ppid — harmless defaults.
    argv: [],
    pid: 0,
    ppid: 0,
    // title — harmless default.
    title: 'renderer',
    // umask / uptime / hrtime — harmless defaults.
    umask: noop,
    uptime: function () { return 0 },
    hrtime: function () { return [0, 0] },
    // eslint-disable-next-line no-undefined
    undefined: undefined,
  } as any
})()
