import crypto from 'node:crypto';
import { Worker } from 'node:worker_threads';

export interface InspectableValueSummary {
  readonly kind: 'inspectable_ref';
  readonly handleId: string;
  readonly valueType: string;
  readonly byteSize: number;
  readonly preview: string;
}

export interface PtcToolCallerPort {
  callTool(toolName: string, args: Readonly<Record<string, unknown>>): Promise<unknown>;
}

export interface PtcExecutionResult {
  readonly ok: boolean;
  readonly output: unknown;
  readonly logs: readonly string[];
  readonly error?: string;
  readonly durationMs: number;
}

interface WorkerRpcRequest {
  readonly type: 'tool_call';
  readonly rpcToken: string;
  readonly callId: string;
  readonly toolName: string;
  readonly args: Record<string, unknown>;
}

interface WorkerEvalResult {
  readonly type: 'eval_result';
  readonly evalId: string;
  readonly ok: boolean;
  readonly output?: unknown;
  readonly logs: readonly string[];
  readonly error?: string;
}

const WORKER_BOOTSTRAP_SCRIPT = `
const { parentPort, workerData } = require('node:worker_threads');
const vm = require('node:vm');

const rpcToken = workerData.rpcToken;
const opaqueThresholdBytes = workerData.opaqueThresholdBytes;
const replState = Object.create(null);
const opaqueStore = new Map();
const pendingCalls = new Map();
let nextHandleSeq = 1;
let nextCallSeq = 1;

function summarizeValue(val) {
  if (val === null || val === undefined) return val;
  if (typeof val === 'string' || typeof val === 'number' || typeof val === 'boolean') {
    const size = Buffer.byteLength(String(val), 'utf8');
    if (size <= opaqueThresholdBytes) return val;
    const handleId = 'val_' + (nextHandleSeq++);
    opaqueStore.set(handleId, val);
    return {
      kind: 'inspectable_ref',
      handleId,
      valueType: typeof val,
      byteSize: size,
      preview: String(val).slice(0, 120) + '...',
    };
  }
  const serialized = JSON.stringify(val);
  const size = Buffer.byteLength(serialized || '', 'utf8');
  if (size <= opaqueThresholdBytes) return val;
  const handleId = 'val_' + (nextHandleSeq++);
  opaqueStore.set(handleId, val);
  return {
    kind: 'inspectable_ref',
    handleId,
    valueType: Array.isArray(val) ? 'array(' + val.length + ')' : typeof val,
    byteSize: size,
    preview: (serialized || '').slice(0, 140) + '...',
  };
}

function callTool(toolName, args = {}) {
  return new Promise((resolve, reject) => {
    const callId = 'rpc_' + (nextCallSeq++);
    pendingCalls.set(callId, { resolve, reject });
    parentPort.postMessage({
      type: 'tool_call',
      rpcToken,
      callId,
      toolName: String(toolName),
      args: args && typeof args === 'object' ? args : {},
    });
  });
}

function inspectHandle(handleId) {
  return opaqueStore.get(handleId);
}

parentPort.on('message', async (msg) => {
  if (msg.type === 'tool_response') {
    const pending = pendingCalls.get(msg.callId);
    if (!pending) return;
    pendingCalls.delete(msg.callId);
    if (msg.ok) pending.resolve(msg.result);
    else pending.reject(new Error(msg.error || 'Tool call failed'));
    return;
  }

  if (msg.type === 'eval') {
    const logs = [];
    const sandbox = {
      state: replState,
      callTool,
      inspectHandle,
      console: {
        log: (...parts) => logs.push(parts.map(String).join(' ')),
        warn: (...parts) => logs.push(parts.map(String).join(' ')),
      },
    };
    try {
      const wrapped = '(async () => {\\n' + msg.code + '\\n})()';
      const script = new vm.Script(wrapped);
      const context = vm.createContext(sandbox);
      const rawOutput = await script.runInContext(context, { timeout: msg.timeoutMs });
      parentPort.postMessage({
        type: 'eval_result',
        evalId: msg.evalId,
        ok: true,
        output: summarizeValue(rawOutput),
        logs,
      });
    } catch (err) {
      parentPort.postMessage({
        type: 'eval_result',
        evalId: msg.evalId,
        ok: false,
        logs,
        error: err && err.message ? String(err.message) : String(err),
      });
    }
  }
});
`;

/**
 * Isolated Worker-Thread Programmatic Tool Calling (PTC) runtime with
 * authenticated RPC bridge, persistent REPL state, and opaque InspectableValue
 * handles to prevent large intermediate payloads from bloating LLM context.
 */
export class PtcRpcWorkerRuntime {
  private readonly rpcToken: string;
  private readonly toolCaller: PtcToolCallerPort;
  private readonly opaqueThresholdBytes: number;
  private worker: Worker | null = null;
  private evalSeq = 1;
  private readonly pendingEvals = new Map<
    string,
    { readonly resolve: (res: WorkerEvalResult) => void; readonly reject: (err: Error) => void }
  >();

  constructor(options: {
    readonly toolCaller: PtcToolCallerPort;
    readonly opaqueThresholdBytes?: number;
  }) {
    this.toolCaller = options.toolCaller;
    this.opaqueThresholdBytes = options.opaqueThresholdBytes ?? 2048;
    this.rpcToken = crypto.randomBytes(24).toString('hex');
  }

  private ensureWorker(): Worker {
    if (this.worker) return this.worker;
    const worker = new Worker(WORKER_BOOTSTRAP_SCRIPT, {
      eval: true,
      workerData: {
        rpcToken: this.rpcToken,
        opaqueThresholdBytes: this.opaqueThresholdBytes,
      },
    });

    worker.on('message', (msg: WorkerRpcRequest | WorkerEvalResult) => {
      if (msg.type === 'tool_call') {
        if (msg.rpcToken !== this.rpcToken) {
          worker.postMessage({
            type: 'tool_response',
            callId: msg.callId,
            ok: false,
            error: 'Unauthorized RPC token',
          });
          return;
        }
        void this.toolCaller
          .callTool(msg.toolName, msg.args)
          .then((result) => {
            worker.postMessage({
              type: 'tool_response',
              callId: msg.callId,
              ok: true,
              result,
            });
          })
          .catch((error: unknown) => {
            worker.postMessage({
              type: 'tool_response',
              callId: msg.callId,
              ok: false,
              error: error instanceof Error ? error.message : String(error),
            });
          });
        return;
      }

      if (msg.type === 'eval_result') {
        const pending = this.pendingEvals.get(msg.evalId);
        if (!pending) return;
        this.pendingEvals.delete(msg.evalId);
        pending.resolve(msg);
      }
    });

    this.worker = worker;
    return worker;
  }

  public async executeCode(code: string, timeoutMs = 10_000): Promise<PtcExecutionResult> {
    const startMs = Date.now();
    const worker = this.ensureWorker();
    const evalId = `eval_${this.evalSeq++}`;

    const result = await new Promise<WorkerEvalResult>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pendingEvals.delete(evalId);
        reject(new Error(`PTC worker execution timed out after ${timeoutMs}ms`));
      }, timeoutMs);

      this.pendingEvals.set(evalId, {
        resolve: (res) => {
          clearTimeout(timer);
          resolve(res);
        },
        reject: (err) => {
          clearTimeout(timer);
          reject(err);
        },
      });

      worker.postMessage({ type: 'eval', evalId, code, timeoutMs });
    });

    return {
      ok: result.ok,
      output: result.output,
      logs: result.logs,
      ...(result.error ? { error: result.error } : {}),
      durationMs: Date.now() - startMs,
    };
  }

  public async dispose(): Promise<void> {
    if (!this.worker) return;
    const target = this.worker;
    this.worker = null;
    this.pendingEvals.clear();
    await target.terminate();
  }
}
