import type { ToolDefinition } from '../../../domain/providers/domain/ports/ILanguageModelProvider.js';
import { BaseTool } from './BaseTool.js';
import { TOOL_DECLARATIVE_METADATA_KEY, type ToolDeclarativeMetadata } from './ToolDeclarativeMetadata.js';
import {
  memoryLifecycleInputSchema,
  providerLatencyInputSchema,
  systemAuditInputSchema,
  systemBackupInputSchema,
  systemTelemetryInputSchema,
  type IBackupPort,
  type ILogReaderPort,
  type IMemoryLifecyclePort,
  type IProviderLatencyPort,
  type ISystemAuditPort,
  type ISystemHealthPort,
} from '../ports/OperationalToolPorts.js';

function formatToolError(message: string): string {
  return JSON.stringify({ ok: false, error: message });
}

function formatToolSuccess(payload: Record<string, unknown>): string {
  return JSON.stringify({ ok: true, ...payload });
}

export class SystemTelemetryTool extends BaseTool {
  public readonly name = 'system_telemetry';
  public readonly description =
    'Reads live OS hardware metrics (CPU cores, load average, RAM, process footprint, storage capacity) and operational subsystem health without synthetic placeholders.';

  public readonly metadata = {
    [TOOL_DECLARATIVE_METADATA_KEY]: {
      category: 'system-runtime',
      requiredTrustLevel: 'read_only',
      tags: ['system', 'telemetry', 'hardware', 'health', 'diagnostics'],
      exposure: 'on-demand',
    } satisfies ToolDeclarativeMetadata,
  };

  public readonly parameters: ToolDefinition['parameters'] = {
    type: 'object',
    properties: {
      action: {
        type: 'string',
        enum: ['snapshot', 'resources', 'health'],
        description: 'Telemetry scope to read: snapshot (both), resources (hardware only), or health (subsystems only).',
      },
    },
  };

  public constructor(private readonly healthPort: ISystemHealthPort) {
    super();
  }

  public async execute(args: Record<string, unknown>): Promise<string> {
    const parsed = systemTelemetryInputSchema.safeParse(args);
    if (!parsed.success) {
      return formatToolError(`Invalid system_telemetry input: ${parsed.error.issues[0]?.message ?? 'validation failed'}`);
    }

    const { action } = parsed.data;
    if (action === 'resources') {
      const hardware = await this.healthPort.getHardwareSnapshot();
      return formatToolSuccess({ hardware });
    }
    if (action === 'health') {
      const operational = await this.healthPort.getOperationalSummary();
      return formatToolSuccess({ operational });
    }

    const [hardware, operational] = await Promise.all([
      this.healthPort.getHardwareSnapshot(),
      this.healthPort.getOperationalSummary(),
    ]);
    return formatToolSuccess({ hardware, operational });
  }
}

export class ProviderLatencyTool extends BaseTool {
  public readonly name = 'provider_latency';
  public readonly description =
    'Lists configured model provider endpoints, returns cached latency snapshots, or runs live round-trip HTTP probes to measure provider latency and health.';

  public readonly metadata = {
    [TOOL_DECLARATIVE_METADATA_KEY]: {
      category: 'provider-diagnostics',
      requiredTrustLevel: 'read_only',
      tags: ['providers', 'latency', 'radar', 'network', 'diagnostics'],
      exposure: 'on-demand',
    } satisfies ToolDeclarativeMetadata,
  };

  public readonly parameters: ToolDefinition['parameters'] = {
    type: 'object',
    properties: {
      action: {
        type: 'string',
        enum: ['list_known', 'cached', 'probe', 'probe_all'],
        description: 'Latency operation to perform.',
      },
      providerId: {
        type: 'string',
        description: 'Provider identifier to probe when action is "probe".',
      },
      providerIds: {
        type: 'array',
        items: { type: 'string' },
        description: 'Optional list of provider identifiers when action is "probe_all".',
      },
      timeoutMs: {
        type: 'number',
        description: 'Optional probe timeout in milliseconds (500-30000).',
      },
    },
  };

  public constructor(private readonly latencyPort: IProviderLatencyPort) {
    super();
  }

  public async execute(args: Record<string, unknown>): Promise<string> {
    const parsed = providerLatencyInputSchema.safeParse(args);
    if (!parsed.success) {
      return formatToolError(`Invalid provider_latency input: ${parsed.error.issues[0]?.message ?? 'validation failed'}`);
    }

    const { action, providerId, providerIds, timeoutMs } = parsed.data;
    if (action === 'list_known') {
      return formatToolSuccess({ providers: this.latencyPort.listKnownProviders() });
    }
    if (action === 'cached') {
      return formatToolSuccess({ metrics: this.latencyPort.getCachedMetrics() });
    }
    if (action === 'probe') {
      if (!providerId) {
        return formatToolError('providerId is required when action is "probe".');
      }
      const metric = await this.latencyPort.probeProvider(providerId, timeoutMs);
      return formatToolSuccess({ metric });
    }

    const metrics = await this.latencyPort.probeAllProviders(providerIds, timeoutMs);
    return formatToolSuccess({ metrics });
  }
}

export class SystemBackupTool extends BaseTool {
  public readonly name = 'system_backup';
  public readonly description =
    'Creates, lists, inspects statistics, restores, or deletes real workspace and gateway database backups.';

  public readonly metadata = {
    [TOOL_DECLARATIVE_METADATA_KEY]: {
      category: 'system-storage',
      requiredTrustLevel: 'workspace_write',
      tags: ['backup', 'restore', 'database', 'workspace', 'snapshot'],
      exposure: 'on-demand',
    } satisfies ToolDeclarativeMetadata,
  };

  public readonly parameters: ToolDefinition['parameters'] = {
    type: 'object',
    properties: {
      action: {
        type: 'string',
        enum: ['list', 'create', 'restore', 'delete', 'stats'],
        description: 'Backup operation to perform.',
      },
      scope: {
        type: 'string',
        enum: ['workspace', 'database', 'all'],
        description: 'Target storage scope.',
      },
      name: {
        type: 'string',
        description: 'Label for the new workspace backup when action is "create".',
      },
      sourcePath: {
        type: 'string',
        description: 'Source path to archive for workspace backups.',
      },
      targetPath: {
        type: 'string',
        description: 'Target directory to restore workspace backups into.',
      },
      backupId: {
        type: 'string',
        description: 'Backup identifier for "restore" or "delete".',
      },
      backupType: {
        type: 'string',
        enum: ['full', 'incremental', 'config'],
        description: 'Workspace backup granularity.',
      },
    },
  };

  public constructor(private readonly backupPort: IBackupPort) {
    super();
  }

  public async execute(args: Record<string, unknown>): Promise<string> {
    const parsed = systemBackupInputSchema.safeParse(args);
    if (!parsed.success) {
      return formatToolError(`Invalid system_backup input: ${parsed.error.issues[0]?.message ?? 'validation failed'}`);
    }

    const input = parsed.data;
    if (input.action === 'list') {
      const backups = await this.backupPort.listBackups(input.scope);
      return formatToolSuccess({ backups });
    }
    if (input.action === 'stats') {
      const stats = await this.backupPort.getStats();
      return formatToolSuccess({ stats });
    }
    if (input.action === 'create') {
      const result = await this.backupPort.createBackup({
        scope: input.scope,
        name: input.name,
        sourcePath: input.sourcePath,
        backupType: input.backupType,
      });
      return result.ok
        ? formatToolSuccess({ backups: result.data })
        : formatToolError('error' in result ? result.error : 'Backup creation failed.');
    }

    if (input.action === 'restore' || input.action === 'delete') {
      return this.executeMutatingIdAction({
        action: input.action,
        scope: input.scope,
        backupId: input.backupId,
        targetPath: input.targetPath,
      });
    }
    return formatToolError(`Unsupported action "${String(input.action)}".`);
  }

  private async executeMutatingIdAction(input: {
    readonly action: 'restore' | 'delete';
    readonly scope: 'workspace' | 'database' | 'all';
    readonly backupId?: string;
    readonly targetPath?: string;
  }): Promise<string> {
    if (!input.backupId) {
      return formatToolError(`backupId is required when action is "${input.action}".`);
    }
    if (input.scope === 'all') {
      return formatToolError('Specify scope "workspace" or "database" for restore/delete operations.');
    }
    if (input.action === 'restore') {
      const result = await this.backupPort.restoreBackup({
        scope: input.scope,
        backupId: input.backupId,
        targetPath: input.targetPath,
      });
      return result.ok
        ? formatToolSuccess(result.data)
        : formatToolError('error' in result ? result.error : 'Backup operation failed.');
    }

    const result = await this.backupPort.deleteBackup({
      scope: input.scope,
      backupId: input.backupId,
    });
    return result.ok
      ? formatToolSuccess(result.data)
      : formatToolError('error' in result ? result.error : 'Backup deletion failed.');
  }
}

export class MemoryLifecycleTool extends BaseTool {
  public readonly name = 'memory_lifecycle';
  public readonly description =
    'Executes real memory consolidation sweeps (Dreams), inspects dreaming phases, or imports user-model documents into persistent memory.';

  public readonly metadata = {
    [TOOL_DECLARATIVE_METADATA_KEY]: {
      category: 'memory-lifecycle',
      requiredTrustLevel: 'workspace_write',
      tags: ['memory', 'dreams', 'import', 'consolidation'],
      exposure: 'on-demand',
    } satisfies ToolDeclarativeMetadata,
  };

  public readonly parameters: ToolDefinition['parameters'] = {
    type: 'object',
    properties: {
      action: {
        type: 'string',
        enum: ['dream_sweep', 'dream_phase_status', 'import_user_model'],
        description: 'Lifecycle action to run.',
      },
      phase: {
        type: 'string',
        enum: ['light', 'deep', 'rem'],
        description: 'Dream phase to evaluate when action is "dream_phase_status".',
      },
      userId: {
        type: 'string',
        description: 'Optional user scope identifier for user-model import.',
      },
    },
  };

  public constructor(private readonly memoryPort: IMemoryLifecyclePort) {
    super();
  }

  public async execute(args: Record<string, unknown>): Promise<string> {
    const parsed = memoryLifecycleInputSchema.safeParse(args);
    if (!parsed.success) {
      return formatToolError(`Invalid memory_lifecycle input: ${parsed.error.issues[0]?.message ?? 'validation failed'}`);
    }

    const { action, phase, userId } = parsed.data;
    if (action === 'dream_sweep') {
      const sweep = await this.memoryPort.runDreamSweep();
      return formatToolSuccess({ sweep });
    }
    if (action === 'import_user_model') {
      const result = await this.memoryPort.importUserModel(userId);
      return formatToolSuccess({ result });
    }

    const status = await this.memoryPort.getDreamPhaseStatus(phase);
    return formatToolSuccess({ status });
  }
}

export class SystemAuditTool extends BaseTool {
  public readonly name = 'system_audit';
  public readonly description =
    'Queries the real runtime change-audit timeline (configuration edits, approval receipts, lifecycle events) and filtered, secret-redacted system logs.';

  public readonly metadata = {
    [TOOL_DECLARATIVE_METADATA_KEY]: {
      category: 'governance-audit',
      requiredTrustLevel: 'read_only',
      tags: ['audit', 'changes', 'logs', 'diagnostics', 'governance'],
      exposure: 'on-demand',
    } satisfies ToolDeclarativeMetadata,
  };

  public readonly parameters: ToolDefinition['parameters'] = {
    type: 'object',
    properties: {
      action: {
        type: 'string',
        enum: ['recent_changes', 'recent_logs'],
        description: 'Audit source to query.',
      },
      limit: {
        type: 'number',
        description: 'Maximum number of entries to return (1-200).',
      },
      level: {
        type: 'string',
        enum: ['all', 'info', 'warn', 'error', 'security'],
        description: 'Log severity filter when action is "recent_logs".',
      },
      category: {
        type: 'string',
        description: 'Optional category filter.',
      },
      query: {
        type: 'string',
        description: 'Optional text substring filter.',
      },
    },
  };

  public constructor(
    private readonly auditPort: ISystemAuditPort,
    private readonly logReaderPort: ILogReaderPort,
  ) {
    super();
  }

  public async execute(args: Record<string, unknown>): Promise<string> {
    const parsed = systemAuditInputSchema.safeParse(args);
    if (!parsed.success) {
      return formatToolError(`Invalid system_audit input: ${parsed.error.issues[0]?.message ?? 'validation failed'}`);
    }

    const { action, limit, level, category, query } = parsed.data;
    if (action === 'recent_logs') {
      const logs = await this.logReaderPort.getRecentLogs({ limit, level, category, query });
      return formatToolSuccess({ logs, count: logs.length });
    }

    const changes = await this.auditPort.listRecentChanges({ limit, category, query });
    return formatToolSuccess({ changes, count: changes.length });
  }
}
