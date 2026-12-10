import net from 'node:net';
import crypto from 'node:crypto';
import type { SentinelIpcMessage, SentinelIpcResponse } from './ZavorthSentinelDaemon.js';
import { logger } from '../../../logger.js';

export interface SentinelClientOptions {
  socketPath: string;
  authToken: string;
  timeoutMs?: number;
}

export class SentinelIpcClient {
  private readonly socketPath: string;
  private readonly authToken: string;
  private readonly timeoutMs: number;
  private client: net.Socket | null = null;
  private pendingRequests = new Map<string, { resolve: (res: unknown) => void; reject: (err: Error) => void; timer: NodeJS.Timeout }>();
  private buffer = '';

  constructor(options: SentinelClientOptions) {
    this.socketPath = options.socketPath;
    this.authToken = options.authToken;
    this.timeoutMs = options.timeoutMs || 5000;
  }

  public async connect(): Promise<void> {
    return new Promise((resolve, reject) => {
      this.client = net.connect(this.socketPath, () => {
        resolve();
      });

      this.client.on('error', (err) => {
        reject(err);
      });

      this.client.on('data', (data) => {
        this.buffer += data.toString();
        const lines = this.buffer.split('\n');
        this.buffer = lines.pop() || '';

        for (const line of lines) {
          if (!line.trim()) continue;
          try {
            const res = JSON.parse(line) as SentinelIpcResponse;
            const pending = this.pendingRequests.get(res.id);
            if (pending) {
              clearTimeout(pending.timer);
              this.pendingRequests.delete(res.id);
              if (res.ok) {
                pending.resolve(res.data);
              } else {
                pending.reject(new Error(res.error || 'Sentinel IPC request failed'));
              }
            }
          } catch (error) { logger.debug('Ignore malformed response chunks', error); }
        }
      });

      this.client.on('close', () => {
        for (const [, pending] of this.pendingRequests.entries()) {
          clearTimeout(pending.timer);
          pending.reject(new Error('Sentinel IPC connection closed'));
        }
        this.pendingRequests.clear();
      });
    });
  }

  public async disconnect(): Promise<void> {
    if (this.client) {
      this.client.end();
      this.client.destroy();
      this.client = null;
    }
  }

  public async send<T extends Record<string, unknown>>(action: SentinelIpcMessage['action'], payload: Record<string, unknown> = {}): Promise<T> {
    if (!this.client || this.client.destroyed) {
      throw new Error('Sentinel IPC client is not connected');
    }

    const id = crypto.randomUUID();
    const message: SentinelIpcMessage = {
      id,
      action,
      payload,
      token: this.authToken,
    };

    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pendingRequests.delete(id);
        reject(new Error(`Sentinel IPC timeout after ${this.timeoutMs}ms for action: ${action}`));
      }, this.timeoutMs);

      this.pendingRequests.set(id, { resolve: resolve as (res: unknown) => void, reject, timer });
      this.client!.write(`${JSON.stringify(message)}\n`);
    });
  }

  public async ping(): Promise<{ status: string; pid: number; uptimeMs: number }> {
    return this.send<{ status: string; pid: number; uptimeMs: number }>('ping');
  }

  public async getSecretRef(key: string): Promise<string> {
    const data = await this.send<{ refId: string }>('getSecretRef', { key });
    return data.refId;
  }

  public async registerSecret(key: string, value: string): Promise<string> {
    const data = await this.send<{ refId: string }>('registerSecret', { key, value });
    return data.refId;
  }

  public async resolveSecretWithLease(leaseId: string, signature: string): Promise<string> {
    const data = await this.send<{ secret: string }>('resolveSecretWithLease', { leaseId, signature });
    return data.secret;
  }

  public async verifyLease(leaseId: string): Promise<boolean> {
    const data = await this.send<{ valid: boolean }>('verifyLease', { leaseId });
    return Boolean(data.valid);
  }

  public async recordViolation(source: string, reason: string, details?: Record<string, unknown>, target?: string): Promise<boolean> {
    const data = await this.send<{ recorded: boolean }>('recordViolation', { source, reason, details, target });
    return Boolean(data.recorded);
  }
}
