/**
 * SecurityTierGuard — the SecurityTier-native replacement for ModeGuard.
 *
 * Line-by-line parity with the legacy ModeGuard: same tool/command
 * classification sets, same defense-in-depth regexes, same minimum-tier
 * table, same typed-error contract — but the permission axis is SecurityTier
 * instead of the legacy OperationalMode. The tier comes from a provider
 * function so the gateway reads the composed effective tier from the mode
 * system instead of owning a mutable global.
 *
 * The classification sets (COMMAND_TOOLS, WRITE_TOOLS, PRIVILEGED_TOOLS and
 * the privileged/delete command regexes) are defense-in-depth: they prevent
 * a mislabeled tool or shell command from bypassing the tier check even when
 * the tier itself comes from the wrong source.
 */
import { SecurityTier } from '../../../packages/code/shared/src/modes/SecurityTier.js';
import { TIER_RANK } from '../../../packages/code/shared/src/modes/SecurityTier.js';

/**
 * Structurally typed guard contract shared by the legacy ModeGuard and this
 * guard, so the ExecutionGateway can delegate without depending on either
 * concrete class.
 */
export interface TierGuardLike {
  getTier(): SecurityTier;
  getToolBlockReason(toolName: string, args?: Record<string, unknown> | null): string | null;
  getCommandBlockReason(command: string): string | null;
  getOperationBlockReason(operationType: string, detail?: string): string | null;
  getRequestBlockReason(request: { instructions: string[]; dry_run?: boolean }): string | null;
  assertToolAllowed(toolName: string, args?: Record<string, unknown> | null): void;
  assertCommandAllowed(command: string): void;
  assertRequestAllowed(request: { instructions: string[]; dry_run?: boolean }): void;
}

/**
 * Describes why an operation was rejected by the active security tier.
 * The error is deliberately typed so callers (gateway, executor, HTTP
 * surface) can fail closed without parsing human-readable strings.
 */
export class SecurityTierGuardError extends Error {
  public readonly code = 'TIER_INSUFFICIENT';
  public readonly requiredTier: SecurityTier;
  public readonly currentTier: SecurityTier;
  public readonly operation: string;

  public constructor(input: {
    currentTier: SecurityTier;
    requiredTier: SecurityTier;
    operation: string;
    detail?: string;
  }) {
    const detail = input.detail || `Operation '${input.operation}' requires ${input.requiredTier}.`;
    super(
      `${detail} Current tier: ${input.currentTier}. Required tier: ${input.requiredTier}.`,
    );
    this.name = 'SecurityTierGuardError';
    this.currentTier = input.currentTier;
    this.requiredTier = input.requiredTier;
    this.operation = input.operation;
  }
}

const COMMAND_TOOLS = new Set([
  'terminal',
  'terminal_backend',
  'terminal_backends',
  'shell',
  'shell_exec',
  'shell_command',
  'run_command',
  'execute_command',
  'execute_shell',
  'local_shell',
  'bash',
  'zsh',
  'powershell',
  'cmd',
  'pty',
  'codex',
  'codex_cli',
  'gemini_cli',
  'external_executor',
]);

const WRITE_TOOLS = new Set([
  'write_file',
  'create_file',
  'edit_file',
  'apply_patch',
  'file_write',
  'workspace_write',
  'mkdir',
  'create_directory',
]);

const PRIVILEGED_TOOLS = new Set([
  'delete_file',
  'remove_file',
  'delete_directory',
  'sudo',
  'format_disk',
  'registry_write',
  'system_service',
]);

const PRIVILEGED_COMMAND_PATTERN =
  /\b(sudo|doas|runas|shutdown|reboot|mkfs|fdisk|diskpart|format(?:\.com)?|reg\s+delete|net\s+user|takeown|icacls)\b/i;

const DELETE_COMMAND_PATTERN =
  /\b(rm|del|erase|rmdir|rd)\b/i;

/**
 * Minimum tier per operation — the same mapping the legacy
 * ModeManager.minimumModeFor enforced, on the SecurityTier axis.
 */
export function minimumTierFor(operationType: string): SecurityTier {
  switch (operationType) {
    case 'read':
    case 'list':
    case 'search':
    case 'analyze':
      return SecurityTier.ReadOnly;
    case 'write_file':
    case 'create_file':
    case 'edit_file':
    case 'mkdir':
      return SecurityTier.Workspace;
    case 'exec':
    case 'build':
    case 'npm':
    case 'install':
    case 'script':
      return SecurityTier.Execute;
    case 'delete':
    case 'overwrite':
    case 'sudo':
    case 'network':
    case 'rm':
    case 'format':
      return SecurityTier.Privileged;
    default:
      return SecurityTier.Privileged;
  }
}

/**
 * Policy gate for the active SecurityTier.
 *
 * This is intentionally a policy gate, not a sandbox. It never replaces the
 * physical isolation boundary; it prevents callers from reaching a shell or
 * a destructive tool while the effective tier is restricted.
 */
export class SecurityTierGuard implements TierGuardLike {
  public constructor(
    private readonly tierProvider: () => SecurityTier,
  ) {}

  public getTier(): SecurityTier {
    return this.tierProvider();
  }

  public getToolBlockReason(toolName: string, args?: Record<string, unknown> | null): string | null {
    const normalizedTool = String(toolName || '').trim().toLowerCase();
    if (!normalizedTool) {
      return null;
    }

    if (PRIVILEGED_TOOLS.has(normalizedTool)) {
      return this.buildBlockReason('privileged', normalizedTool);
    }

    if (COMMAND_TOOLS.has(normalizedTool)) {
      const command = args ? String(args.command || args.cmd || args.script || '') : '';
      const commandReason = command ? this.getCommandBlockReason(command) : null;
      if (commandReason) {
        return commandReason;
      }
      return this.getOperationBlockReason('exec', normalizedTool);
    }

    if (WRITE_TOOLS.has(normalizedTool)) {
      return this.getOperationBlockReason('write_file', normalizedTool);
    }

    return null;
  }

  public getCommandBlockReason(command: string): string | null {
    const normalizedCommand = String(command || '').trim();
    if (!normalizedCommand) {
      return null;
    }

    if (PRIVILEGED_COMMAND_PATTERN.test(normalizedCommand)) {
      return this.buildBlockReason('privileged', 'shell-command');
    }

    if (DELETE_COMMAND_PATTERN.test(normalizedCommand)) {
      return this.buildBlockReason('privileged', 'shell-command');
    }

    // Any command execution requires Execute. ReadOnly and Workspace can
    // read and write files, but they must never spawn a host shell.
    return this.getOperationBlockReason('exec', 'shell-command');
  }

  public getOperationBlockReason(operationType: string, detail?: string): string | null {
    const operation = String(operationType || '').trim() || 'unknown';
    const currentTier = this.tierProvider();
    const requiredTier = minimumTierFor(operation);
    if (TIER_RANK[currentTier] >= TIER_RANK[requiredTier]) {
      return null;
    }

    return new SecurityTierGuardError({
      currentTier,
      requiredTier,
      operation,
      detail,
    }).message;
  }

  public getRequestBlockReason(request: {
    instructions: string[];
    dry_run?: boolean;
  }): string | null {
    if (request.dry_run === true) {
      return null;
    }

    for (const command of request.instructions || []) {
      const reason = this.getCommandBlockReason(command);
      if (reason) {
        return reason;
      }
    }

    return null;
  }

  public assertToolAllowed(toolName: string, args?: Record<string, unknown> | null): void {
    const reason = this.getToolBlockReason(toolName, args);
    if (reason) {
      throw this.toError(reason);
    }
  }

  public assertCommandAllowed(command: string): void {
    const reason = this.getCommandBlockReason(command);
    if (reason) {
      throw this.toError(reason);
    }
  }

  public assertRequestAllowed(request: {
    instructions: string[];
    dry_run?: boolean;
  }): void {
    const reason = this.getRequestBlockReason(request);
    if (reason) {
      throw this.toError(reason);
    }
  }

  private buildBlockReason(operation: string, detail: string): string {
    return new SecurityTierGuardError({
      currentTier: this.tierProvider(),
      requiredTier: minimumTierFor(operation),
      operation,
      detail,
    }).message;
  }

  private toError(reason: string): SecurityTierGuardError {
    // Keep a single, stable code while preserving the precise reason.
    return new SecurityTierGuardError({
      currentTier: this.tierProvider(),
      requiredTier: minimumTierFor('exec'),
      operation: 'tier-guard',
      detail: reason,
    });
  }
}

/** Standalone default: workspace tier, fail-closed — what `new ModeGuard()` used to be. */
export const defaultTierGuard: TierGuardLike = new SecurityTierGuard(() => SecurityTier.Workspace);
