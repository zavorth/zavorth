import { config } from '../../config/index.js';
import { ModeManager, OperationalMode } from './OperationalMode.js';

/**
 * Describes why an operation was rejected by the active operational mode.
 * The error is deliberately typed so callers (gateway, executor, HTTP surface)
 * can fail closed without parsing human-readable strings.
 */
export class ModeGuardError extends Error {
  public readonly code = 'MODE_INSUFFICIENT';
  public readonly requiredMode: OperationalMode;
  public readonly currentMode: OperationalMode;
  public readonly operation: string;

  public constructor(input: {
    currentMode: OperationalMode;
    requiredMode: OperationalMode;
    operation: string;
    detail?: string;
  }) {
    const detail = input.detail || `Operation '${input.operation}' requires ${input.requiredMode}.`;
    super(
      `${detail} Current mode: ${input.currentMode}. Required mode: ${input.requiredMode}.`,
    );
    this.name = 'ModeGuardError';
    this.currentMode = input.currentMode;
    this.requiredMode = input.requiredMode;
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
 * Policy gate for the active OperationalMode.
 *
 * This is intentionally a policy gate, not a sandbox. It never replaces the
 * physical isolation boundary; it prevents callers from reaching a shell or a
 * destructive tool while the operator has selected a restricted mode.
 */
export class ModeGuard {
  private readonly modeManager: ModeManager;

  public constructor(modeManager?: ModeManager) {
    this.modeManager = modeManager || new ModeManager(
      OperationalMode.WORKSPACE,
      config.operationalModeStateFile || null,
    );
  }

  public getModeManager(): ModeManager {
    return this.modeManager;
  }

  public getMode(): OperationalMode {
    return this.modeManager.getMode();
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

    // Any command execution requires BUILD. READ_ONLY and WORKSPACE can read
    // and write files, but they must never spawn a host shell.
    return this.getOperationBlockReason('exec', 'shell-command');
  }

  public getOperationBlockReason(operationType: string, detail?: string): string | null {
    const operation = String(operationType || '').trim() || 'unknown';
    if (this.modeManager.isSufficientFor(operation)) {
      return null;
    }

    return new ModeGuardError({
      currentMode: this.modeManager.getMode(),
      requiredMode: ModeManager.minimumModeFor(operation),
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
    return new ModeGuardError({
      currentMode: this.modeManager.getMode(),
      requiredMode: ModeManager.minimumModeFor(operation),
      operation,
      detail,
    }).message;
  }

  private toError(reason: string): ModeGuardError {
    const error = new ModeGuardError({
      currentMode: this.modeManager.getMode(),
      requiredMode: ModeManager.minimumModeFor('exec'),
      operation: 'mode-guard',
      detail: reason,
    });
    // Keep a single, stable code while preserving the precise reason.
    return error;
  }
}
