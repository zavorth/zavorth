import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import crypto from 'node:crypto';
import type { JsonRpcTransportPort } from '../../../../contracts/capability/external/ExternalAgentIntrospectionContract.js';
import { JsonRpcResponseSchema } from '../../../../contracts/capability/external/ExternalAgentIntrospectionContract.js';

export type StdioTransportOptions = {
  readonly command: string;
  readonly args?: readonly string[];
  readonly cwd?: string;
  readonly env?: Readonly<Record<string, string>>;
  readonly timeoutMs?: number;
};

type PendingRequest = {
  resolve: (value: unknown) => void;
  reject: (reason: Error) => void;
  timer: NodeJS.Timeout;
};

export class StdioJsonRpcTransport implements JsonRpcTransportPort {
  public readonly id: string;
  private child: ChildProcessWithoutNullStreams | null = null;
  private readonly pending = new Map<string | number, PendingRequest>();
  private readonly timeoutMs: number;
  private buffer = '';

  constructor(private readonly options: StdioTransportOptions, id?: string) {
    this.id = id || `stdio-${options.command}`;
    this.timeoutMs = options.timeoutMs ?? 15_000;
  }

  public get isConnected(): boolean {
    return this.child !== null && this.child.exitCode === null && !this.child.killed;
  }

  public async connect(): Promise<void> {
    if (this.isConnected) return;

    this.child = spawn(this.options.command, this.options.args ? [...this.options.args] : [], {
      cwd: this.options.cwd,
      env: { ...process.env, ...(this.options.env || {}) },
      stdio: ['pipe', 'pipe', 'pipe'],
    });

    this.setupChildStreams();
  }

  private setupChildStreams(): void {
    if (!this.child) return;
    this.child.stdout.on('data', (chunk: Buffer) => this.processIncomingChunk(chunk.toString('utf8')));
    this.child.on('error', (err) => this.rejectAllPending(err));
    this.child.on('close', (code) => {
      this.rejectAllPending(new Error(`Child process exited with code ${code}`));
    });
  }

  private processIncomingChunk(chunkText: string): void {
    this.buffer += chunkText;
    this.extractAndDispatchMessages();
  }

  private extractAndDispatchMessages(): void {
    let newlineIndex = this.buffer.indexOf('\n');
    while (newlineIndex !== -1) {
      const line = this.buffer.slice(0, newlineIndex).trim();
      this.buffer = this.buffer.slice(newlineIndex + 1);
      if (line.length > 0) {
        this.dispatchJsonLine(line);
      }
      newlineIndex = this.buffer.indexOf('\n');
    }

    // Try parsing remaining buffer if it contains balanced JSON
    if (this.buffer.startsWith('{') && this.buffer.endsWith('}')) {
      const parsed = this.dispatchJsonLine(this.buffer);
      if (parsed) this.buffer = '';
    }
  }

  private dispatchJsonLine(text: string): boolean {
    try {
      const parsed = JSON.parse(text);
      const res = JsonRpcResponseSchema.safeParse(parsed);
      if (!res.success || res.data.id === null) return false;

      const pending = this.pending.get(res.data.id);
      if (!pending) return false;

      clearTimeout(pending.timer);
      this.pending.delete(res.data.id);

      if (res.data.error) {
        pending.reject(new Error(`JSON-RPC Error [${res.data.error.code}]: ${res.data.error.message}`));
      } else {
        pending.resolve(res.data.result);
      }
      return true;
    } catch {
      return false;
    }
  }

  public async sendRequest(method: string, params?: Record<string, unknown>): Promise<unknown> {
    if (!this.isConnected || !this.child) {
      throw new Error(`Transport "${this.id}" is not connected.`);
    }

    const id = crypto.randomUUID();
    const payload = JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n';

    return await new Promise<unknown>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`JSON-RPC request "${method}" (id: ${id}) timed out after ${this.timeoutMs}ms.`));
      }, this.timeoutMs);

      this.pending.set(id, { resolve, reject, timer });
      this.child?.stdin.write(payload);
    });
  }

  private rejectAllPending(error: Error): void {
    for (const [id, req] of this.pending.entries()) {
      clearTimeout(req.timer);
      req.reject(error);
      this.pending.delete(id);
    }
  }

  public async close(): Promise<void> {
    this.rejectAllPending(new Error(`Transport "${this.id}" closed.`));
    if (this.child && this.child.exitCode === null) {
      this.child.kill();
    }
    this.child = null;
    this.buffer = '';
  }
}
