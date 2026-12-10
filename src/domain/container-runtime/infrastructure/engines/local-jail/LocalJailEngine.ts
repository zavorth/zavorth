/**
 * LocalJailEngine — local process jail backend (no isolation beyond OS user).
 * Implements IContainerEngine. No Docker, no daemon, no microVM — runs the
 * command directly on the host in a temp directory with a sanitized env.
 * Weakest isolation; used only as fallback when nothing else is available.
 */
import fs from 'fs';
import os from 'os';
import path from 'path';
import { v4 as uuidv4 } from 'uuid';
import { spawnCommand } from '../../../../../shared/runtime/core/CommandSpawn.js';
import { logger } from '../../../../../logger.js';
import type {
  ContainerHandle,
  ContainerSpec,
  ExecRequest,
  ExecResult,
  EngineCapabilities,
} from '../../../domain/models/index.js';
import type { IContainerEngine } from '../../../domain/ports/IContainerEngine.js';

const BLOCKED_ENV_NAMES = new Set([
  'all_proxy',
  'anthropic_api_key',
  'aws_access_key_id',
  'aws_secret_access_key',
  'azure_openai_api_key',
  'comspec',
  'gemini_api_key',
  'google_api_key',
  'home',
  'http_proxy',
  'https_proxy',
  'openai_api_key',
  'path',
  'pathext',
  'systemroot',
  'temp',
  'tmp',
  'tmpdir',
  'userprofile',
]);

export class LocalJailEngine implements IContainerEngine {
  public readonly name = 'local-jail';
  public readonly capabilities: EngineCapabilities = {
    exec: true,
    attach: false,
    snapshot: false,
    desktop: false,
    rootless: true,
  };

  private readonly jailBasePath: string;

  constructor(basePath = path.join(os.tmpdir(), 'zavorth_local_jails')) {
    this.jailBasePath = basePath;
    if (!fs.existsSync(this.jailBasePath)) {
      fs.mkdirSync(this.jailBasePath, { recursive: true });
    }
  }

  public async isAvailable(): Promise<boolean> {
    // Local jail is always available on any host with Node.js
    return true;
  }

  public async create(spec: ContainerSpec): Promise<ContainerHandle> {
    const id = `jail-${uuidv4().slice(0, 8)}`;
    const jailPath = path.join(this.jailBasePath, id);
    fs.mkdirSync(jailPath, { recursive: true });

    const handle: ContainerHandle = {
      id,
      engine: 'local-jail',
      status: 'running',
      ports: this.extractPorts(spec),
      urls: this.extractUrls(spec),
      createdAt: new Date(),
      expiresAt: spec.ttlMs
        ? new Date(Date.now() + spec.ttlMs)
        : undefined,
    };

    logger.info('[LocalJailEngine] Created jail', { id, path: jailPath });

    return handle;
  }

  public async exec(
    handle: ContainerHandle,
    request: ExecRequest,
  ): Promise<ExecResult> {
    if (request.command === 'shell' && process.env.ZAVORTH_ALLOW_LOCAL_JAIL_SHELL !== 'true') {
      return {
        stdout: '',
        stderr:
          '[LocalJailEngine] Shell execution is blocked in local-jail. Use container or microvm engine.',
        exitCode: -1,
        durationMs: 0,
      };
    }

    const jailId = handle.id;
    const jailPath = path.join(this.jailBasePath, jailId);
    fs.mkdirSync(jailPath, { recursive: true });

    const prepared = this.prepareScript(request.language ?? 'javascript', request.command, jailPath);
    const startedAt = Date.now();

    try {
      const result = await this.runProcess(
        prepared.command,
        prepared.args,
        jailPath,
        request.timeoutMs || 15_000,
        this.buildSanitizedEnv(jailPath, request.env),
      );

      return {
        ...result,
        durationMs: Date.now() - startedAt,
      };
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : String(error);
      logger.error('[LocalJailEngine] Exec failed', { id: handle.id, error: msg });
      return {
        stdout: '',
        stderr: msg,
        exitCode: -1,
        durationMs: Date.now() - startedAt,
      };
    }
  }

  public async remove(handle: ContainerHandle): Promise<void> {
    const jailPath = path.join(this.jailBasePath, handle.id);
    try {
      fs.rmSync(jailPath, { recursive: true, force: true });
    } catch (error) { logger.debug('Best-effort cleanup', error); }
    logger.info('[LocalJailEngine] Removed jail', { id: handle.id });
  }

  // -------- private helpers --------

  private languageFromCommand(command: string): 'javascript' | 'python' | 'shell' {
    const lower = command.toLowerCase();
    if (lower.startsWith('python') || lower.startsWith('python3')) {
      return 'python';
    }
    if (lower.startsWith('bash') || lower.startsWith('sh ') || lower.startsWith('sh\n')) {
      return 'shell';
    }
    return 'javascript';
  }

  private prepareScript(
    language: 'javascript' | 'python' | 'shell',
    code: string,
    jailPath: string,
  ): { command: string; args: string[] } {
    if (language === 'javascript') {
      fs.writeFileSync(path.join(jailPath, 'index.js'), code, 'utf8');
      return { command: 'node', args: ['index.js'] };
    }
    if (language === 'python') {
      fs.writeFileSync(path.join(jailPath, 'main.py'), code, 'utf8');
      return { command: 'python', args: ['main.py'] };
    }
    fs.writeFileSync(
      path.join(jailPath, 'script.sh'),
      `#!/usr/bin/env bash\nset -e\n${code}\n`,
      'utf8',
    );
    return { command: 'bash', args: ['script.sh'] };
  }

  private runProcess(
    command: string,
    args: string[],
    cwd: string,
    timeoutMs: number,
    env: Record<string, string>,
  ): Promise<{ stdout: string; stderr: string; exitCode: number | null }> {
    return new Promise((resolve) => {
      const child = spawnCommand(command, args, {
        cwd,
        env,
        stdio: ['ignore', 'pipe', 'pipe'],
        windowsHide: true,
        timeout: timeoutMs,
      });

      let stdout = '';
      let stderr = '';

      child.stdout?.on('data', (chunk: Buffer | string) => {
        stdout += chunk.toString();
      });
      child.stderr?.on('data', (chunk: Buffer | string) => {
        stderr += chunk.toString();
      });

      const timeout = setTimeout(() => {
        try {
          child.kill('SIGKILL');
        } catch (error) { logger.debug('ignore', error); }
        resolve({
          stdout,
          stderr: `${stderr}\n[LocalJailEngine] Timeout after ${timeoutMs}ms.`,
          exitCode: null,
        });
      }, timeoutMs);

      child.on('close', (code) => {
        clearTimeout(timeout);
        resolve({ stdout, stderr, exitCode: code });
      });

      child.on('error', (error: Error) => {
        clearTimeout(timeout);
        resolve({
          stdout,
          stderr: `${stderr}\n[LocalJailEngine] Failed to start: ${error.message}`,
          exitCode: -1,
        });
      });
    });
  }

  private buildSanitizedEnv(jailPath: string, extra?: Record<string, string>): Record<string, string> {
    const env: Record<string, string> = {};
    for (const [k, v] of Object.entries(process.env)) {
      if (v === undefined) continue;
      if (BLOCKED_ENV_NAMES.has(k)) continue;
      env[k] = v;
    }
    if (extra) {
      for (const [k, v] of Object.entries(extra)) {
        if (BLOCKED_ENV_NAMES.has(k)) continue;
        env[k] = v;
      }
    }
    return env;
  }

  private extractPorts(spec: ContainerSpec): readonly { hostPort: number; containerPort: number }[] {
    return [];
  }

  private extractUrls(spec: ContainerSpec): readonly string[] {
    return [];
  }
}
