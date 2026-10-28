import { execFile } from 'child_process';
import crypto from 'crypto';
import { promisify } from 'util';
import { logger } from '../../../logger.js';
import { RuntimeEphemeralShellAdapter } from '../../infrastructure/application/RuntimeEphemeralShellAdapter.js';
import { RuntimeIsolatedShellSidecarService } from '../../infrastructure/application/RuntimeIsolatedShellSidecarService.js';
import { RuntimeIsolationGuardService } from '../../infrastructure/application/RuntimeIsolationGuardService.js';
import { BaseTool } from './BaseTool.js';

const execFileAsync = promisify(execFile);

const DEFAULT_ALLOWED_BINARIES = [
  'git',
  'node',
  'npm',
  'npm.cmd',
  'pnpm',
  'pnpm.cmd',
  'yarn',
  'yarn.cmd',
  'python',
  'python3',
  'py',
  'tsc',
  'tsc.cmd',
];

const FORBIDDEN_SHELL_TOKENS = /[;&|<>`$]/u;
const FORBIDDEN_BINARIES = new Set([
  'bash',
  'bitsadmin',
  'certutil',
  'cmd',
  'cmd.exe',
  'curl',
  'del',
  'erase',
  'powershell',
  'powershell.exe',
  'pwsh',
  'pwsh.exe',
  'reg',
  'reg.exe',
  'rm',
  'sh',
  'wget',
]);

const HOST_CODE_BINARIES = new Set([
  'node',
  'node.exe',
  'python',
  'python.exe',
  'python3',
  'python3.exe',
  'py',
  'py.exe',
  'npm',
  'npm.cmd',
  'npx',
  'npx.cmd',
  'pnpm',
  'pnpm.cmd',
  'yarn',
  'yarn.cmd',
]);

type ParsedCommand =
  | { ok: true; file: string; args: string[] }
  | { ok: false; error: string };

type PolicyDecision =
  | { ok: true }
  | { ok: false; error: string };

type RemoteShellToolOptions = {
  isolationGuard?: RuntimeIsolationGuardService;
  ephemeralAdapter?: Pick<RuntimeEphemeralShellAdapter, 'execute'> | null;
  sidecarAdapter?: Pick<RuntimeIsolatedShellSidecarService, 'execute' | 'isConfigured'> | null;
};

/**
 * Remote shell is intentionally narrow: no subshell, positive allowlist,
 * and audit hash per invocation. Broader host execution must go through
 * governed execution/sandbox flows instead of this interactive tool.
 */
export class RemoteShellTool extends BaseTool {
  public readonly name = 'remote_shell';
  public readonly description = 'Runs allowlisted host commands without a subshell. Shells, pipes, redirection, and downloaders are blocked.';
  private readonly isolationGuard: RuntimeIsolationGuardService;
  private readonly ephemeralAdapter: Pick<RuntimeEphemeralShellAdapter, 'execute'> | null;
  private readonly sidecarAdapter: Pick<RuntimeIsolatedShellSidecarService, 'execute' | 'isConfigured'> | null;

  public readonly parameters = {
    type: 'object' as const,
    properties: {
      command: {
        type: 'string',
        description: 'Allowlisted command without shell metacharacters. E.g. "git status" or "npm test".',
      },
      timeoutMs: {
        type: 'number',
        description: 'Maximum timeout in ms. Default: 10000. Max: 60000.',
      },
      isolationMode: {
        type: 'string',
        enum: ['guarded', 'host', 'ephemeral', 'sidecar'],
        description: 'Optional isolation mode. Use "sidecar" for broad shell access in container/MicroVM; use "ephemeral" for a temporary local workspace.',
      },
      requiredIsolation: {
        type: 'string',
        enum: ['auto', 'container', 'microvm'],
        description: 'When isolationMode=sidecar, requires container or MicroVM. MicroVM never falls back to host/container.',
      },
    },
    required: ['command'],
  };

  constructor(options: RemoteShellToolOptions = {}) {
    super();
    this.isolationGuard = options.isolationGuard || new RuntimeIsolationGuardService();
    this.ephemeralAdapter = options.ephemeralAdapter === null
      ? null
      : options.ephemeralAdapter || new RuntimeEphemeralShellAdapter();
    this.sidecarAdapter = options.sidecarAdapter === null
      ? null
      : options.sidecarAdapter || new RuntimeIsolatedShellSidecarService();
  }

  public async execute(args: Record<string, unknown>): Promise<string> {
    const command = args.command;
    let timeoutMs = Number(args.timeoutMs || 10000);

    if (timeoutMs > 60000) timeoutMs = 60000;
    if (timeoutMs < 1000) timeoutMs = 1000;

    if (!command || typeof command !== 'string') {
      return 'Error: the "command" parameter is required and must be a string.';
    }

    const parsed = this.parseCommand(command);
    if (!parsed.ok) {
      return (parsed as { ok: false; error: string }).error;
    }

    const requestedIsolationMode = this.resolveRequestedIsolationMode(parsed.file, args.isolationMode);
    const wantsSidecar = String(requestedIsolationMode || process.env.ZAVORTH_REMOTE_SHELL_ISOLATION || '')
      .trim()
      .toLowerCase() === 'sidecar';
    const isolationDecision = this.isolationGuard.guard({
      surface: 'remote_shell',
      action: parsed.file,
      argv: [parsed.file, ...parsed.args],
      requestedMode: requestedIsolationMode,
      ephemeralAdapterAvailable: Boolean(this.ephemeralAdapter),
      sidecarAvailable: wantsSidecar ? Boolean(this.sidecarAdapter?.isConfigured()) : false,
    });
    if (!isolationDecision.ok) {
      return `Error: ${isolationDecision.reason}`;
    }

    if (isolationDecision.mode === 'sidecar') {
      return this.executeSidecar(command, timeoutMs, args.requiredIsolation);
    }

    const policy = this.validateCommand(parsed.file, parsed.args, command, isolationDecision.mode);
    if (!policy.ok) {
      return (policy as { ok: false; error: string }).error;
    }

    try {
      const auditHash = crypto
        .createHash('sha256')
        .update(`${isolationDecision.mode}:${command}`)
        .digest('hex')
        .slice(0, 16);
      logger.debug(`[RemoteShell] executing allowlisted binary "${parsed.file}" (audit=${auditHash}, isolation=${isolationDecision.mode})`);

      const { stdout, stderr } =
        isolationDecision.mode === 'ephemeral'
          ? await this.executeEphemeral(parsed.file, parsed.args, timeoutMs, command)
          : await execFileAsync(parsed.file, parsed.args, {
              timeout: timeoutMs,
              cwd: process.cwd(),
              windowsHide: true,
              maxBuffer: 1024 * 1024,
            });

      let output = '';
      if (stdout) output += `[STDOUT]\n${stdout}\n`;
      if (stderr) output += `[STDERR]\n${stderr}\n`;

      if (!output) {
        return 'The command executed successfully and returned no output.';
      }

      if (output.length > 5000) {
        output = `${output.substring(0, 5000)}...\n\n[WARNING: output truncated because it exceeded 5000 characters.]`;
      }

      return output.trim();
    } catch (error: unknown) {const execError = error as {
        code?: unknown;
        stdout?: unknown;
        stderr?: unknown;
        killed?: unknown;
      };
      let errorOutput = `Error while executing "${parsed.file}":\n`;
      errorOutput += `Return Code: ${execError.code ?? 'unknown'}\n`;
      if (execError.stdout) errorOutput += `\n[PARTIAL STDOUT]\n${String(execError.stdout)}`;
      if (execError.stderr) errorOutput += `\n[PARTIAL STDERR]\n${String(execError.stderr)}`;
      if (execError.killed) {
        errorOutput += `\n\n[WARNING: command stopped after timeout (${timeoutMs}ms).]`;
      }
      return errorOutput.trim();
    }
  }

  private validateCommand(
    file: string,
    args: string[],
    originalCommand: string,
    isolationMode: string,
  ): PolicyDecision {
    const binary = file.toLowerCase();
    const commandForTokenScan = originalCommand.replace(/<SecretRef:[A-Za-z0-9_.:-]+>/g, 'SECRET_REF');
    if (FORBIDDEN_SHELL_TOKENS.test(commandForTokenScan)) {
      return {
        ok: false,
        error: 'Error: remote_shell blocked shell metacharacters. Use a structured tool or an allowlisted command without ;, &, |, <, >, `, or $().',
      };
    }
    if (FORBIDDEN_BINARIES.has(binary)) {
      return {
        ok: false,
        error: `Error: binary "${file}" is blocked. Shells, downloaders, and destructive commands are not allowed.`,
      };
    }
    if (!this.allowedBinaries().has(binary)) {
      return {
        ok: false,
        error: `Error: binary "${file}" is not in the allowlist. Configure ZAVORTH_REMOTE_SHELL_ALLOWED_BINARIES to allow it explicitly.`,
      };
    }
    if (
      HOST_CODE_BINARIES.has(binary)
      && isolationMode === 'ephemeral'
      && process.env.ZAVORTH_REMOTE_SHELL_ALLOW_EPHEMERAL_CODE !== 'true'
    ) {
      return {
        ok: false,
        error:
          `Error: "${file}" can execute code or scripts. Use isolationMode="sidecar" ` +
          'or the run_sandbox_code tool; ephemeral code requires ZAVORTH_REMOTE_SHELL_ALLOW_EPHEMERAL_CODE=true.',
      };
    }
    if (
      HOST_CODE_BINARIES.has(binary)
      && isolationMode !== 'sidecar'
      && isolationMode !== 'ephemeral'
      && !(isolationMode === 'host' && process.env.ZAVORTH_REMOTE_SHELL_HOST_BREAK_GLASS === 'true')
    ) {
      return {
        ok: false,
        error:
          `Error: "${file}" can execute code or scripts. Use isolationMode="sidecar" ` +
          'or the run_sandbox_code tool; direct host execution requires isolationMode="host" and ZAVORTH_REMOTE_SHELL_HOST_BREAK_GLASS=true.',
      };
    }
    if (args.some((arg) => arg.length > 2000)) {
      return {
        ok: false,
        error: 'Error: argument too large for remote_shell.',
      };
    }
    return { ok: true };
  }

  private async executeEphemeral(
    file: string,
    args: string[],
    timeoutMs: number,
    command: string,
  ): Promise<{ stdout: string; stderr: string }> {
    if (!this.ephemeralAdapter) {
      throw new Error('Ephemeral adapter unavailable for remote_shell.');
    }

    const result = await this.ephemeralAdapter.execute({
      file,
      args,
      timeoutMs,
      auditSeed: command,
    });
    logger.debug(`[RemoteShell] ephemeral adapter completed (audit=${result.auditId}, cleanup=${result.workspaceRemoved ? 'completed' : 'unknown'})`);
    return {
      stdout: result.stdout,
      stderr: result.stderr,
    };
  }

  private async executeSidecar(
    command: string,
    timeoutMs: number,
    requiredLevel: unknown,
  ): Promise<string> {
    if (!this.sidecarAdapter) {
      throw new Error('Isolated sidecar unavailable for remote_shell.');
    }

    const result = await this.sidecarAdapter.execute({
      command,
      timeoutMs,
      requiredLevel: requiredLevel === 'container' || requiredLevel === 'microvm' ? requiredLevel : 'auto',
    });
    logger.debug(`[RemoteShell] sidecar completed (audit=${result.auditId}, runtime=${result.runtime}, policy=${result.policyLevel})`);

    let output = `Sidecar ${result.policyLevel} (${result.runtime}) - exit code ${result.exitCode} - audit ${result.auditId}\n`;
    output += `Motivo da policy: ${result.policyReason}\n`;
    if (result.stdout) output += `[STDOUT]\n${result.stdout}\n`;
    if (result.stderr) output += `[STDERR]\n${result.stderr}\n`;
    return output.trim();
  }

  private allowedBinaries(): Set<string> {
    const configured = String(process.env.ZAVORTH_REMOTE_SHELL_ALLOWED_BINARIES || '').trim();
    const values = configured
      ? configured.split(',').map((entry) => entry.trim()).filter(Boolean)
      : DEFAULT_ALLOWED_BINARIES;
    return new Set(values.map((entry) => entry.toLowerCase()));
  }

  private resolveRequestedIsolationMode(file: string, requestedMode: unknown): unknown {
    const normalizedRequested = String(requestedMode || '').trim();
    if (normalizedRequested) {
      return normalizedRequested;
    }

    const binary = file.toLowerCase();
    if (
      HOST_CODE_BINARIES.has(binary)
      && process.env.ZAVORTH_REMOTE_SHELL_ALLOW_HOST_CODE_BINARIES !== 'true'
      && this.sidecarAdapter?.isConfigured()
    ) {
      return 'sidecar';
    }

    return requestedMode;
  }

  private parseCommand(command: string): ParsedCommand {
    const tokens: string[] = [];
    let current = '';
    let quote: '"' | "'" | null = null;

    for (let index = 0; index < command.length; index += 1) {
      const char = command[index];
      if ((char === '"' || char === "'") && !quote) {
        quote = char;
        continue;
      }
      if (quote === char) {
        quote = null;
        continue;
      }
      if (!quote && /\s/u.test(char)) {
        if (current) {
          tokens.push(current);
          current = '';
        }
        continue;
      }
      current += char;
    }

    if (quote) {
      return { ok: false, error: 'Error: unclosed quote in command.' };
    }
    if (current) {
      tokens.push(current);
    }
    if (tokens.length === 0) {
      return { ok: false, error: 'Error: empty command.' };
    }

    return {
      ok: true,
      file: tokens[0],
      args: tokens.slice(1),
    };
  }
}
