import type {
  SelfConfigDescription,
  SelfConfigSubsystem,
  SelfConfigValidation,
} from '../../../../../contracts/selfconfig/SelfConfigSubsystemContract.js';
import { logger } from '../../../../../logger.js';
import {
  getChannelPluginHotSwapService,
  type ChannelPluginHotSwapService,
} from '../../../../channels/infrastructure/gateway/ChannelPluginHotSwapService.js';
import {
  getChannelPluginRegistry,
  type ChannelPluginRegistration,
} from '../../../../channels/infrastructure/gateway/ChannelPluginRegistry.js';

const CHANNEL_OPERATIONS = ['enable', 'disable', 'reload'] as const;
type ChannelOperation = (typeof CHANNEL_OPERATIONS)[number];

export interface ChannelsConfigSubsystemOptions {
  /**
   * Resolver for the process-wide hot-swap service. Lazy on purpose: the
   * subsystem is composed at boot, before the swap ports exist, and must
   * never hold a stale reference after the composition root publishes the
   * service.
   */
  readonly hotSwapService?: () => ChannelPluginHotSwapService | null;
}

/**
 * ChannelsConfigSubsystem (P8/S5) — the agentic channel self-knowledge
 * surface. It owns NO channel table and NO activation persistence: the
 * unified plugin registry is the activation truth, the declarative catalog
 * on disk is the crash-safe authority, and the hot-swap service performs the
 * runtime lifecycle. This subsystem only describes that truth and delegates
 * fail-closed operations to it.
 */
export class ChannelsConfigSubsystem implements SelfConfigSubsystem {
  public readonly id = 'channels';
  public readonly sensitivity = 'sensitive' as const;

  private readonly resolveHotSwapService: () => ChannelPluginHotSwapService | null;

  constructor(options: ChannelsConfigSubsystemOptions = {}) {
    this.resolveHotSwapService = options.hotSwapService ?? getChannelPluginHotSwapService;
  }

  public describe(): SelfConfigDescription {
    const channels = this.describeChannels();

    return {
      summary:
        'Reports unified channel plugin activation and delegates enable/disable/reload to the runtime hot-swap service (no token edits, no restart).',
      state: {
        totalChannels: channels.length,
        enabledChannels: channels.filter((channel) => channel.enabled).length,
        runningChannels: channels.filter((channel) => channel.running).length,
        channels,
      },
      changeSchema: {
        type: 'object',
        required: ['operation', 'channelId'],
        properties: {
          operation: {
            type: 'string',
            enum: [...CHANNEL_OPERATIONS],
            description: 'Runtime lifecycle operation applied through the channel hot-swap service.',
          },
          channelId: {
            type: 'string',
            description: 'Id of a plugin registered in the unified channel registry.',
          },
        },
        additionalProperties: false,
      },
    };
  }

  public validate(change: Record<string, unknown>): SelfConfigValidation {
    const errors: string[] = [];
    const operation = typeof change.operation === 'string' ? change.operation.trim() : '';
    const channelId = typeof change.channelId === 'string' ? change.channelId.trim() : '';

    if (!CHANNEL_OPERATIONS.includes(operation as ChannelOperation)) {
      errors.push(`Invalid operation "${operation}". Allowed: enable, disable, reload.`);
    }

    if (!channelId) {
      errors.push('Field "channelId" is required and cannot be empty.');
    } else if (!getChannelPluginRegistry().resolveChannelPlugin(channelId)) {
      errors.push(
        `Channel "${channelId}" is not a registered plugin. Inspect the unified registry with system_introspect before retrying.`,
      );
    }

    return errors.length > 0 ? { ok: false, errors } : { ok: true };
  }

  public async apply(change: Record<string, unknown>): Promise<Record<string, unknown>> {
    const validation = this.validate(change);
    if (!validation.ok) {
      throw new Error(`Validation failed: ${validation.errors.join('; ')}`);
    }

    const operation = String(change.operation).trim() as ChannelOperation;
    const channelId = String(change.channelId).trim();
    const hotSwap = this.resolveHotSwapService();
    if (!hotSwap) {
      throw new Error(
        'Channel hot-swap service is not composed; runtime enable/disable/reload is unavailable (fail-closed).',
      );
    }

    const requestedBy = 'system_config';
    const result = operation === 'enable'
      ? await hotSwap.enableChannelPlugin(channelId, { requestedBy })
      : operation === 'disable'
        ? await hotSwap.disableChannelPlugin(channelId, { requestedBy })
        : await hotSwap.reloadChannelPlugin(channelId, { requestedBy });

    logger.info('[ChannelsConfigSubsystem] Applied channel runtime operation', {
      channelId,
      operation: result.action,
      state: result.state,
      requestedBy,
    });

    return {
      success: true,
      channelId,
      operation: result.action,
      state: result.state,
      message: result.message,
      ...(result.moduleUrl ? { moduleUrl: result.moduleUrl } : {}),
    };
  }

  public snapshot(): Record<string, unknown> {
    return {
      plugins: getChannelPluginRegistry().listChannelPlugins().map((plugin) => ({
        id: plugin.id,
        enabled: plugin.enabled,
        primary: plugin.primary,
      })),
    };
  }

  public async restore(snapshot: Record<string, unknown>): Promise<void> {
    const rawPlugins = snapshot.plugins;
    if (!Array.isArray(rawPlugins)) {
      throw new Error('Invalid channels snapshot: "plugins" must be an array.');
    }

    const current = new Map(
      getChannelPluginRegistry().listChannelPlugins().map((plugin) => [plugin.id, plugin]),
    );
    const desired = new Map<string, boolean>();
    for (const entry of rawPlugins) {
      if (!entry || typeof entry !== 'object') {
        throw new Error('Invalid channels snapshot: every plugin entry must be an object.');
      }
      const id = typeof (entry as { id?: unknown }).id === 'string'
        ? (entry as { id: string }).id.trim()
        : '';
      const enabled = (entry as { enabled?: unknown }).enabled;
      if (!id) {
        throw new Error('Invalid channels snapshot: every plugin entry requires a non-empty "id".');
      }
      if (typeof enabled !== 'boolean') {
        throw new Error(`Invalid channels snapshot: plugin "${id}" requires a boolean "enabled".`);
      }
      if (!current.has(id)) {
        throw new Error(
          `Cannot restore channel activation for "${id}": the plugin is not registered (rollback is fail-closed).`,
        );
      }
      desired.set(id, enabled);
    }

    const hotSwap = this.resolveHotSwapService();
    if (!hotSwap) {
      throw new Error(
        'Channel hot-swap service is not composed; rollback cannot be applied (fail-closed).',
      );
    }

    for (const [id, enabled] of desired) {
      const plugin = current.get(id) as ChannelPluginRegistration;
      if (plugin.enabled === enabled) {
        continue;
      }
      const requestedBy = 'system_config:rollback';
      if (enabled) {
        await hotSwap.enableChannelPlugin(id, { requestedBy });
      } else {
        await hotSwap.disableChannelPlugin(id, { requestedBy });
      }
      logger.info('[ChannelsConfigSubsystem] Rolled back channel activation', {
        channelId: id,
        enabled,
        requestedBy,
      });
    }
  }

  public healthcheck(): boolean {
    return getChannelPluginRegistry().listChannelPlugins().length > 0;
  }

  private describeChannels(): Array<{
    channelId: string;
    label: string;
    enabled: boolean;
    primary: boolean;
    configured: boolean;
    running: boolean;
  }> {
    const hotSwap = this.resolveHotSwapService();
    if (hotSwap) {
      return hotSwap.listSwappablePlugins().map((plugin) => ({
        channelId: plugin.id,
        label: plugin.label,
        enabled: plugin.enabled,
        primary: plugin.primary,
        configured: plugin.configured,
        running: plugin.running,
      }));
    }

    return getChannelPluginRegistry().listChannelPlugins().map((plugin) => ({
      channelId: plugin.id,
      label: plugin.manifest?.label ?? plugin.id,
      enabled: plugin.enabled,
      primary: plugin.primary,
      configured: plugin.configured,
      // Without composed swap ports there is no live transport probe; the
      // registry truth is catalog activation, never a guessed runtime state.
      running: false,
    }));
  }
}
