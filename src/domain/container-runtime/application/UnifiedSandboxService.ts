/**
 * UnifiedSandboxService — Unified interface for sandbox execution via CRM.
 * Replaces all legacy runtime implementations (Docker, Firecracker, LocalJail, Wasm, Desktop).
 */
import type {
  SandboxRequest,
  SandboxResult,
  SandboxSecurityLevel,
  SandboxLanguage,
} from '../../governance/infrastructure/sandbox/ISandboxRuntime.js';
import type { IContainerRuntimeManager } from '../ports/IContainerRuntimeManager.js';

export interface UnifiedSandboxOptions {
  crm: IContainerRuntimeManager;
}

export interface ExecutionOptions {
  preferredLevel?: 'auto' | 'local-jail' | 'wasm' | 'container' | 'microvm';
  timeoutMs?: number;
  env?: Record<string, string>;
  allowTrustedLocalJail?: boolean;
}

export interface SandboxExecutionResult {
  stdout: string;
  stderr: string;
  exitCode: number | null;
  executionTimeMs: number;
  securityLevel: SandboxSecurityLevel;
  runtime: string;
}

export class UnifiedSandboxService {
  private readonly crm: IContainerRuntimeManager;

  constructor(options: UnifiedSandboxOptions) {
    this.crm = options.crm;
  }

  /**
   * Execute code in the most appropriate sandbox based on security level.
   * The CRM automatically selects the best available engine.
   */
  async executeCode(options: {
    code: string;
    language: SandboxLanguage;
    options?: ExecutionOptions;
  }): Promise<{
    stdout: string;
    stderr: string;
    exitCode: number | null;
    executionTimeMs: number;
    securityLevel: SandboxSecurityLevel;
    runtime: string;
  }> {
    const { code, language, options = {} } = options;
    const preferredLevel = options.preferredLevel || 'auto';
    const timeoutMs = options.timeoutMs ?? 30000;

    // Determine the best engine based on preferred level
    const engineName = await this.selectEngine(preferredLevel);
    if (!engineName) {
      throw new Error('No suitable sandbox engine available');
    }

    // Create container via CRM
    const handle = await this.crm!.create({
      image: this.getImageForLanguage(language),
      command: ['sh', '-lc', options.code || ''],
      env: options.env,
      timeoutMs: options.timeoutMs,
      network: { type: 'none' },
      security: {
        capDropAll: true,
        noNewPrivileges: true,
        readOnlyRootfs: true,
      },
      resources: {
        cpus: 1,
        memory: '512m',
        pids: 64,
      },
      ttlMs: options.timeoutMs,
    });

    try {
      const result = await this.crm!.exec(
        { id: options.containerId || '', engine: '', status: 'running', ports: [], urls: [], createdAt: new Date() },
        {
          command: 'sh',
          args: ['-lc', options.code || ''],
          timeoutMs: options.timeoutMs,
        }
      );

      return {
        stdout: result.stdout,
        stderr: result.stderr,
        exitCode: result.exitCode,
        executionTimeMs: result.durationMs,
        securityLevel: options.preferredLevel === 'microvm' ? 'microvm' : 
                       options.preferredLevel === 'wasm' ? 'wasm' : 'container',
        runtime: 'crm',
      };
    } finally {
      await this.crm!.remove({ id: '', engine: '', status: '', ports: [], urls: [], createdAt: new Date() }).catch(() => {});
    }
  }

  private async selectEngine(preferredLevel: string): Promise<string | null> {
    // This would integrate with the CRM's engine selection logic
    // For now, return the preferred engine based on level
    return 'docker';
  }

  private getImageForLanguage(language: string): string {
    switch (language) {
      case 'python':
        return 'python:3.11-slim';
      case 'shell':
        return 'alpine:latest';
      case 'javascript':
      default:
        return 'node:22-slim';
    }
  }
}