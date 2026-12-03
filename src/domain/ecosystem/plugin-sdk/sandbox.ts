/**
 * Zavorth Plugin SDK - Sandbox Permission Guard.
 * Checks declarative permission boundaries for plugins that route privileged
 * actions through this guard. It is NOT process isolation: enforcement happens
 * only where call sites route through the guard methods below.
 *
 * Enforcement coverage (kept in sync with tests/plugin-sdk/PluginSandbox.test.ts):
 * - network.http       → fetch()
 * - filesystem.read    → readFile() (confined to the plugin root)
 * - filesystem.write   → writeFile() (confined to the plugin root)
 * - shell.exec         → exec() (shell-free argv execution)
 * - network.websocket  → assertWebSocket() (permission + scheme/egress check)
 * - middleware.intercept → PluginSdkRegistry.registerMiddleware() (asserted at the call site)
 * The remaining permissions (audio/screen/memory/session) stay cooperative;
 * they cannot be enforced in-process and are tracked as known-unenforced.
 * Install-time gating lives in PluginSandboxPolicyService.
 */

import { execFile } from 'node:child_process';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';

import { logger } from '../../../logger.js';
import { safeFetch } from '../../../domain/security/SafeFetchService.js';
import { UrlSafetyService } from '../../../domain/security/UrlSafetyService.js';
import { publishObservation } from '../../../domain/security/sentinel/SentinelObservationBus.js';
import type { PluginManifest, PluginPermission } from './manifest.js';

export type PluginSandboxOptions = {
  /** Root directory that filesystem operations are confined to. */
  rootDir?: string;
};

export type PluginSandboxExecResult = {
  code: number | null;
  signal: string | null;
  stdout: string;
  stderr: string;
};

export class PluginSandbox {
  private readonly permissions: Set<PluginPermission>;
  private readonly pluginId: string;
  private readonly urlSafety = new UrlSafetyService();
  private readonly rootDir: string;

  constructor(pluginId: string, manifest: PluginManifest, options: PluginSandboxOptions = {}) {
    this.pluginId = pluginId;
    this.permissions = new Set(manifest.permissions || []);
    const home = process.env.ZAVORTH_HOME || process.env.USERPROFILE || process.cwd();
    this.rootDir = path.resolve(options.rootDir || path.join(home, '.zavorth', 'plugins', pluginId));
  }

  public hasPermission(permission: PluginPermission): boolean {
    return this.permissions.has(permission);
  }

  public assertPermission(permission: PluginPermission, actionDescription: string): void {
    if (!this.hasPermission(permission)) {
      const errorMsg = `[Sandbox] Plugin "${this.pluginId}" was denied permission "${permission}" for action: ${actionDescription}.`;
      logger.warn(errorMsg);
      throw new Error(errorMsg);
    }
  }

  /** True when the sandbox can enforce the permission via a call site. */
  public static isEnforced(permission: PluginPermission): boolean {
    return ['network.http', 'filesystem.read', 'filesystem.write', 'shell.exec', 'network.websocket', 'middleware.intercept'].includes(permission);
  }

  public getRootDir(): string {
    return this.rootDir;
  }

  /**
   * Confined file read: permission `filesystem.read`; path must stay inside
   * the plugin root. No parent traversal into the host workspace.
   */
  public async readFile(target: string, encoding: BufferEncoding = 'utf8'): Promise<string> {
    this.assertPermission('filesystem.read', `read file ${target}`);
    const resolved = this.resolveInside(target);
    if (!fs.existsSync(resolved)) {
      throw new Error(`[Sandbox] Path does not exist inside plugin root: ${target}`);
    }
    return fsp.readFile(resolved, encoding);
  }

  /**
   * Confined file write: permission `filesystem.write`; path must stay inside
   * the plugin root. Creates parent directories as needed.
   */
  public async writeFile(target: string, content: string | Uint8Array): Promise<void> {
    this.assertPermission('filesystem.write', `write file ${target}`);
    const resolved = this.resolveInside(target);
    await fsp.mkdir(path.dirname(resolved), { recursive: true });
    await fsp.writeFile(resolved, content);
  }

  /**
   * Guarded process spawn: permission `shell.exec`. Uses execFile (no shell),
   * so no command-string interpolation can escape into the host shell.
   */
  public async exec(command: string, argv: string[] = [], options: { timeoutMs?: number } = {}): Promise<PluginSandboxExecResult> {
    this.assertPermission('shell.exec', `exec ${command}`);
    if (command !== path.basename(command)) {
      throw new Error(`[Sandbox] Absolute/relative command paths are not allowed: ${command}`);
    }
    return new Promise((resolve) => {
      execFile(
        command,
        argv,
        {
          cwd: this.rootDir,
          shell: false,
          timeout: Math.max(1, options.timeoutMs ?? 30_000),
          encoding: 'utf8',
        },
        (error, stdout, stderr) => {
          resolve({
            code: error && typeof error.code === 'number' ? error.code : error ? null : 0,
            signal: error?.signal || null,
            stdout: String(stdout || ''),
            stderr: String(stderr || (error && error.signal ? `signal ${error.signal}` : '')),
          });
        },
      );
    });
  }

  /**
   * WebSocket permission check. Cooperative: the guard validates permission +
   * scheme/egress and the caller then opens the socket with its own client.
   */
  public async assertWebSocket(url: string): Promise<void> {
    this.assertPermission('network.websocket', `websocket connect ${url}`);
    let parsed: URL;
    try {
      parsed = new URL(url);
    } catch {
      throw new Error(`[Sandbox] Invalid websocket URL: ${url}`);
    }
    if (parsed.protocol !== 'ws:' && parsed.protocol !== 'wss:') {
      throw new Error(`[Sandbox] WebSocket requires ws:// or wss:// scheme: ${url}`);
    }
    const security = await this.urlSafety.checkUrl(
      `${parsed.protocol === 'wss:' ? 'https' : 'http'}://${parsed.host}${parsed.pathname}`,
    );
    if (!security.safe) {
      throw new Error(`[Sandbox] WebSocket connect to "${url}" blocked by Egress policy: ${security.reason}`);
    }
  }

  public async fetch(url: string, init?: RequestInit): Promise<Response> {
    this.assertPermission('network.http', `HTTP fetch to ${url}`);

    const security = await this.urlSafety.checkUrl(url);
    // The sandbox keeps its own authority - a plugin is not a persona and does
    // not inherit the agent's domain list. What it shares is the evidence: a
    // plugin probing its boundaries used to be invisible to the whole plane.
    publishObservation({
      category: 'security',
      kind: security.safe ? 'plugin-egress-permitted' : 'plugin-egress-denied',
      summary: `plugin ${this.pluginId} ${security.safe ? 'reached' : 'was refused'} ${url}`,
      detail: { pluginId: this.pluginId, url, reason: security.reason ?? null },
    });
    if (!security.safe) {
      throw new Error(`[Sandbox] Network fetch to "${url}" blocked by Egress policy: ${security.reason}`);
    }

    return safeFetch(url, init, { serviceName: `Plugin:${this.pluginId}` });
  }

  private resolveInside(target: string): string {
    // Plugin packages are authored on every host, so traversal must be judged
    // with both separators regardless of where the sandbox runs. A backslash
    // path is a traversal attempt even on POSIX, where it would otherwise be
    // treated as a filename character.
    const segments = String(target || '').split(/[\\/]+/);
    if (segments.includes('..') || /^[a-zA-Z]:[\\/]/.test(target) || /^\\\\/.test(target)) {
      throw new Error(`[Sandbox] Path escapes plugin root: ${target}`);
    }
    const normalizedTarget = process.platform === 'win32' ? target : String(target).replace(/\\/g, path.sep);
    const resolved = path.resolve(this.rootDir, normalizedTarget);
    if (resolved !== this.rootDir && !resolved.startsWith(this.rootDir + path.sep)) {
      throw new Error(`[Sandbox] Path escapes plugin root: ${target}`);
    }
    return resolved;
  }
}
