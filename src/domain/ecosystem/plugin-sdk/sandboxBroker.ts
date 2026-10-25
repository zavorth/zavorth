/**
 * Zavorth Plugin SDK - Sandbox Broker.
 * Third-party plugin code runs in a worker thread where every privileged
 * surface (fs, network, exec, spawn) is intercepted and relayed to this
 * thread over IPC. The cooperative PluginSandbox is the decision point
 * inside the broker: each call is checked per invocation, denials are
 * recorded as receipts, and repeated violations quarantine the plugin
 * without affecting its neighbors. Sync variants and unsupported surfaces
 * are denied at the call site with a receipt. Documented overhead budget:
 * a brokered round-trip averages under 50ms locally (asserted by tests).
 */

import fs from 'node:fs';
import path from 'node:path';
import { Worker } from 'node:worker_threads';

import { logger } from '../../../logger.js';
import { PluginSandbox } from './sandbox.js';
import type { PluginManifest } from './manifest.js';

export type BrokerDenyReceipt = {
  id: string;
  pluginId: string;
  op: string;
  detail: string;
  decision: 'deny' | 'quarantine';
  at: string;
};

export type BrokerPluginStats = {
  allowedCalls: number;
  deniedCalls: number;
  violations: number;
  avgMs: number;
  maxMs: number;
};

export type BrokerStartOptions = {
  pluginId: string;
  entryPath: string;
  manifest: PluginManifest;
  rootDir?: string;
};

export type BrokerActivateOptions = {
  pluginId: string;
  exportCandidates: string[];
  /** Real registration context living on this thread; calls arrive as ctxcall messages. */
  ctx: Record<string, unknown>;
  config: Record<string, unknown>;
  workspacePath: string;
};

export type BrokerActivationKind = 'registered' | 'moduledef' | 'handler';

export type BrokerActivationResult = {
  exportName: string | null;
  kind: BrokerActivationKind;
  /** Ref of the plugin-owned function to use as capability/module handler, when kind is not `registered`. */
  handlerRef: string | null;
};

type WorkerToMain =
  | { k: 'loaded'; ok: boolean; error?: string; hooks: boolean; hooksError?: string | null }
  | { k: 'result'; id: number; ok: boolean; value?: unknown; error?: { message: string } }
  | { k: 'bcall'; id: number; op: string; args: Record<string, unknown> }
  | { k: 'notice'; op: string; detail: string }
  | { k: 'ctxcall'; id: number; method: string; args: unknown[] }
  | { k: 'plog'; level: 'debug' | 'info' | 'warn' | 'error'; message: string; meta?: unknown }
  | {
    k: 'activated';
    id: number;
    ok: boolean;
    error?: string;
    exportName?: string | null;
    kind?: BrokerActivationKind;
    handlerRef?: string | null;
  };

type MainToWorker =
  | { k: 'bres'; id: number; ok: boolean; value?: unknown; error?: { message: string } }
  | { k: 'invoke'; id: number; fn: string; args: unknown[] }
  | {
    k: 'activate';
    id: number;
    exportCandidates: string[];
    config: Record<string, unknown>;
    workspacePath: string;
  }
  | { k: 'ctxres'; id: number; ok: boolean; value?: unknown; error?: { message: string } }
  | { k: 'shutdown' };

type BrokerActivationState = {
  id: number;
  ctx: Record<string, unknown>;
  resolve: (result: BrokerActivationResult) => void;
  reject: (error: Error) => void;
};

type BrokerRecord = {
  pluginId: string;
  worker: Worker;
  sandbox: PluginSandbox;
  status: 'starting' | 'active' | 'quarantined' | 'stopped';
  pending: Map<number, { resolve: (value: unknown) => void; reject: (error: Error) => void }>;
  seq: number;
  activateSeq: number;
  loaded?: { resolve: () => void; reject: (error: Error) => void };
  allowedCalls: number;
  deniedCalls: number;
  violations: number;
  totalMs: number;
  maxMs: number;
};

const START_TIMEOUT_MS = 15_000;
const INVOKE_TIMEOUT_MS = 15_000;
const DEFAULT_QUARANTINE_THRESHOLD = 3;
const QUARANTINE_GRACE_MS = 500;
const OVERHEAD_BUDGET_AVG_MS = 50;

const DENIAL_PATTERNS = [/denied permission/i, /escapes plugin root/i, /blocked by Egress policy/i];

const WORKER_SOURCE = `
'use strict';
const { parentPort, workerData } = require('node:worker_threads');
const Module = require('node:module');
const { pathToFileURL } = require('node:url');

let seq = 1;
const pending = new Map();

function post(message) { parentPort.postMessage(message); }
function broker(op, args) {
  const id = seq++;
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject });
    post({ k: 'bcall', id: id, op: op, args: args || {} });
  });
}
function notice(op, detail) { post({ k: 'notice', op: op, detail: String(detail || '') }); }
function denyError(op, detail) {
  const err = new Error('[Broker] ' + op + ' denied in sandboxed plugin: ' + detail);
  err.code = 'EBROKERDENY';
  return err;
}
function denyFn(op, surface) {
  return function () {
    notice(op, surface + ' is not available through the broker');
    throw denyError(op, surface);
  };
}
globalThis.__zvBroker = broker;
globalThis.__zvNotice = notice;

// Registration bridge: the worker owns plugin functions; the main thread owns
// the real registration context. Function values travel as refs, plain data
// travels structured-cloned, and privileged surfaces stay on the broker path.
let refSeq = 1;
const refStore = new Map();
let ctxSeq = 1;
const pendingCtx = new Map();
const ctxPromises = [];
let ctxCallsMade = false;
let workerConfig = {};
let workerWorkspace = '';

function encodeValue(value, seen) {
  if (typeof value === 'function') {
    const ref = 'f-' + refSeq++;
    refStore.set(ref, value);
    return { __zvRef: ref };
  }
  if (value === null || typeof value !== 'object') return value;
  if (seen.has(value)) return value;
  seen.add(value);
  if (Array.isArray(value)) {
    return value.map(function (item) { return encodeValue(item, seen); });
  }
  if (value instanceof Uint8Array) return { __zvBytes: Array.from(value) };
  const out = {};
  for (const key of Object.keys(value)) {
    out[key] = encodeValue(value[key], seen);
  }
  seen.delete(value);
  return out;
}

function ctxcall(method, args) {
  const id = ctxSeq++;
  const promise = new Promise(function (resolve, reject) {
    pendingCtx.set(id, { resolve: resolve, reject: reject });
  });
  ctxPromises.push(promise);
  post({ k: 'ctxcall', id: id, method: method, args: encodeValue(args, new Set()) });
  return promise;
}

const sandboxShim = {
  readFile: function (target, encoding) {
    return broker('fs.read', { target: String(target), encoding: encoding || 'utf8' });
  },
  writeFile: function (target, content) {
    const payload = typeof content === 'string' ? content : content instanceof Uint8Array ? Array.from(content) : String(content);
    return broker('fs.write', { target: String(target), content: payload });
  },
  exec: function (command, argv, options) {
    return broker('proc.exec', {
      command: String(command),
      argv: (argv || []).map(String),
      timeoutMs: options && typeof options.timeoutMs === 'number' ? options.timeoutMs : undefined,
    });
  },
  assertWebSocket: function (url) {
    return broker('net.websocket', { url: String(url) });
  },
};

function makeLogger() {
  const emit = function (level) {
    return function (message, meta) {
      try {
        post({ k: 'plog', level: level, message: String(message), meta: meta === undefined ? null : encodeValue(meta, new Set()) });
      } catch (_err) {
        post({ k: 'plog', level: level, message: String(message) + ' [unserializable meta]', meta: null });
      }
    };
  };
  return { debug: emit('debug'), info: emit('info'), warn: emit('warn'), error: emit('error') };
}

function makeCtx() {
  return new Proxy({}, {
    get: function (_target, prop) {
      if (prop === 'sandbox') return sandboxShim;
      if (prop === 'getConfig') return function () { return workerConfig; };
      if (prop === 'getWorkspacePath') return function () { return workerWorkspace; };
      if (prop === 'getLogger') return function () { return makeLogger(); };
      if (typeof prop === 'symbol') return undefined;
      return function () {
        ctxCallsMade = true;
        return ctxcall(String(prop), Array.prototype.slice.call(arguments));
      };
    },
  });
}

const fsAsync = {
  readFile: function (target, options, callback) {
    const cb = typeof options === 'function' ? options : callback;
    const wantBuffer = !(typeof options === 'string' || (options && typeof options === 'object' && typeof options.encoding === 'string'));
    const encoding = typeof options === 'string' ? options : options && typeof options === 'object' && typeof options.encoding === 'string' ? options.encoding : null;
    const promise = broker('fs.read', { target: String(target), encoding: encoding }).then(function (raw) {
      return wantBuffer ? Buffer.from(String(raw), 'base64') : raw;
    });
    if (typeof cb === 'function') {
      promise.then(function (data) { cb(null, data); }, function (err) { cb(err); });
      return undefined;
    }
    return promise;
  },
  writeFile: function (target, data, options, callback) {
    const cb = typeof options === 'function' ? options : callback;
    const payload = typeof data === 'string' ? data : data instanceof Uint8Array ? Array.from(data) : String(data);
    const promise = broker('fs.write', { target: String(target), content: payload }).then(function () { return undefined; });
    if (typeof cb === 'function') {
      promise.then(function () { cb(null); }, function (err) { cb(err); });
      return undefined;
    }
    return promise;
  },
  promises: {
    readFile: function (target, options) {
      const encoding = typeof options === 'string' ? options : options && typeof options === 'object' && typeof options.encoding === 'string' ? options.encoding : null;
      const wantBuffer = encoding === null;
      return broker('fs.read', { target: String(target), encoding: encoding }).then(function (raw) {
        return wantBuffer ? Buffer.from(String(raw), 'base64') : raw;
      });
    },
    writeFile: function (target, data) {
      const payload = typeof data === 'string' ? data : data instanceof Uint8Array ? Array.from(data) : String(data);
      return broker('fs.write', { target: String(target), content: payload }).then(function () { return undefined; });
    },
  },
  constants: {},
};
function fsShim() {
  return new Proxy(fsAsync, {
    get: function (target, prop) {
      if (prop in target) return target[prop];
      if (typeof prop === 'string') return denyFn('fs.read', 'fs.' + prop);
      return undefined;
    },
  });
}

function normalizeExecArgs(file, args, options, callback) {
  let cb = callback;
  let opts = options;
  let argv = args;
  if (typeof args === 'function') { cb = args; argv = []; opts = {}; }
  else if (typeof options === 'function') { cb = options; opts = {}; }
  if (!Array.isArray(argv)) argv = [];
  if (!opts || typeof opts !== 'object') opts = {};
  return { cb: cb, argv: argv, opts: opts };
}
function execFileShim(file, args, options, callback) {
  const norm = normalizeExecArgs(file, args, options, callback);
  const promise = broker('proc.exec', {
    command: String(file),
    argv: norm.argv.map(function (value) { return String(value); }),
    timeoutMs: typeof norm.opts.timeout === 'number' ? norm.opts.timeout : undefined,
  }).then(function (result) {
    const record = result && typeof result === 'object' ? result : {};
    if (typeof record.code === 'number' && record.code !== 0) {
      const err = new Error('Command failed: ' + String(file) + ' (' + record.code + ')');
      err.code = record.code;
      err.stdout = String(record.stdout || '');
      err.stderr = String(record.stderr || '');
      throw err;
    }
    return { stdout: String(record.stdout || ''), stderr: String(record.stderr || ''), code: typeof record.code === 'number' ? record.code : 0 };
  });
  if (typeof norm.cb === 'function') {
    promise.then(
      function (out) { norm.cb(null, out.stdout, out.stderr); },
      function (err) { norm.cb(err, err && err.stdout ? err.stdout : '', err && err.stderr ? err.stderr : ''); },
    );
    return undefined;
  }
  return promise.then(function (out) { return out; });
}
const cpAsync = {
  execFile: execFileShim,
  exec: denyFn('proc.exec', 'child_process.exec (shell strings)'),
  spawn: denyFn('proc.exec', 'child_process.spawn'),
  fork: denyFn('proc.exec', 'child_process.fork'),
  execSync: denyFn('proc.exec', 'child_process.execSync'),
  spawnSync: denyFn('proc.exec', 'child_process.spawnSync'),
};
function cpShim() {
  return new Proxy(cpAsync, {
    get: function (target, prop) {
      if (prop in target) return target[prop];
      if (typeof prop === 'string') return denyFn('proc.exec', 'child_process.' + prop);
      return undefined;
    },
  });
}

const origWorkerThreads = require('node:worker_threads');
function workerThreadsShim() {
  return new Proxy(origWorkerThreads, {
    get: function (target, prop) {
      if (prop === 'Worker') {
        return class DeniedWorker {
          constructor() {
            notice('proc.exec', 'nested worker_threads.Worker construction');
            throw denyError('proc.exec', 'worker_threads.Worker');
          }
        };
      }
      return target[prop];
    },
  });
}

const denyModules = {
  net: 'net.fetch',
  http: 'net.fetch',
  https: 'net.fetch',
  http2: 'net.fetch',
  tls: 'net.fetch',
  dgram: 'net.fetch',
  dns: 'net.fetch',
  cluster: 'proc.exec',
  inspector: 'proc.exec',
};
function denyModuleShim(name, op) {
  return new Proxy({}, {
    get: function (target, prop) {
      if (typeof prop === 'string' && prop !== 'then') return denyFn(op, name + '.' + prop);
      return undefined;
    },
  });
}

const PRIV_CJS = {};
function normalizeSpecifier(specifier) {
  return specifier.slice(0, 5) === 'node:' ? specifier.slice(5) : specifier;
}
for (const name of ['fs', 'fs/promises', 'child_process', 'worker_threads']) {
  PRIV_CJS[name] = true;
}
for (const name of Object.keys(denyModules)) PRIV_CJS[name] = true;

const origLoad = Module._load;
Module._load = function (request) {
  const name = normalizeSpecifier(String(request));
  if (name === 'fs') return fsShim();
  if (name === 'fs/promises') return fsAsync.promises;
  if (name === 'child_process') return cpShim();
  if (name === 'worker_threads') return workerThreadsShim();
  if (name in denyModules) return denyModuleShim(name, denyModules[name]);
  return origLoad.apply(this, arguments);
};

const FS_SHIM_SRC =
  'const b = globalThis.__zvBroker;' +
  'export function readFile(target, options) {' +
  ' const encoding = typeof options === \\'string\\' ? options : options && typeof options === \\'object\\' && typeof options.encoding === \\'string\\' ? options.encoding : null;' +
  ' return b(\\'fs.read\\', { target: String(target), encoding: encoding }).then(function (raw) { return encoding === null ? Buffer.from(String(raw), \\'base64\\') : raw; });' +
  '}' +
  'export function writeFile(target, data) {' +
  ' const payload = typeof data === \\'string\\' ? data : data instanceof Uint8Array ? Array.from(data) : String(data);' +
  ' return b(\\'fs.write\\', { target: String(target), content: payload });' +
  '}' +
  'export default { readFile: readFile, writeFile: writeFile };';
const FS_PROMISES_SHIM_SRC =
  'const b = globalThis.__zvBroker;' +
  'const readFile = function (target, options) {' +
  ' const encoding = typeof options === \\'string\\' ? options : options && typeof options === \\'object\\' && typeof options.encoding === \\'string\\' ? options.encoding : null;' +
  ' return b(\\'fs.read\\', { target: String(target), encoding: encoding }).then(function (raw) { return encoding === null ? Buffer.from(String(raw), \\'base64\\') : raw; });' +
  '};' +
  'const writeFile = function (target, data) {' +
  ' const payload = typeof data === \\'string\\' ? data : data instanceof Uint8Array ? Array.from(data) : String(data);' +
  ' return b(\\'fs.write\\', { target: String(target), content: payload });' +
  '};' +
  'export { readFile, writeFile };' +
  'export default { readFile: readFile, writeFile: writeFile };';
const CP_SHIM_SRC =
  'const b = globalThis.__zvBroker; const n = globalThis.__zvNotice;' +
  'function denied(surface) { n(\\'proc.exec\\', surface); const e = new Error(\\'[Broker] proc.exec denied in sandboxed plugin: \\' + surface); e.code = \\'EBROKERDENY\\'; throw e; }' +
  'export function execFile(file, args, options, callback) {' +
  ' let cb = callback; let argv = args; let opts = options;' +
  ' if (typeof args === \\'function\\') { cb = args; argv = []; opts = {}; }' +
  ' else if (typeof options === \\'function\\') { cb = options; opts = {}; }' +
  ' if (!Array.isArray(argv)) argv = [];' +
  ' if (!opts || typeof opts !== \\'object\\') opts = {};' +
  ' const promise = b(\\'proc.exec\\', { command: String(file), argv: argv.map(String), timeoutMs: typeof opts.timeout === \\'number\\' ? opts.timeout : undefined }).then(function (record) {' +
  '  if (typeof record.code === \\'number\\' && record.code !== 0) { const err = new Error(\\'Command failed: \\' + record.code); err.code = record.code; err.stdout = String(record.stdout || \\'\\'); err.stderr = String(record.stderr || \\'\\'); throw err; }' +
  '  return { stdout: String(record.stdout || \\'\\'), stderr: String(record.stderr || \\'\\'), code: typeof record.code === \\'number\\' ? record.code : 0 };' +
  ' });' +
  ' if (typeof cb === \\'function\\') { promise.then(function (out) { cb(null, out.stdout, out.stderr); }, function (err) { cb(err, err && err.stdout ? err.stdout : \\'\\', err && err.stderr ? err.stderr : \\'\\'); }); return undefined; }' +
  ' return promise;' +
  '}' +
  'export function exec() { return denied(\\'child_process.exec (shell strings)\\'); }' + // platform-footgun: ok (shim source string, not a child_process call)
  'export function spawn() { return denied(\\'child_process.spawn\\'); }' +
  'export default { execFile: execFile, exec: exec, spawn: spawn };';
function denyShimSrc(name, op) {
  const message = '[Broker] ' + op + ' denied in sandboxed plugin: ';
  return [
    'const n = globalThis.__zvNotice;',
    'const surface = ' + JSON.stringify(name) + ';',
    'export default new Proxy({}, { get: function (t, p) {',
    ' if (typeof p === \\'string\\' && p !== \\'then\\') { n(' + JSON.stringify(op) + ', surface + \\'.\\' + p); const e = new Error(' + JSON.stringify(message) + ' + surface + \\'.\\' + p); e.code = \\'EBROKERDENY\\'; throw e; }',
    ' return undefined;',
    ' } });',
  ].join('\\n');
}
function toDataUrl(source) { return 'data:text/javascript,' + encodeURIComponent(source); }

const SHIM_URLS = {
  'fs': toDataUrl(FS_SHIM_SRC),
  'node:fs': toDataUrl(FS_SHIM_SRC),
  'fs/promises': toDataUrl(FS_PROMISES_SHIM_SRC),
  'node:fs/promises': toDataUrl(FS_PROMISES_SHIM_SRC),
  'child_process': toDataUrl(CP_SHIM_SRC),
  'node:child_process': toDataUrl(CP_SHIM_SRC),
};
for (const name of Object.keys(denyModules)) {
  const url = toDataUrl(denyShimSrc(name, denyModules[name]));
  SHIM_URLS[name] = url;
  SHIM_URLS['node:' + name] = url;
}

let hooksActive = false;
let hooksError = null;
if (typeof Module.register === 'function') {
  const hooksSrc =
    'const SHIMS = ' + JSON.stringify(SHIM_URLS) + ';' +
    'export async function resolve(specifier, context, nextResolve) {' +
    ' if (context.parentURL && context.parentURL.slice(0, 5) === \\'data:\\') return nextResolve(specifier, context);' +
    ' const shim = SHIMS[specifier];' +
    ' if (shim) return { url: shim, shortCircuit: true, format: \\'module\\' };' +
    ' return nextResolve(specifier, context);' +
    '};';
  try {
    Module.register(toDataUrl(hooksSrc));
    hooksActive = true;
  } catch (err) {
    hooksError = err && err.message ? err.message : String(err);
  }
}

const origFetch = typeof globalThis.fetch === 'function' ? globalThis.fetch : null;
if (origFetch) {
  globalThis.fetch = function (url, init) {
    const headers = {};
    if (init && init.headers) {
      if (typeof init.headers.forEach === 'function') {
        init.headers.forEach(function (value, key) { headers[key] = String(value); });
      } else if (typeof init.headers === 'object') {
        for (const key of Object.keys(init.headers)) headers[key] = String(init.headers[key]);
      }
    }
    const body = init && typeof init.body === 'string' ? init.body : null;
    return broker('net.fetch', {
      url: String(url),
      method: init && init.method ? String(init.method) : undefined,
      headers: headers,
      body: body,
    }).then(function (record) {
      return new Response(record.bodyText, {
        status: record.status,
        statusText: record.statusText,
        headers: record.headers,
      });
    });
  };
}
if (typeof globalThis.WebSocket === 'function') {
  globalThis.WebSocket = function DeniedWebSocket() {
    notice('net.websocket', 'WebSocket constructor');
    throw denyError('net.websocket', 'WebSocket');
  };
}

process.binding = function () {
  notice('proc.exec', 'process.binding');
  throw denyError('proc.exec', 'process.binding');
};
process.dlopen = function () {
  notice('proc.exec', 'process.dlopen');
  throw denyError('proc.exec', 'process.dlopen');
};

parentPort.on('message', function (message) {
  if (message && message.k === 'bres') {
    const entry = pending.get(message.id);
    if (!entry) return;
    pending.delete(message.id);
    if (message.ok) entry.resolve(message.value);
    else entry.reject(new Error(message.error ? message.error.message : 'broker call failed'));
    return;
  }
  if (message && message.k === 'ctxres') {
    const entry = pendingCtx.get(message.id);
    if (!entry) return;
    pendingCtx.delete(message.id);
    if (message.ok) entry.resolve(message.value);
    else entry.reject(new Error(message.error ? message.error.message : 'context call failed'));
    return;
  }
  if (message && message.k === 'invoke') {
    (async function () {
      try {
        const fn = refStore.get(message.fn)
          || (loadedModule && (loadedModule[message.fn] || (loadedModule.default && loadedModule.default[message.fn])));
        if (typeof fn !== 'function') {
          throw new Error('Plugin does not export function: ' + message.fn);
        }
        const value = await fn.apply(null, message.args || []);
        post({ k: 'result', id: message.id, ok: true, value: value === undefined ? null : value });
      } catch (err) {
        post({
          k: 'result',
          id: message.id,
          ok: false,
          error: { message: err && err.message ? err.message : String(err) },
        });
      }
    })();
    return;
  }
  if (message && message.k === 'activate') {
    (async function () {
      const activationId = message.id;
      try {
        workerConfig = message.config && typeof message.config === 'object' ? message.config : {};
        workerWorkspace = String(message.workspacePath || '');
        const candidates = (message.exportCandidates || []).filter(function (value) {
          return Boolean(value && String(value).trim());
        });
        let exportName = null;
        let exportValue = undefined;
        for (const candidate of candidates) {
          const value = loadedModule ? loadedModule[candidate] : undefined;
          if (value !== undefined) {
            exportName = candidate;
            exportValue = value;
            break;
          }
        }
        if (exportValue === undefined && candidates.length > 0) {
          throw new Error('entrypoint export not found (tried: ' + candidates.join(', ') + ')');
        }
        const makeRef = function (fn) {
          const ref = 'f-' + refSeq++;
          refStore.set(ref, fn);
          return ref;
        };
        const isModuleDefinition = function (value) {
          return Boolean(value && typeof value === 'object' && !Array.isArray(value) && typeof value.handler === 'function');
        };
        if (isModuleDefinition(exportValue)) {
          post({ k: 'activated', id: activationId, ok: true, exportName: exportName, kind: 'moduledef', handlerRef: makeRef(exportValue.handler) });
          return;
        }
        if (typeof exportValue !== 'function') {
          throw new Error('entrypoint export is not a function or module definition');
        }
        const fn = exportValue;
        const ctx = makeCtx();
        let kind = 'registered';
        let handlerRef = null;
        const isRegister = fn.name === 'register' || exportName === 'register';

        if (isRegister) {
          await fn(ctx);
        } else if (exportName === 'createZavorthModule' || fn.name === 'createZavorthModule' || fn.length === 0) {
          const produced = await fn();
          if (isModuleDefinition(produced)) {
            kind = 'moduledef';
            handlerRef = makeRef(produced.handler);
          } else if (typeof produced === 'function') {
            kind = 'handler';
            handlerRef = makeRef(produced);
          } else if (produced === undefined || produced === null) {
            if (!ctxCallsMade) {
              await fn(ctx);
            }
          } else {
            const again = await fn(ctx);
            if (isModuleDefinition(again)) {
              kind = 'moduledef';
              handlerRef = makeRef(again.handler);
            } else if (typeof again === 'function') {
              kind = 'handler';
              handlerRef = makeRef(again);
            } else if (!ctxCallsMade) {
              kind = 'handler';
              handlerRef = makeRef(fn);
            }
          }
        } else {
          const produced = await fn(ctx);
          if (isModuleDefinition(produced)) {
            kind = 'moduledef';
            handlerRef = makeRef(produced.handler);
          } else if (typeof produced === 'function') {
            kind = 'handler';
            handlerRef = makeRef(produced);
          } else if (!ctxCallsMade) {
            kind = 'handler';
            handlerRef = makeRef(fn);
          }
        }

        await Promise.allSettled(ctxPromises);
        post({ k: 'activated', id: activationId, ok: true, exportName: exportName, kind: kind, handlerRef: handlerRef });
      } catch (err) {
        await Promise.allSettled(ctxPromises);
        post({
          k: 'activated',
          id: activationId,
          ok: false,
          error: err && err.message ? err.message : String(err),
        });
      }
    })();
    return;
  }
  if (message && message.k === 'shutdown') {
    process.exit(0);
  }
});

let loadedModule = null;
(async function () {
  try {
    loadedModule = await import(pathToFileURL(workerData.entryPath).href);
    post({ k: 'loaded', ok: true, hooks: hooksActive, hooksError: hooksError });
  } catch (err) {
    post({
      k: 'loaded',
      ok: false,
      error: err && err.message ? err.message : String(err),
      hooks: hooksActive,
      hooksError: hooksError,
    });
  }
})();
`;

export class PluginSandboxBrokerService {
  private readonly records = new Map<string, BrokerRecord>();
  private readonly activations = new Map<string, BrokerActivationState>();
  private readonly receipts: BrokerDenyReceipt[] = [];
  private readonly receiptSeqByPlugin = new Map<string, number>();
  private readonly stateDir: string;
  private readonly quarantineThreshold: number;
  private disposed = false;

  constructor(options: { stateDir?: string; quarantineThreshold?: number } = {}) {
    const home = process.env.ZAVORTH_HOME || process.env.USERPROFILE || process.cwd();
    this.stateDir = options.stateDir || path.join(home, '.zavorth', 'state', 'plugin-sandbox');
    this.quarantineThreshold = options.quarantineThreshold ?? DEFAULT_QUARANTINE_THRESHOLD;
  }

  async start(options: BrokerStartOptions): Promise<void> {
    if (this.disposed) {
      throw new Error('[Broker] Service is disposed');
    }
    const existing = this.records.get(options.pluginId);
    if (existing && existing.status === 'quarantined') {
      throw new Error(`[Broker] Plugin "${options.pluginId}" is quarantined`);
    }
    if (existing && existing.status !== 'stopped') {
      throw new Error(`[Broker] Plugin "${options.pluginId}" is already running`);
    }

    const sandbox = new PluginSandbox(options.pluginId, options.manifest, options.rootDir ? { rootDir: options.rootDir } : {});
    const worker = new Worker(WORKER_SOURCE, {
      eval: true,
      workerData: { entryPath: options.entryPath, pluginId: options.pluginId },
    });

    const record: BrokerRecord = {
      pluginId: options.pluginId,
      worker,
      sandbox,
      status: 'starting',
      pending: new Map(),
      seq: 0,
      activateSeq: 0,
      allowedCalls: 0,
      deniedCalls: 0,
      violations: 0,
      totalMs: 0,
      maxMs: 0,
    };
    this.records.set(options.pluginId, record);

    const loadedPromise = new Promise<void>((resolve, reject) => {
      record.loaded = { resolve, reject };
    });

    worker.on('message', (raw: unknown) => {
      this.handleWorkerMessage(record, raw as WorkerToMain);
    });
    worker.on('error', (error: Error) => {
      logger.error(`[Broker] Worker error for "${record.pluginId}": ${error.message}`);
      if (record.status === 'starting' && record.loaded) {
        record.loaded.reject(error);
        record.loaded = undefined;
      }
      this.failActivation(record.pluginId, error);
      this.rejectPending(record, error);
    });
    worker.on('exit', (code: number) => {
      if (record.status === 'starting' && record.loaded) {
        record.loaded.reject(new Error(`[Broker] Worker exited before load (code ${code})`));
        record.loaded = undefined;
      } else if (record.status === 'active') {
        record.status = 'stopped';
        this.rejectPending(record, new Error('[Broker] Worker exited unexpectedly'));
      } else if (record.status === 'quarantined') {
        this.rejectPending(record, new Error(`[Broker] Plugin "${record.pluginId}" is quarantined`));
      }
      this.failActivation(record.pluginId, new Error(`[Broker] Worker exited (code ${code})`));
    });

    const timeout = setTimeout(() => {
      if (record.status === 'starting' && record.loaded) {
        record.loaded.reject(new Error(`[Broker] Plugin load timed out after ${START_TIMEOUT_MS}ms`));
        record.loaded = undefined;
        void worker.terminate();
      }
    }, START_TIMEOUT_MS);

    try {
      await loadedPromise;
      record.status = 'active';
      logger.info(`[Broker] Plugin "${record.pluginId}" loaded in sandbox worker`);
    } catch (error: unknown) {
      clearTimeout(timeout);
      this.records.delete(options.pluginId);
      void worker.terminate();
      throw error;
    }
    clearTimeout(timeout);
  }

  /**
   * Runs the plugin export against a context proxy living in the worker.
   * Registrations flow back as ctxcall messages against the real context.
   */
  async activate(options: BrokerActivateOptions): Promise<BrokerActivationResult> {
    const record = this.records.get(options.pluginId);
    if (!record) {
      throw new Error(`[Broker] Plugin "${options.pluginId}" is not running`);
    }
    if (record.status !== 'active') {
      throw new Error(`[Broker] Plugin "${options.pluginId}" is not active`);
    }
    if (this.activations.has(options.pluginId)) {
      throw new Error(`[Broker] Plugin "${options.pluginId}" activation already in progress`);
    }

    const id = ++record.activateSeq;
    return new Promise<BrokerActivationResult>((resolve, reject) => {
      this.activations.set(options.pluginId, { id, ctx: options.ctx, resolve, reject });
      record.worker.postMessage({
        k: 'activate',
        id,
        exportCandidates: options.exportCandidates,
        config: options.config,
        workspacePath: options.workspacePath,
      } satisfies MainToWorker);
    });
  }

  isRunning(pluginId: string): boolean {
    const record = this.records.get(pluginId);
    return Boolean(record && record.status !== 'stopped');
  }

  /** Stops one plugin worker (used before a fresh load/reload). */
  async stop(pluginId: string): Promise<void> {
    const record = this.records.get(pluginId);
    if (!record) return;
    record.status = 'stopped';
    this.failActivation(pluginId, new Error(`[Broker] Plugin "${pluginId}" stopped`));
    this.rejectPending(record, new Error(`[Broker] Plugin "${pluginId}" stopped`));
    await record.worker.terminate().catch(() => undefined);
    this.records.delete(pluginId);
  }

  async invoke<T = unknown>(pluginId: string, fn: string, args: unknown[] = []): Promise<T> {
    const record = this.records.get(pluginId);
    if (!record) {
      throw new Error(`[Broker] Plugin "${pluginId}" is not running`);
    }
    if (record.status === 'quarantined') {
      throw new Error(`[Broker] Plugin "${pluginId}" is quarantined`);
    }
    if (record.status !== 'active') {
      throw new Error(`[Broker] Plugin "${pluginId}" is not active`);
    }

    const id = ++record.seq;
    return new Promise<T>((resolve, reject) => {
      const timer = setTimeout(() => {
        record.pending.delete(id);
        reject(new Error(`[Broker] invoke("${fn}") timed out after ${INVOKE_TIMEOUT_MS}ms`));
      }, INVOKE_TIMEOUT_MS);
      record.pending.set(id, {
        resolve: (value) => {
          clearTimeout(timer);
          resolve(value as T);
        },
        reject: (error) => {
          clearTimeout(timer);
          reject(error);
        },
      });
      record.worker.postMessage({ k: 'invoke', id, fn, args } satisfies MainToWorker);
    });
  }

  getReceipts(pluginId?: string): BrokerDenyReceipt[] {
    return this.receipts.filter((receipt) => pluginId === undefined || receipt.pluginId === pluginId);
  }

  getStats(pluginId: string): BrokerPluginStats | undefined {
    const record = this.records.get(pluginId);
    if (!record) return undefined;
    return {
      allowedCalls: record.allowedCalls,
      deniedCalls: record.deniedCalls,
      violations: record.violations,
      avgMs: record.allowedCalls > 0 ? record.totalMs / record.allowedCalls : 0,
      maxMs: record.maxMs,
    };
  }

  isQuarantined(pluginId: string): boolean {
    return this.records.get(pluginId)?.status === 'quarantined';
  }

  async dispose(): Promise<void> {
    this.disposed = true;
    for (const pluginId of Array.from(this.activations.keys())) {
      this.failActivation(pluginId, new Error('[Broker] Service disposed'));
    }
    const stops: Array<Promise<unknown>> = [];
    for (const record of this.records.values()) {
      if (record.status === 'stopped') continue;
      record.status = 'stopped';
      this.rejectPending(record, new Error('[Broker] Service disposed'));
      stops.push(record.worker.terminate().catch(() => undefined));
    }
    await Promise.all(stops);
    this.records.clear();
  }

  private handleWorkerMessage(record: BrokerRecord, message: WorkerToMain): void {
    if (!message || typeof message !== 'object' || typeof message.k !== 'string') {
      return;
    }
    switch (message.k) {
      case 'loaded': {
        if (!record.loaded) return;
        if (message.ok) {
          if (!message.hooks) {
            logger.warn(
              `[Broker] ESM resolve hooks unavailable for "${record.pluginId}" (${message.hooksError || 'module.register failed'}); CommonJS interception remains active`,
            );
          }
          record.loaded.resolve();
        } else {
          record.loaded.reject(new Error(message.error || '[Broker] Plugin failed to load'));
        }
        record.loaded = undefined;
        return;
      }
      case 'result': {
        const entry = record.pending.get(message.id);
        if (!entry) return;
        record.pending.delete(message.id);
        if (message.ok) {
          entry.resolve(message.value);
        } else {
          entry.reject(new Error(message.error ? message.error.message : '[Broker] Plugin call failed'));
        }
        return;
      }
      case 'notice': {
        this.recordViolation(record, message.op, `worker-side surface: ${message.detail}`);
        this.maybeQuarantine(record, message.op, message.detail);
        return;
      }
      case 'ctxcall': {
        void this.handleCtxCall(record, message.id, message.method, message.args);
        return;
      }
      case 'plog': {
        const line = `[Broker:${record.pluginId}] ${message.message}`;
        if (message.level === 'debug') logger.debug(line);
        else if (message.level === 'info') logger.info(line);
        else if (message.level === 'warn') logger.warn(line);
        else logger.error(line);
        return;
      }
      case 'activated': {
        const state = this.activations.get(record.pluginId);
        if (!state || state.id !== message.id) return;
        this.activations.delete(record.pluginId);
        if (message.ok) {
          state.resolve({
            exportName: message.exportName ?? null,
            kind: message.kind ?? 'registered',
            handlerRef: message.handlerRef ?? null,
          });
        } else {
          state.reject(new Error(message.error || '[Broker] Plugin activation failed'));
        }
        return;
      }
      case 'bcall': {
        void this.handleBrokerCall(record, message.id, message.op, message.args);
        return;
      }
      default:
        return;
    }
  }

  private failActivation(pluginId: string, error: Error): void {
    const state = this.activations.get(pluginId);
    if (!state) return;
    this.activations.delete(pluginId);
    state.reject(error);
  }

  private async handleCtxCall(
    record: BrokerRecord,
    id: number,
    method: string,
    args: unknown[],
  ): Promise<void> {
    const respond = (ok: boolean, value?: unknown, error?: string): void => {
      try {
        record.worker.postMessage({
          k: 'ctxres',
          id,
          ok,
          value: ok ? (value ?? null) : undefined,
          error: ok ? undefined : { message: error || 'context call failed' },
        } satisfies MainToWorker);
      } catch (err: unknown) {
        const message = err instanceof Error ? err.message : String(err);
        try {
          record.worker.postMessage({ k: 'ctxres', id, ok: false, error: { message } } satisfies MainToWorker);
        } catch {
          /* worker already gone; activation rejects via exit handler */
        }
      }
    };

    const state = this.activations.get(record.pluginId);
    if (!state) {
      respond(false, undefined, 'no activation in progress');
      return;
    }
    try {
      const target = state.ctx[method];
      if (typeof target !== 'function') {
        throw new Error(`Registration context has no method: ${method}`);
      }
      const decoded = this.decodeRefs(record.pluginId, args);
      const value = await target.apply(state.ctx, decoded);
      respond(true, value);
    } catch (err: unknown) {
      respond(false, undefined, err instanceof Error ? err.message : String(err));
    }
  }

  private decodeRefs(pluginId: string, value: unknown): unknown {
    if (Array.isArray(value)) {
      return value.map((item) => this.decodeRefs(pluginId, item));
    }
    if (value && typeof value === 'object') {
      const reference = (value as { __zvRef?: unknown }).__zvRef;
      if (typeof reference === 'string') {
        return (...args: unknown[]) => this.invoke(pluginId, reference, args);
      }
      const bytes = (value as { __zvBytes?: unknown }).__zvBytes;
      if (Array.isArray(bytes)) {
        return Uint8Array.from(bytes as number[]);
      }
      if (ArrayBuffer.isView(value) && !(value instanceof DataView)) {
        return value;
      }
      const out: Record<string, unknown> = {};
      for (const [key, item] of Object.entries(value as Record<string, unknown>)) {
        out[key] = this.decodeRefs(pluginId, item);
      }
      return out;
    }
    return value;
  }

  private async handleBrokerCall(
    record: BrokerRecord,
    id: number,
    op: string,
    args: Record<string, unknown>,
  ): Promise<void> {
    if (record.status === 'quarantined') {
      this.respond(record, {
        k: 'bres',
        id,
        ok: false,
        error: { message: `[Broker] Plugin "${record.pluginId}" is quarantined` },
      });
      return;
    }
    const started = performance.now();
    try {
      const value = await this.executeOp(record.sandbox, op, args);
      const elapsed = performance.now() - started;
      record.allowedCalls++;
      record.totalMs += elapsed;
      record.maxMs = Math.max(record.maxMs, elapsed);
      if (record.allowedCalls === 1) {
        logger.info(`[Broker] First brokered call for "${record.pluginId}" (${op}) took ${elapsed.toFixed(1)}ms`);
      }
      this.respond(record, { k: 'bres', id, ok: true, value: value ?? null });
    } catch (error: unknown) {
      const err = error instanceof Error ? error : new Error(String(error));
      const violation = this.isViolation(err);
      if (violation) {
        this.recordViolation(record, op, err.message);
      } else {
        record.deniedCalls++;
      }
      this.respond(record, { k: 'bres', id, ok: false, error: { message: err.message } });
      if (violation) {
        this.maybeQuarantine(record, op, err.message);
      }
    }
  }

  private async executeOp(
    sandbox: PluginSandbox,
    op: string,
    args: Record<string, unknown>,
  ): Promise<unknown> {
    switch (op) {
      case 'fs.read': {
        const target = String(args.target ?? '');
        const encoding = args.encoding === null || args.encoding === undefined ? 'base64' : String(args.encoding);
        return sandbox.readFile(target, encoding as BufferEncoding);
      }
      case 'fs.write': {
        const target = String(args.target ?? '');
        let content: string | Uint8Array;
        if (typeof args.content === 'string') {
          content = args.content;
        } else if (Array.isArray(args.content)) {
          content = Uint8Array.from(args.content as number[]);
        } else {
          throw new Error('[Broker] fs.write content must be a string or bytes');
        }
        await sandbox.writeFile(target, content);
        return null;
      }
      case 'proc.exec': {
        const command = String(args.command ?? '');
        const argv = Array.isArray(args.argv) ? (args.argv as unknown[]).map((value) => String(value)) : [];
        const timeoutMs = typeof args.timeoutMs === 'number' ? args.timeoutMs : undefined;
        return sandbox.exec(command, argv, timeoutMs === undefined ? {} : { timeoutMs });
      }
      case 'net.fetch': {
        const url = String(args.url ?? '');
        const init: RequestInit = {};
        if (typeof args.method === 'string') init.method = args.method;
        if (args.headers && typeof args.headers === 'object') init.headers = args.headers as Record<string, string>;
        if (typeof args.body === 'string') init.body = args.body;
        const response = await sandbox.fetch(url, init);
        const bodyText = await response.text();
        const headers: Record<string, string> = {};
        response.headers.forEach((value, key) => {
          headers[key] = value;
        });
        return { status: response.status, statusText: response.statusText, headers, bodyText };
      }
      case 'net.websocket': {
        await sandbox.assertWebSocket(String(args.url ?? ''));
        return null;
      }
      default:
        throw new Error(`[Broker] Unknown broker op: ${op}`);
    }
  }

  private isViolation(error: Error): boolean {
    if (DENIAL_PATTERNS.some((pattern) => pattern.test(error.message))) return true;
    return error.message.startsWith('[Broker] Unknown broker op');
  }

  private recordViolation(record: BrokerRecord, op: string, detail: string): void {
    record.deniedCalls++;
    record.violations++;
    const next = (this.receiptSeqByPlugin.get(record.pluginId) ?? 0) + 1;
    this.receiptSeqByPlugin.set(record.pluginId, next);
    const receipt: BrokerDenyReceipt = {
      id: `deny-${record.pluginId}-${next}`,
      pluginId: record.pluginId,
      op,
      detail,
      decision: 'deny',
      at: new Date().toISOString(),
    };
    this.receipts.push(receipt);
    this.persistReceipt(receipt);
    logger.warn(`[Broker] Denied ${op} for "${record.pluginId}": ${detail} (receipt ${receipt.id})`);
  }

  private maybeQuarantine(record: BrokerRecord, op: string, detail: string): void {
    if (record.status === 'quarantined' || record.violations < this.quarantineThreshold) return;
    this.quarantine(record, op, detail);
  }

  private quarantine(record: BrokerRecord, op: string, detail: string): void {
    record.status = 'quarantined';
    const receipt: BrokerDenyReceipt = {
      id: `quarantine-${record.pluginId}`,
      pluginId: record.pluginId,
      op,
      detail: `${record.violations} violations; last: ${detail}`,
      decision: 'quarantine',
      at: new Date().toISOString(),
    };
    this.receipts.push(receipt);
    this.persistReceipt(receipt);
    logger.error(`[Broker] Plugin "${record.pluginId}" quarantined after ${record.violations} violations`);
    setTimeout(() => {
      void record.worker.terminate().catch(() => undefined);
    }, QUARANTINE_GRACE_MS);
  }

  private persistReceipt(receipt: BrokerDenyReceipt): void {
    try {
      fs.mkdirSync(this.stateDir, { recursive: true });
      fs.appendFileSync(path.join(this.stateDir, 'broker-denials.jsonl'), JSON.stringify(receipt) + '\n', 'utf8');
    } catch (error: unknown) {
      const err = error instanceof Error ? error : new Error(String(error));
      logger.warn(`[Broker] Failed to persist deny receipt: ${err.message}`);
    }
  }

  private respond(record: BrokerRecord, message: MainToWorker): void {
    try {
      record.worker.postMessage(message);
    } catch (error: unknown) {
      const err = error instanceof Error ? error : new Error(String(error));
      logger.warn(`[Broker] Failed to respond to worker for "${record.pluginId}": ${err.message}`);
    }
  }

  private rejectPending(record: BrokerRecord, error: Error): void {
    for (const entry of record.pending.values()) {
      entry.reject(error);
    }
    record.pending.clear();
  }
}

export { OVERHEAD_BUDGET_AVG_MS };
