import { spawn, type ChildProcess } from 'node:child_process';
import type { IIngressTunnelAdapter, IngressTunnelInfo, IngressTunnelOptions } from './IIngressTunnelAdapter.js';
import { logger } from '../../../../logger.js';

export type TunnelProcessSpawner = (
  command: string,
  args: string[],
) => ChildProcess;

export interface CloudflareQuickTunnelAdapterOptions {
  spawner?: TunnelProcessSpawner;
  timeoutMs?: number;
  cloudflaredBinPath?: string;
}

/**
 * Ephemeral, zero-config Cloudflare Quick Tunnel adapter.
 * Generates an encrypted public HTTPS endpoint (*.trycloudflare.com)
 * without requiring Cloudflare account credentials or domain registration.
 */
export class CloudflareQuickTunnelAdapter implements IIngressTunnelAdapter {
  private readonly spawner: TunnelProcessSpawner;
  private readonly timeoutMs: number;
  private readonly cloudflaredBin: string;
  private childProcess: ChildProcess | null = null;
  private activeInfo: IngressTunnelInfo | null = null;

  constructor(options: CloudflareQuickTunnelAdapterOptions = {}) {
    this.spawner = options.spawner ?? spawn;
    this.timeoutMs = options.timeoutMs ?? 15000;
    this.cloudflaredBin = options.cloudflaredBinPath ?? 'cloudflared';
  }

  public async start(options: IngressTunnelOptions): Promise<IngressTunnelInfo> {
    await this.stop();

    const port = options.port;
    const targetUrl = `http://127.0.0.1:${port}`;

    return new Promise((resolve, reject) => {
      let settled = false;
      const timeoutTimer = setTimeout(() => {
        if (!settled) {
          settled = true;
          this.cleanupProcess();
          reject(new Error(`Cloudflare quick tunnel timed out after ${this.timeoutMs}ms without emitting public URL`));
        }
      }, this.timeoutMs);

      try {
        const proc = this.spawner(this.cloudflaredBin, ['tunnel', '--url', targetUrl]);
        this.childProcess = proc;

        const urlRegex = /https:\/\/[a-zA-Z0-9-]+\.trycloudflare\.com/;

        const onData = (chunk: Buffer | string) => {
          const text = chunk.toString();
          const match = text.match(urlRegex);
          if (match && !settled) {
            settled = true;
            clearTimeout(timeoutTimer);
            const publicUrl = match[0];
            this.activeInfo = {
              url: publicUrl,
              provider: 'cloudflare',
              localPort: port,
              isPublic: true,
              createdAt: new Date().toISOString(),
              status: 'active',
              diagnostics: {
                targetUrl,
                cloudflaredPid: proc.pid,
              },
            };
            logger.info(`[CloudflareQuickTunnel] Ephemeral public tunnel online: ${publicUrl} -> ${targetUrl}`);
            resolve(this.activeInfo);
          }
        };

        proc.stdout?.on('data', onData);
        proc.stderr?.on('data', onData);

        proc.on('error', (err) => {
          if (!settled) {
            settled = true;
            clearTimeout(timeoutTimer);
            reject(new Error(`Failed to spawn cloudflared: ${err.message}`));
          }
        });

        proc.on('exit', (code) => {
          if (!settled) {
            settled = true;
            clearTimeout(timeoutTimer);
            reject(new Error(`cloudflared exited prematurely with code ${code ?? 'null'}`));
          } else {
            logger.warn(`[CloudflareQuickTunnel] Process terminated with code ${code ?? 'null'}`);
            if (this.activeInfo) {
              this.activeInfo = { ...this.activeInfo, status: 'closed' };
            }
          }
        });
      } catch (err: unknown) {
        if (!settled) {
          settled = true;
          clearTimeout(timeoutTimer);
          const errorMsg = err instanceof Error ? err.message : String(err);
          reject(new Error(`Could not initiate cloudflared tunnel: ${errorMsg}`));
        }
      }
    });
  }

  public async stop(): Promise<void> {
    this.cleanupProcess();
    if (this.activeInfo) {
      this.activeInfo = {
        ...this.activeInfo,
        status: 'closed',
      };
    }
  }

  public getInfo(): IngressTunnelInfo | null {
    return this.activeInfo;
  }

  private cleanupProcess(): void {
    if (this.childProcess) {
      try {
        this.childProcess.kill('SIGTERM');
      } catch (error) { logger.debug('Ignore kill errors', error); }
      this.childProcess = null;
    }
  }
}
