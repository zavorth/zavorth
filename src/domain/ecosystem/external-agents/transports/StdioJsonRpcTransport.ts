import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import crypto from 'node:crypto';
import readline from 'node:readline';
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
  private rl: readline.Interface | null = null;
  private readonly pending = new Map<string | number, PendingRequest>();
  private readonly timeoutMs: number;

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
    this.rl = readline.createInterface({ input: this.child.stdout, terminal: false });
    this.rl.on('line', (line) => this.handleIncomingLine(line));
    this.child.on('error', (err) => this.rejectAllPending(err));
    this.child.on('close', (code) => {
      this.rejectAllPending(new Error(`Child process exited with code ${code}`));
    });
  }

  private handleIncomingLine(line: string): void {
    const trimmed = line.trim();
    if (!trimmed.startsWith('{') || !trimmed.endsWith('}')) return;

    try {
      const parsed = JSON.parse(trimmed);
      const res = JsonRpcResponseSchema.safeParse(parsed);
      if (!res.success || res.data.id === null) return;

      const pending = this.pending.get(res.data.id);
      if (!pending) return;

      clearTimeout(pending.timer);
      this.pending.delete(res.data.id);

      if (res.data.error) {
        pending.reject(new Error(`JSON-RPC Error [${res.data.error.code}]: ${res.data.error.message}`));
      } else {
        pending.resolve(res.data.result);
      }
    } catch {
      /* ignore non-json lines/banners */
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
    this.rl?.close();
    if (this.child && this.child.exitCode === null) {
      this.child.kill();
    }
    this.child = null;
    this.rl = null;
  }
}
