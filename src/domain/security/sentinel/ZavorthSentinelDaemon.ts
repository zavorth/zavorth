import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import fs from 'node:fs';
import { logger } from '../../../logger.js';
import type { ISentinelLeaseStore } from './wal/ISentinelLeaseStore.js';
import { EncryptedWalSentinelLeaseStore } from './wal/EncryptedWalSentinelLeaseStore.js';

export interface SentinelDaemonOptions {
  socketPath?: string;
  authToken?: string;
  storageDir?: string;
  leaseStore?: ISentinelLeaseStore;
}

export interface SentinelIpcMessage {
  id: string;
  action: 'ping' | 'getSecretRef' | 'resolveSecretWithLease' | 'registerSecret' | 'recordViolation' | 'verifyLease';
  payload: Record<string, unknown>;
  token?: string;
}

export interface SentinelIpcResponse {
  id: string;
  ok: boolean;
  data?: unknown;
  error?: string;
}

export interface SentinelViolationRecord {
  timestamp: string;
  source: string;
  target?: string;
  reason: string;
  details?: Record<string, unknown>;
}

export function getDefaultSentinelSocketPath(suffix: string = 'default'): string {
  if (os.platform() === 'win32') {
    return `\\\\.\\pipe\\zavorth-sentinel-${suffix}`;
  }
  return path.join(os.tmpdir(), `zavorth-sentinel-${suffix}.sock`);
}

/**
 * Whole-Agent Sentinel Supervisor Daemon.
 * Runs as an isolated security supervisor guarding master secrets,
 * surrogate lease authorizations, and security violation ledgers.
 * Communicates over authenticated Named Pipes (Windows) or Unix Sockets (POSIX).
 */
export class ZavorthSentinelDaemon {
  private readonly socketPath: string;
  private readonly authToken: string;
  private readonly masterSecrets = new Map<string, string>();
  private readonly secretRefs = new Map<string, string>(); // refId -> secretKey
  private readonly activeLeases = new Map<string, { secretKey: string; expiresAt: number; signature: string }>();
  private readonly leaseStore: ISentinelLeaseStore | null;
  private readonly violations: SentinelViolationRecord[] = [];
  private server: net.Server | null = null;
  private isListening = false;
  private readonly startTime = Date.now();

  constructor(options: SentinelDaemonOptions = {}) {
    this.authToken = options.authToken || crypto.randomBytes(24).toString('hex');
    this.socketPath = options.socketPath || getDefaultSentinelSocketPath('default');
    this.leaseStore = options.leaseStore
      ?? (options.storageDir
        ? new EncryptedWalSentinelLeaseStore({
            walFilePath: path.join(options.storageDir, 'sentinel-leases.wal'),
            encryptionKey: this.authToken,
          })
        : null);
  }

  public getAuthToken(): string {
    return this.authToken;
  }

  public getSocketPath(): string {
    return this.socketPath;
  }

  public async start(): Promise<void> {
    if (this.isListening) {
      return;
    }

    if (this.leaseStore) {
      try {
        const rehydrated = await this.leaseStore.rehydrate();
        for (const [id, val] of rehydrated.entries()) {
          this.activeLeases.set(id, val);
        }
      } catch (err: unknown) {
        logger.warn('[SentinelDaemon] Failed to rehydrate leases from WAL', {
          error: err instanceof Error ? err.message : String(err),
        });
      }
    }

    // Clean up socket file if on POSIX and already exists
    if (os.platform() !== 'win32' && fs.existsSync(this.socketPath)) {
      try {
        fs.unlinkSync(this.socketPath);
      } catch (error) { logger.debug('Ignore unlink error', error); }
    }

    return new Promise((resolve, reject) => {
      this.server = net.createServer((socket) => {
        this.handleClient(socket);
      });

      this.server.on('error', (err) => {
        logger.error('[SentinelDaemon] Server error', { error: err.message });
        reject(err);
      });

      this.server.listen(this.socketPath, () => {
        this.isListening = true;
        logger.info(`[SentinelDaemon] Listening on ${this.socketPath}`);
        resolve();
      });
    });
  }

  public async stop(): Promise<void> {
    if (!this.server || !this.isListening) {
      return;
    }

    return new Promise((resolve) => {
      this.server?.close(async () => {
        this.isListening = false;
        if (this.leaseStore) {
          try {
            await this.leaseStore.close();
          } catch (error) { logger.debug('The daemon is stopping; a WAL flush failure must not block shutdown.', error); }
        }
        if (os.platform() !== 'win32' && fs.existsSync(this.socketPath)) {
          try {
            fs.unlinkSync(this.socketPath);
          } catch (error) { logger.debug('Ignore unlink error', error); }
        }
        resolve();
      });
    });
  }

  /**
   * Directly registers a master secret inside the Sentinel supervisor.
   */
  public registerSecret(key: string, secretValue: string): string {
    const normalizedKey = key.trim();
    this.masterSecrets.set(normalizedKey, secretValue);
    const hash = crypto.createHash('sha256').update(`${normalizedKey}:${secretValue}`).digest('hex').slice(0, 16);
    const refId = `secret-ref:${normalizedKey}:${hash}`;
    this.secretRefs.set(refId, normalizedKey);
    return refId;
  }

  /**
   * Issues a signed surrogate lease allowing a single temporary secret resolution.
   */
  public issueLease(secretKey: string, ttlMs: number = 60000): { leaseId: string; signature: string; expiresAt: number } {
    const leaseId = `lease-${crypto.randomUUID()}`;
    const expiresAt = Date.now() + ttlMs;
    const payloadToSign = `${leaseId}:${secretKey}:${expiresAt}`;
    const signature = crypto.createHmac('sha256', this.authToken).update(payloadToSign).digest('hex');

    this.activeLeases.set(leaseId, {
      secretKey,
      expiresAt,
      signature,
    });

    if (this.leaseStore) {
      this.leaseStore.recordLease({
        leaseId,
        secretKey,
        expiresAt,
        signature,
        createdAt: Date.now(),
      }).catch((err: unknown) => {
        logger.warn('[SentinelDaemon] Failed to record lease in WAL', {
          error: err instanceof Error ? err.message : String(err),
        });
      });
    }

    return { leaseId, signature, expiresAt };
  }

  public getViolations(): readonly SentinelViolationRecord[] {
    return this.violations;
  }

  public recordViolation(violation: SentinelViolationRecord): void {
    this.violations.push(violation);
    logger.warn(`[SentinelDaemon] Security violation recorded: ${violation.reason}`, violation);
  }

  private handleClient(socket: net.Socket): void {
    let buffer = '';

    socket.on('data', (data) => {
      buffer += data.toString();
      const lines = buffer.split('\n');
      buffer = lines.pop() || '';

      for (const line of lines) {
        if (!line.trim()) continue;
        try {
          const message = JSON.parse(line) as SentinelIpcMessage;
          const response = this.processMessage(message);
          socket.write(`${JSON.stringify(response)}\n`);
        } catch (err: unknown) {
          const errorMsg = err instanceof Error ? err.message : String(err);
          socket.write(
            `${JSON.stringify({
              id: 'unknown',
              ok: false,
              error: `Invalid IPC payload: ${errorMsg}`,
            })}\n`,
          );
        }
      }
    });
  }

  private processMessage(msg: SentinelIpcMessage): SentinelIpcResponse {
    // Authenticate token
    if (msg.token !== this.authToken) {
      return {
        id: msg.id,
        ok: false,
        error: 'UNAUTHORIZED: Sentinel authentication token mismatch',
      };
    }

    switch (msg.action) {
      case 'ping':
        return {
          id: msg.id,
          ok: true,
          data: {
            status: 'online',
            pid: process.pid,
            uptimeMs: Date.now() - this.startTime,
            violationsCount: this.violations.length,
          },
        };

      case 'getSecretRef': {
        const key = String(msg.payload?.key || '').trim();
        if (!key || !this.masterSecrets.has(key)) {
          return { id: msg.id, ok: false, error: `Secret not found: ${key}` };
        }
        const value = this.masterSecrets.get(key)!;
        const hash = crypto.createHash('sha256').update(`${key}:${value}`).digest('hex').slice(0, 16);
        const refId = `secret-ref:${key}:${hash}`;
        this.secretRefs.set(refId, key);
        return { id: msg.id, ok: true, data: { refId } };
      }

      case 'registerSecret': {
        const key = String(msg.payload?.key || '').trim();
        const value = String(msg.payload?.value || '');
        if (!key || !value) {
          return { id: msg.id, ok: false, error: 'Key and value required' };
        }
        const refId = this.registerSecret(key, value);
        return { id: msg.id, ok: true, data: { refId } };
      }

      case 'resolveSecretWithLease': {
        const leaseId = String(msg.payload?.leaseId || '');
        const signature = String(msg.payload?.signature || '');

        const lease = this.activeLeases.get(leaseId);
        if (!lease) {
          return { id: msg.id, ok: false, error: 'Invalid or non-existent lease' };
        }

        if (Date.now() > lease.expiresAt) {
          this.activeLeases.delete(leaseId);
          return { id: msg.id, ok: false, error: 'Lease expired' };
        }

        // Validate signature
        const expectedPayload = `${leaseId}:${lease.secretKey}:${lease.expiresAt}`;
        const expectedSig = crypto.createHmac('sha256', this.authToken).update(expectedPayload).digest('hex');
        if (signature !== expectedSig || signature !== lease.signature) {
          return { id: msg.id, ok: false, error: 'Lease cryptographic signature mismatch' };
        }

        const secretValue = this.masterSecrets.get(lease.secretKey);
        if (secretValue === undefined) {
          return { id: msg.id, ok: false, error: 'Underlying secret missing' };
        }

        // Single-use lease is consumed
        this.activeLeases.delete(leaseId);
        if (this.leaseStore) {
          this.leaseStore.consumeLease(leaseId).catch((err: unknown) => {
            logger.warn('[SentinelDaemon] Failed to record lease consumption in WAL', {
              error: err instanceof Error ? err.message : String(err),
            });
          });
        }

        return { id: msg.id, ok: true, data: { secret: secretValue } };
      }

      case 'verifyLease': {
        const leaseId = String(msg.payload?.leaseId || '');
        const lease = this.activeLeases.get(leaseId);
        const valid = Boolean(lease && Date.now() <= lease.expiresAt);
        return { id: msg.id, ok: true, data: { valid } };
      }

      case 'recordViolation': {
        const violation: SentinelViolationRecord = {
          timestamp: new Date().toISOString(),
          source: String(msg.payload?.source || 'unknown'),
          target: msg.payload?.target ? String(msg.payload.target) : undefined,
          reason: String(msg.payload?.reason || 'unspecified'),
          details: (msg.payload?.details as Record<string, unknown>) || {},
        };
        this.violations.push(violation);
        logger.warn(`[SentinelDaemon] Security violation recorded: ${violation.reason}`, violation);
        return { id: msg.id, ok: true, data: { recorded: true, count: this.violations.length } };
      }

      default:
        const unhandled: { readonly id: string; readonly action: unknown } = msg;
        return { id: unhandled.id, ok: false, error: `Unsupported action: ${String(unhandled.action)}` };
    }
  }
}
