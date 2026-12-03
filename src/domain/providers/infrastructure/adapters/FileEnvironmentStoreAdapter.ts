/**
 * File Environment Store Adapter
 *
 * Implements IEnvironmentStorePort with safe atomic filesystem access,
 * resolving user-local secret configuration outside git tracking.
 */

import * as fs from 'node:fs';
import * as path from 'node:path';
import * as os from 'node:os';
import type { EnvFileSnapshot, IEnvironmentStorePort } from '../../domain/ports/IEnvironmentStorePort.js';

export interface FileEnvironmentStoreAdapterOptions {
  readonly env?: NodeJS.ProcessEnv;
  readonly fsModule?: typeof fs;
  readonly pathModule?: typeof path;
  readonly osModule?: typeof os;
}

export class FileEnvironmentStoreAdapter implements IEnvironmentStorePort {
  private readonly env: NodeJS.ProcessEnv;
  private readonly fileSystem: typeof fs;
  private readonly pathUtil: typeof path;
  private readonly osUtil: typeof os;

  public constructor(options: FileEnvironmentStoreAdapterOptions = {}) {
    this.env = options.env || process.env;
    this.fileSystem = options.fsModule || fs;
    this.pathUtil = options.pathModule || path;
    this.osUtil = options.osModule || os;
  }

  public resolveStateDir(): string {
    const customHome = this.env.ZAVORTH_HOME || this.env.MIMOCODE_HOME;
    if (customHome && customHome.trim()) {
      // Canonical runtime layout: $ZAVORTH_HOME/state is the state dir.
      // Keeping this aligned with bin/lib/zavorth-capabilities.cjs avoids
      // two different setup.local.env files for the same user.
      return this.pathUtil.join(this.pathUtil.resolve(customHome.trim()), 'state');
    }

    if (this.env.ZAVORTH_STATE_DIR && this.env.ZAVORTH_STATE_DIR.trim()) {
      return this.pathUtil.resolve(this.env.ZAVORTH_STATE_DIR.trim());
    }

    const xdgStateHome = this.env.XDG_STATE_HOME || this.pathUtil.join(this.osUtil.homedir(), '.local', 'state');
    return this.pathUtil.join(xdgStateHome, 'zavorth');
  }

  public resolveSetupLocalEnvPath(): string {
    const stateDir = this.resolveStateDir();
    return this.pathUtil.join(stateDir, 'setup.local.env');
  }

  public readEnvFile(filePath: string): EnvFileSnapshot {
    if (!this.fileSystem.existsSync(filePath)) {
      return { path: filePath, exists: false, keys: [] };
    }

    try {
      const content = this.fileSystem.readFileSync(filePath, 'utf8');
      const keys: string[] = [];
      const lines = content.split(/\r?\n/);

      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed || trimmed.startsWith('#')) continue;
        const eqIdx = trimmed.indexOf('=');
        if (eqIdx > 0) {
          const key = trimmed.slice(0, eqIdx).trim();
          if (key) keys.push(key);
        }
      }

      return {
        path: filePath,
        exists: true,
        keys,
        rawContent: content,
      };
    } catch {
      return { path: filePath, exists: false, keys: [] };
    }
  }

  public writeEnvFile(filePath: string, entries: Record<string, string>): void {
    const dir = this.pathUtil.dirname(filePath);
    if (!this.fileSystem.existsSync(dir)) {
      this.fileSystem.mkdirSync(dir, { recursive: true });
    }

    const existing = this.readEnvFile(filePath);
    const existingMap = new Map<string, string>();

    if (existing.rawContent) {
      const lines = existing.rawContent.split(/\r?\n/);
      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed || trimmed.startsWith('#')) continue;
        const eqIdx = trimmed.indexOf('=');
        if (eqIdx > 0) {
          const k = trimmed.slice(0, eqIdx).trim();
          const v = trimmed.slice(eqIdx + 1).trim();
          existingMap.set(k, v);
        }
      }
    }

    for (const [k, v] of Object.entries(entries)) {
      existingMap.set(k, v);
    }

    const outputLines: string[] = [
      '# Zavorth Local Environment Secrets',
      '# Automatically generated or updated by Zavorth Setup',
      '',
    ];

    for (const [k, v] of existingMap.entries()) {
      outputLines.push(`${k}=${v}`);
    }

    outputLines.push('');
    this.fileSystem.writeFileSync(filePath, outputLines.join('\n'), { mode: 0o600 });
  }

  public generateEnvTemplate(filePath: string, recommendedKeys: readonly string[]): string {
    const dir = this.pathUtil.dirname(filePath);
    if (!this.fileSystem.existsSync(dir)) {
      this.fileSystem.mkdirSync(dir, { recursive: true });
    }

    // Never destroy existing user keys when re-running interactive setup.
    const existing = this.readEnvFile(filePath);
    const existingKeyNames = new Set(existing.keys);
    const preservedAssignments: string[] = [];
    if (existing.rawContent) {
      for (const line of existing.rawContent.split(/\r?\n/)) {
        const trimmed = line.trim();
        if (!trimmed || trimmed.startsWith('#')) continue;
        if (trimmed.includes('=')) preservedAssignments.push(line);
      }
    }

    const lines: string[] = [
      '# Zavorth Setup Configuration Template',
      '# Add your provider API keys below and run `zavorth setup apply`',
      '# This file is user-local; never commit it.',
      '',
    ];

    for (const key of recommendedKeys) {
      if (existingKeyNames.has(key)) continue;
      lines.push(`# ${key}=your_api_key_here`);
    }

    if (preservedAssignments.length > 0) {
      lines.push('', '# Existing keys (values stay on disk and are never printed)', ...preservedAssignments);
    }

    lines.push('');
    const content = lines.join('\n');
    this.fileSystem.writeFileSync(filePath, content, { mode: 0o600 });
    return filePath;
  }
}
