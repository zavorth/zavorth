import { ShellNodeHostCommandRunner } from '../../nodes/infrastructure/node-host-capability/NodeHostCapabilityShellCommandRunner.js';
import path from 'path';
import type { NodeMeshCapabilityId } from '../../../contracts/core/NodeMeshContract.js';
import { NODE_HOST_SUPPORTED_CAPABILITY_IDS } from '../../nodes/infrastructure/node-host-capability/NodeHostCapabilityCatalog.js';
import {
  buildExecutionResult,
  normalizeTimeout,
} from '../../nodes/infrastructure/node-host-capability/NodeHostCapabilityExecutionHelpers.js';
import { NodeHostCapabilityFilesystemService } from '../../nodes/infrastructure/node-host-capability/NodeHostCapabilityFilesystemService.js';
import { NodeHostCapabilityHostSurfaceService } from '../../nodes/infrastructure/node-host-capability/NodeHostCapabilityHostSurfaceService.js';
import { NodeHostCapabilityMaintenanceService } from '../../nodes/infrastructure/node-host-capability/NodeHostCapabilityMaintenanceService.js';
import {
  buildScopeViolationResult,
  resolveAllowedPath,
  uniqueNormalizedPaths,
} from '../../nodes/infrastructure/node-host-capability/NodeHostCapabilityPathPolicy.js';

import { detectSensitiveData, redactSensitiveText } from '../../security/SensitiveDataGuard.js';
import { handleFederatedDiscoveryRequest } from '../../../ai-gateway/shared/services/cli-runtime/cliDiscoveryFederation.js';
import { handleRemoteExecRequest } from '../../../ai-gateway/shared/services/cli-runtime/cliDiscoveryRemoteExec.js';
import { logger } from '../../../ai-gateway/shared/utils/logger.js';
import type {
  NodeHostAssignment,
  NodeHostCapabilityRuntime,
  NodeHostCommandRunner,
  NodeHostExecutionResult,
} from '../../nodes/infrastructure/node-host-capability/NodeHostCapabilityTypes.js';

const SYSTEM_RUN_DEFAULT_ALLOWED_BINARIES = [
  'echo',
  'git',
  'git.exe',
  'node',
  'node.exe',
  'npm',
  'npm.cmd',
  'pnpm',
  'pnpm.cmd',
  'python',
  'python.exe',
  'python3',
  'python3.exe',
  'py',
  'py.exe',
  'yarn',
  'yarn.cmd',
];

const SYSTEM_RUN_FORBIDDEN_BINARIES = new Set([
  'bash',
  'bash.exe',
  'bitsadmin',
  'bitsadmin.exe',
  'certutil',
  'certutil.exe',
  'cmd',
  'cmd.exe',
  'curl',
  'curl.exe',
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
  'sh.exe',
  'wget',
  'wget.exe',
]);

const SYSTEM_RUN_CODE_BINARIES = new Set([
  'node',
  'node.exe',
  'npm',
  'npm.cmd',
  'npx',
  'npx.cmd',
  'pnpm',
  'pnpm.cmd',
  'python',
  'python.exe',
  'python3',
  'python3.exe',
  'py',
  'py.exe',
  'yarn',
  'yarn.cmd',
]);

const SYSTEM_RUN_SHELL_META = /[;&|<>`$%]/u;
const SYSTEM_RUN_READ_ONLY_GIT_SUBCOMMANDS = new Set([
  'branch',
  'diff',
  'log',
  'remote',
  'rev-parse',
  'show',
  'status',
]);

type SystemRunPolicyDecision =
  | { ok: true; cwd: string }
  | { ok: false; result: Omit<NodeHostExecutionResult, 'invocationId'> };

export type {
  NodeHostAssignment,
  NodeHostCapabilityRuntime,
  NodeHostCommandRunner,
  NodeHostExecutionResult,
} from '../../nodes/infrastructure/node-host-capability/NodeHostCapabilityTypes.js';
export class NodeHostCapabilityService {
  private readonly now: () => Date;
  private readonly platform: NodeJS.Platform;
  private readonly workspaceRoot: string;
  private readonly tempRoot: string;
  private readonly stateFile: string;
  private readonly allowedRoots: string[];
  private readonly env: NodeJS.ProcessEnv;
  private readonly commandRunner: NodeHostCommandRunner;
  private readonly filesystemService: NodeHostCapabilityFilesystemService;
  private readonly hostSurfaceService: NodeHostCapabilityHostSurfaceService;
  private readonly maintenanceService: NodeHostCapabilityMaintenanceService;

  constructor(runtime: NodeHostCapabilityRuntime = {}) {
    this.now = runtime.now || (() => new Date());
    this.platform = runtime.platform || process.platform;
    this.workspaceRoot = path.resolve(runtime.workspaceRoot || process.cwd());
    this.tempRoot = runtime.tempRoot
      ? path.resolve(runtime.tempRoot)
      : path.resolve(this.workspaceRoot, 'data', 'runtime', 'node-host');
    this.stateFile = runtime.stateFile
      ? path.resolve(runtime.stateFile)
      : path.resolve(this.tempRoot, 'node-host-state.json');
    this.env = runtime.env || process.env;
    this.allowedRoots = uniqueNormalizedPaths([
      ...(Array.isArray(runtime.allowedRoots) ? runtime.allowedRoots : []),
      this.workspaceRoot,
      this.tempRoot,
    ]);
    this.commandRunner = runtime.commandRunner || new ShellNodeHostCommandRunner();
    const serviceRuntime = {
      now: this.now,
      platform: this.platform,
      workspaceRoot: this.workspaceRoot,
      tempRoot: this.tempRoot,
      stateFile: this.stateFile,
      allowedRoots: this.allowedRoots,
      env: this.env,
      commandRunner: this.commandRunner,
    };
    this.filesystemService = new NodeHostCapabilityFilesystemService(serviceRuntime);
    this.hostSurfaceService = new NodeHostCapabilityHostSurfaceService(serviceRuntime);
    this.maintenanceService = new NodeHostCapabilityMaintenanceService(serviceRuntime);
  }

  public async executeAssignment(assignment: NodeHostAssignment): Promise<NodeHostExecutionResult> {
    switch (String(assignment.capabilityId || '').trim()) {
      case 'system.run':
        return buildExecutionResult(assignment.id, await this.runSystemCommand(assignment.payload || null));
      case 'node.maintenance':
        return buildExecutionResult(
          assignment.id,
          await this.runNodeMaintenance(assignment.action, assignment.payload || null),
        );
      case 'browser.proxy':
        return buildExecutionResult(
          assignment.id,
          await this.hostSurfaceService.proxyBrowser(assignment.payload || null),
        );
      case 'device.info':
        return buildExecutionResult(
          assignment.id,
          await this.hostSurfaceService.describeDevice(assignment.payload || null),
        );
      case 'files.read':
        return buildExecutionResult(
          assignment.id,
          await this.filesystemService.readFileFromHost(assignment.payload || null),
        );
      case 'files.write':
        return buildExecutionResult(
          assignment.id,
          await this.filesystemService.writeFileToHost(assignment.payload || null),
        );
      case 'files.watch':
        return buildExecutionResult(
          assignment.id,
          await this.filesystemService.watchFilesFromHost(assignment.payload || null),
        );
      case 'screen.capture':
        return buildExecutionResult(
          assignment.id,
          await this.hostSurfaceService.captureScreen(assignment.payload || null),
        );
      case 'camera.capture':
        return buildExecutionResult(
          assignment.id,
          await this.hostSurfaceService.captureCamera(assignment.payload || null),
        );
      case 'location.read':
        return buildExecutionResult(
          assignment.id,
          await this.hostSurfaceService.readLocation(assignment.payload || null),
        );
      case 'device.confirm':
        return buildExecutionResult(
          assignment.id,
          await this.hostSurfaceService.confirmDeviceAction(assignment.payload || null),
        );
      case 'haptics.vibrate':
        return buildExecutionResult(
          assignment.id,
          await this.hostSurfaceService.vibrateHaptic(assignment.payload || null),
        );
      case 'clipboard.read':
        return buildExecutionResult(
          assignment.id,
          await this.hostSurfaceService.readClipboard(assignment.payload || null),
        );
      case 'clipboard.write':
        return buildExecutionResult(
          assignment.id,
          await this.hostSurfaceService.writeClipboard(assignment.payload || null),
        );
      case 'notifications.send':
        return buildExecutionResult(
          assignment.id,
          await this.hostSurfaceService.sendNotification(assignment.payload || null),
        );
      case 'cli.discover':
        return buildExecutionResult(
          assignment.id,
          await this.runCliDiscover(assignment.payload || null),
        );
      case 'cli.execute':
        return buildExecutionResult(
          assignment.id,
          await this.runCliExecute(assignment.payload || null),
        );
      default:
        return {
          invocationId: assignment.id,
          ok: false,
          resultSummary: `Capability ${assignment.capabilityId} is not implemented on this node host yet.`,
          stderr: `unsupported capability: ${assignment.capabilityId}`,
          exitCode: null,
          data: {
            action: assignment.action,
          },
        };
    }
  }

  public listSupportedCapabilityIds(): NodeMeshCapabilityId[] {
    return [...NODE_HOST_SUPPORTED_CAPABILITY_IDS];
  }

  private async runSystemCommand(
    payload: Record<string, unknown> | null,
  ): Promise<Omit<NodeHostExecutionResult, 'invocationId'>> {
    const command = String(payload?.command || '').trim();
    if (!command) {
      return {
        ok: false,
        resultSummary: 'The system.run invocation did not include payload.command.',
        stdout: null,
        stderr: 'payload.command missing',
        exitCode: null,
        data: null,
      };
    }

    const policy = this.evaluateSystemRunRequest(command, payload);
    if (policy.ok === false) {
      return policy.result;
    }

    const invocation = this.buildSystemRunInvocation(command);
    const result = await this.commandRunner.run(invocation, {
      cwd: policy.cwd,
      timeoutMs: normalizeTimeout(payload?.timeoutMs, 120000),
    });
    const stdout = result.stdout ? redactSensitiveText(result.stdout) : result.stdout;
    const stderr = result.stderr ? redactSensitiveText(result.stderr) : result.stderr;

    return {
      ok: result.ok,
      resultSummary: result.ok ? 'Command executed on the node host.'
        : `Command exited with code ${result.exitCode ?? 'unknown'}.`,
      stdout,
      stderr,
      exitCode: result.exitCode,
      data: {
        command: redactSensitiveText(command),
        cwd: policy.cwd,
      },
    };
  }

  private evaluateSystemRunRequest(command: string, payload: Record<string, unknown> | null): SystemRunPolicyDecision {
    const requestedCwd = String(payload?.cwd || '').trim() || this.workspaceRoot;
    let cwd: string;
    try {
      cwd = resolveAllowedPath({
        targetPath: requestedCwd,
        capabilityId: 'system.run',
        workspaceRoot: this.workspaceRoot,
        allowedRoots: this.allowedRoots,
      });
    } catch (error: unknown) {
      logger.warn('[Node Host Capability] load operation failed', error);
      return {
        ok: false,
        result: buildScopeViolationResult({
          capabilityId: 'system.run',
          targetPath: requestedCwd,
          error,
          workspaceRoot: this.workspaceRoot,
          allowedRoots: this.allowedRoots,
        }),
      };
    }

    const policyError = this.validateSystemRunCommand(command);
    if (policyError) {
      return {
        ok: false,
        result: {
          ok: false,
          resultSummary: 'system.run blocked a command outside the node host zero-trust policy.',
          stdout: null,
          stderr: policyError,
          exitCode: null,
          data: {
            command: redactSensitiveText(command),
            cwd,
          },
        },
      };
    }

    return { ok: true, cwd };
  }

  private validateSystemRunCommand(command: string): string | null {
    if (String(this.env.ZAVORTH_NODE_HOST_SYSTEM_RUN_BREAK_GLASS || '').toLowerCase() === 'true') {
      return null;
    }

    if (command.length > 2000) {
      return 'system.run blocked a command longer than 2000 characters.';
    }
    if (command.includes('\0') || /[\r\n]/u.test(command)) {
      return 'system.run blocked a command with control characters.';
    }
    if (detectSensitiveData(command).length > 0) {
      return 'system.run blocked a raw secret in the command. Use an approved credentials channel.';
    }
    if (SYSTEM_RUN_SHELL_META.test(command)) {
      return 'system.run blocked shell metacharacters. Use simple commands and literal arguments.';
    }

    const parsed = tokenizeSystemRunCommand(command);
    if (parsed.ok === false) {
      return parsed.error;
    }

    const file = parsed.file;
    const binary = path.basename(file).toLowerCase();
    if (file.includes('/') || file.includes('\\')) {
      return 'system.run requires the binary by name, without an absolute or relative path.';
    }
    if (SYSTEM_RUN_FORBIDDEN_BINARIES.has(binary)) {
      return `system.run blocked dangerous binary "${file}".`;
    }
    if (!this.allowedSystemRunBinaries().has(binary)) {
      return `system.run blocked binary "${file}" outside the allowlist. Set ZAVORTH_NODE_HOST_SYSTEM_RUN_ALLOWED_BINARIES to allow it explicitly.`;
    }
    if (binary === 'git' || binary === 'git.exe') {
      const subcommand = String(parsed.args[0] || '').toLowerCase();
      if (subcommand && !SYSTEM_RUN_READ_ONLY_GIT_SUBCOMMANDS.has(subcommand)) {
        return `system.run blocked git ${subcommand}; only read-only subcommands are allowed by default.`;
      }
    }
    if (
      SYSTEM_RUN_CODE_BINARIES.has(binary) &&
      !isVersionOnlySystemRun(parsed.args) &&
      String(this.env.ZAVORTH_NODE_HOST_SYSTEM_RUN_ALLOW_CODE || '').toLowerCase() !== 'true'
    ) {
      return `system.run blocked "${file}" because it can execute code. Set ZAVORTH_NODE_HOST_SYSTEM_RUN_ALLOW_CODE=true only on trusted hosts.`;
    }

    return null;
  }

  private buildSystemRunInvocation(command: string) {
    if (String(this.env.ZAVORTH_NODE_HOST_SYSTEM_RUN_BREAK_GLASS || '').toLowerCase() === 'true') {
      return command;
    }

    const parsed = tokenizeSystemRunCommand(command);
    if (parsed.ok === false) {
      return command;
    }

    const binary = path.basename(parsed.file).toLowerCase();
    if (this.platform === 'win32' && binary === 'echo') {
      return command;
    }

    return {
      label: 'system.run',
      command,
      file: parsed.file,
      args: parsed.args,
    };
  }

  private allowedSystemRunBinaries(): Set<string> {
    const configured = String(this.env.ZAVORTH_NODE_HOST_SYSTEM_RUN_ALLOWED_BINARIES || '').trim();
    const values = configured
      ? configured
          .split(',')
          .map((entry) => entry.trim())
          .filter(Boolean)
      : SYSTEM_RUN_DEFAULT_ALLOWED_BINARIES;
    return new Set(values.map((entry) => entry.toLowerCase()));
  }

  private async runCliDiscover(
    payload: Record<string, unknown> | null,
  ): Promise<Omit<NodeHostExecutionResult, 'invocationId'>> {
    const utterance = String(payload?.utterance || '').slice(0, 300);
    const variants = Array.isArray(payload?.variants)
      ? (payload?.variants as unknown[]).filter((entry): entry is string => typeof entry === "string").slice(0, 12)
      : [];
    if (!utterance && variants.length === 0) {
      return {
        ok: false,
        resultSummary: 'The cli.discover invocation needs payload.utterance or payload.variants.',
        stdout: null,
        stderr: 'missing search input',
        exitCode: null,
        data: null,
      };
    }
    const timeoutMs = normalizeTimeout(payload?.timeoutMs, 20000);
    const budgetMs = normalizeTimeout(payload?.budgetMs, 20000);
    const startedAt = this.now().toISOString();
    const outcome = await handleFederatedDiscoveryRequest(
      { utterance, variants, budgetMs, timeoutMs },
      { nodeLabel: `node-host:${this.platform}` },
    );
    return {
      ok: outcome.error === null,
      resultSummary: outcome.error === null
        ? `Discovery finished on this host with ${outcome.candidates.length} candidate(s).`
        : `Discovery failed on this host: ${outcome.error}.`,
      stdout: null,
      stderr: outcome.error,
      exitCode: outcome.error === null ? 0 : 1,
      data: {
        startedAt,
        platform: outcome.platform,
        candidates: outcome.candidates,
        sourcesQueried: outcome.sourcesQueried,
      },
    };
  }

  private async runCliExecute(
    payload: Record<string, unknown> | null,
  ): Promise<Omit<NodeHostExecutionResult, 'invocationId'>> {
    const outcome = await handleRemoteExecRequest({
      toolId: String(payload?.toolId || ""),
      expectedSha256: typeof payload?.expectedSha256 === "string" ? String(payload?.expectedSha256) : null,
      args: Array.isArray(payload?.args)
        ? payload.args.filter((value): value is string => typeof value === 'string')
        : [],
      timeoutMs: normalizeTimeout(payload?.timeoutMs, 30000),
      requestedBy: typeof payload?.requestedBy === "string" ? String(payload?.requestedBy) : null,
    });
    return {
      ok: outcome.ok,
      resultSummary: outcome.ok
        ? 'Tool executed on this host.'
        : `Tool execution refused or failed: ${outcome.reason || 'unknown'}.`,
      stdout: outcome.stdout || null,
      stderr: outcome.stderr || null,
      exitCode: outcome.exitCode,
      data: {
        timedOut: outcome.timedOut,
        truncated: outcome.truncated,
        reason: outcome.reason,
        executedAt: outcome.executedAt,
      },
    };
  }

  private async runNodeMaintenance(
    action: string,
    payload: Record<string, unknown> | null,
  ): Promise<Omit<NodeHostExecutionResult, 'invocationId'>> {    const normalizedAction = String(action || payload?.mode || payload?.operation || 'doctor')
      .trim()
      .toLowerCase();
    if (normalizedAction === 'doctor') {
      const requestedCapabilities = Array.isArray(payload?.requestedCapabilities)
        ? (payload?.requestedCapabilities as Array<string | null | undefined>)
        : [];
      const report = this.maintenanceService.buildNodeMaintenanceDoctorReport(requestedCapabilities);
      return {
        ok: true,
        resultSummary:
          report.status === 'healthy'
            ? 'Node host doctor found no operational issues.'
            : 'Node host doctor found local issues.',
        stdout: JSON.stringify(report, null, 2),
        stderr: null,
        exitCode: 0,
        data: report as unknown as Record<string, unknown>,
      };
    }

    if (normalizedAction === 'repair') {
      const report = this.maintenanceService.repairNodeMaintenanceState();
      return {
        ok: true,
        resultSummary:
          report.removedResults > 0
            ? `Node host repair removed ${report.removedResults} invalid result(s).`
            : 'Node host repair did not need to change local state.',
        stdout: JSON.stringify(report, null, 2),
        stderr: null,
        exitCode: 0,
        data: report as unknown as Record<string, unknown>,
      };
    }

    return {
      ok: false,
      resultSummary: `node.maintenance does not recognize action ${normalizedAction}.`,
      stdout: null,
      stderr: `unsupported maintenance action: ${normalizedAction}`,
      exitCode: null,
      data: {
        action: normalizedAction,
        supportedActions: ['doctor', 'repair'],
      },
    };
  }
}

function isVersionOnlySystemRun(args: string[]): boolean {
  return args.length === 1 && ['--version', '-v', 'version'].includes(String(args[0] || ''));
}

function tokenizeSystemRunCommand(
  command: string,
): { ok: true; file: string; args: string[] } | { ok: false; error: string } {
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
    return { ok: false, error: 'system.run blocked a command with unclosed quotes.' };
  }
  if (current) {
    tokens.push(current);
  }
  if (tokens.length === 0) {
    return { ok: false, error: 'system.run blocked an empty command.' };
  }

  return {
    ok: true,
    file: tokens[0],
    args: tokens.slice(1),
  };
}
