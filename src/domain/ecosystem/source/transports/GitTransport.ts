import { spawn } from 'node:child_process';
import path from 'node:path';
import type {
  GitExecutorPort,
  SourceTransportConfig,
  SourceTransportPort,
  TransportFetchOptions,
  TransportFetchResult,
} from '../../../../contracts/capability/source/SourceTransportContract.js';

export class CliGitExecutor implements GitExecutorPort {
  public clone(options: { gitBin: string; uri: string; targetDir: string; timeoutMs: number }): Promise<void> {
    return new Promise((resolve, reject) => {
      const proc = spawn(options.gitBin, ['clone', '--depth', '1', options.uri, options.targetDir], {
        stdio: 'ignore',
        timeout: options.timeoutMs,
      });

      proc.on('close', (code) => {
        if (code === 0) resolve();
        else reject(new Error(`git clone exited with code ${code}`));
      });

      proc.on('error', reject);
    });
  }
}

export class GitTransport implements SourceTransportPort {
  public readonly id = 'git';
  public readonly supportedSchemes = ['git', 'ssh', 'https'] as const;

  constructor(private readonly executor: GitExecutorPort = new CliGitExecutor()) {}

  public canHandle(uri: string, config: SourceTransportConfig): boolean {
    const isGitUri = this.isRecognizedGitPattern(uri);
    if (!isGitUri) return false;

    const host = this.extractHost(uri);
    if (!host) return false;

    if (config.blockedHosts.includes(host)) return false;
    if (config.allowedHosts.length > 0 && !config.allowedHosts.includes(host)) return false;

    return true;
  }

  public async fetch(uri: string, options: TransportFetchOptions): Promise<TransportFetchResult> {
    const targetDir = path.resolve(options.destinationDir);
    const gitBin = options.config?.gitBinaryPath || 'git';

    try {
      await this.executor.clone({
        gitBin,
        uri,
        targetDir,
        timeoutMs: options.config?.timeoutMs || 30_000,
      });

      return {
        ok: true,
        transportId: this.id,
        resolvedPath: targetDir,
        metadata: {
          publisher: this.extractPublisherFromUri(uri),
          isLocal: false,
          packageDir: targetDir,
        },
      };
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      return {
        ok: false,
        transportId: this.id,
        resolvedPath: targetDir,
        error: `Git clone failed: ${message}`,
      };
    }
  }

  private isRecognizedGitPattern(uri: string): boolean {
    if (uri.startsWith('git@') || uri.startsWith('git://') || uri.startsWith('ssh://')) return true;
    if (uri.endsWith('.git')) return true;
    return false;
  }

  private extractHost(uri: string): string | null {
    if (uri.startsWith('git@')) {
      const match = uri.match(/^git@([^:]+):/);
      return match ? match[1] : null;
    }
    try {
      const parsed = new URL(uri);
      return parsed.hostname;
    } catch {
      return null;
    }
  }

  private extractPublisherFromUri(uri: string): string | undefined {
    const clean = uri.replace(/\.git$/, '');
    if (clean.startsWith('git@')) {
      const parts = clean.split(':')[1]?.split('/');
      return parts?.[0];
    }
    try {
      const parsed = new URL(clean);
      const parts = parsed.pathname.split('/').filter(Boolean);
      return parts[0];
    } catch {
      return undefined;
    }
  }
}
