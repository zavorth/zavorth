import type {
  SelfConfigDescription,
  SelfConfigSubsystem,
  SelfConfigValidation,
} from '../../../../../contracts/selfconfig/SelfConfigSubsystemContract.js';
import { getChannelPluginRegistry } from '../../../../../domain/channels/infrastructure/gateway/ChannelPluginRegistry.js';
import {
  getChannelPluginHotSwapService,
  type ChannelPluginHotSwapService,
} from '../../../../../domain/channels/infrastructure/gateway/ChannelPluginHotSwapService.js';
import { logger } from '../../../../../logger.js';

export interface ChannelsConfigSubsystemOptions {
  /**
   * P8/S5: the runtime hot-swap service seam. The default resolves the
   * composed process singleton; tests inject a stub. Absent service = the
   * describe view still reads the unified registry (identity truth), but
   * apply/restore fail closed with a precise error.
   */
  readonly hotSwapService?: () => ChannelPluginHotSwapService | null;
}

/**
 * ChannelsConfigSubsystem (P8/S5 — delegate form).
 *
 * This subsystem is the "channels" surface of system_config. It owns NO
 * channel state: identity comes from the unified plugin registry, activation
 * from the declarative catalog on disk (through the hot-swap service, which
 * persists and revalidates it), and the live-transport view from the
 * hot-swap wiring. The pre-S5 version kept a stale hardcoded five-channel
 * map with its own persistence file — a second truth that never reached the
 * real channels; it is extinct.
 */
export class ChannelsConfigSubsystem implements SelfConfigSubsystem {
  public readonly id = 'channels';
  public readonly sensitivity = 'sensitive' as const;

  private readonly resolveHotSwap: () => ChannelPluginHotSwapService | null;

  constructor(options?: ChannelsConfigSubsystemOptions) {
    this.resolveHotSwap = options?.hotSwapService ?? getChannelPluginHotSwapService;
  }

  public describe(): SelfConfigDescription {
    const hotSwap = this.safeHotSwap();
    const runningById = new Map(
      (hotSwap?.listSwappablePlugins() ?? []).map((view) => [view.id, view.running]),
    );
    const list = getChannelPluginRegistry().listChannelPlugins().map((registration) => ({
      channelId: registration.id,
      name: registration.manifest?.label ?? registration.id,
      enabled: registration.enabled,
      primary: registration.primary,
      configured: registration.configured,
      running: runningById.get(registration.id) ?? registration.enabled,
    }));

    return {
      summary:
        'Runtime channel activation through the declarative plugin catalog: enable/disable any registered channel plugin (persisted crash-safe, transport stopped/started at runtime). Credentials are referenced by env-ref in each plugin manifest; tokens are never stored here.',
      state: {
        totalChannels: list.length,
        enabledChannels: list.filter((c) => c.enabled).length,
        runningChannels: list.filter((c) => c.running).length,
        channels: list,
      },
      changeSchema: {
        type: 'object',
        required: ['operation', 'channelId'],
        properties: {
          operation: {
            type: 'string',
            enum: ['enable', 'disable', 'reload'],
            description:
              'Runtime lifecycle operation through the channel hot-swap service: enable = activate in the declarative catalog + start transport; disable = stop transport + deactivate; reload = cache-busted re-import of the plugin module (code swap, activation untouched).',
          },
          channelId: {
            type: 'string',
            description: 'Registered channel plugin id (see state.channels for the live list).',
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

    if (operation !== 'enable' && operation !== 'disable' && operation !== 'reload') {
      errors.push(`Invalid operation "${operation}". Allowed: enable, disable, reload.`);
    }
    if (!channelId) {
      errors.push('Field "channelId" is required and cannot be empty.');
    } else if (!getChannelPluginRegistry().resolveChannelPlugin(channelId)) {
      errors.push(
        `Channel "${channelId}" is not a registered plugin. Call system_introspect (category "channel") for the live list of registered channel plugins.`,
      );
    }

    return errors.length > 0 ? { ok: false, errors } : { ok: true };
  }

  public async apply(change: Record<string, unknown>): Promise<Record<string, unknown>> {
    const validation = this.validate(change);
    if (!validation.ok) {
      throw new Error(`Validation failed: ${validation.errors.join('; ')}`);
    }

    const operation = String(change.operation).trim() as 'enable' | 'disable' | 'reload';
    const channelId = String(change.channelId).trim();
    const hotSwap = this.requireHotSwap();

    const result = operation === 'enable'
      ? await hotSwap.enableChannelPlugin(channelId, { requestedBy: 'system_config' })
      : operation === 'disable'
        ? await hotSwap.disableChannelPlugin(channelId, { requestedBy: 'system_config' })
        : await hotSwap.reloadChannelPlugin(channelId, { requestedBy: 'system_config' });

    logger.info('[ChannelsConfigSubsystem] Channel lifecycle applied through the hot-swap service', {
      channelId,
      operation,
      state: result.state,
    });

    return {
      success: true,
      channelId,
      operation,
      state: result.state,
      message: result.message,
      ...(result.moduleUrl ? { moduleUrl: result.moduleUrl } : {}),
    };
  }

  public snapshot(): Record<string, unknown> {
    // The activation truth for rollback: the unified registry view of the
    // declarative catalog (the catalog file on disk is the real store).
    return {
      plugins: getChannelPluginRegistry().listChannelPlugins().map((registration) => ({
        id: registration.id,
        enabled: registration.enabled,
      })),
    };
  }

  public async restore(snapshot: Record<string, unknown>): Promise<void> {
    const plugins = Array.isArray(snapshot.plugins)
      ? (snapshot.plugins as Array<{ id?: unknown; enabled?: unknown }>)
      : [];
    const hotSwap = this.requireHotSwap();
    for (const entry of plugins) {
      const id = typeof entry.id === 'string' ? entry.id : '';
      const enabled = entry.enabled === true;
      const current = getChannelPluginRegistry().isChannelPluginEnabled(id);
      if (!id || current === enabled) continue;
      // Rollback path: flip back through the same runtime service.
      if (enabled) {
        await hotSwap.enableChannelPlugin(id, { requestedBy: 'system_config:rollback' });
      } else {
        await hotSwap.disableChannelPlugin(id, { requestedBy: 'system_config:rollback' });
      }
    }
  }

  public healthcheck(): boolean {
    return getChannelPluginRegistry().listChannelPlugins().length > 0;
  }

  private safeHotSwap(): ChannelPluginHotSwapService | null {
    try {
      return this.resolveHotSwap();
    } catch {
      return null;
    }
  }

  private requireHotSwap(): ChannelPluginHotSwapService {
    const hotSwap = this.safeHotSwap();
    if (!hotSwap) {
      throw new Error(
        'Channel runtime hot-swap service is not composed; channel activation changes are unavailable in this process (boot the agent runtime first).',
      );
    }
    return hotSwap;
  }
}
