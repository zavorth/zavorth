import { WebhookGateway, type WebhookGatewayOptions, type WebhookGatewayMode } from '../../../../infrastructure/gateway/src/gateways/WebhookGateway.js';
import type { ChannelAdapterStatus } from '../../../../contracts/channel/ChannelMeshContract.js';
import { defineChannelPlugin } from './defineChannelPlugin.js';
import type { ChannelPlugin } from './ChannelPluginContract.js';
import { logger } from '../../../../logger.js';

/**
 * defineWebhookChannel — the CHANNEL KIT for webhook-archetype channels
 * (P8/S2.a): one declarative object generates the ENTIRE plugin — the
 * WebhookGateway subclass (lifecycle, outbox, status, describe, config
 * resolvers) AND the validated ChannelPlugin with an honest manifest.
 *
 * The channel author writes ONLY the unique delta:
 *   - mapInbound: the platform's message shape -> the canonical inbound shape
 *   - isConfigured/outboxDir/statusFile: the channel's config sources
 * Everything else (connect lifecycle, retry/outbox, describe defaults,
 * registration plumbing) is absorbed here.
 *
 * Live sending flows through the central ChannelLiveTransportRegistry (the
 * base WebhookGateway dispatchLive path) exactly as before — the kit adds
 * zero new send paths.
 *
 * The kit RETURNS the assembly; the caller (the channel's register file)
 * registers it. Escape hatch preserved: a channel that outgrows this kit
 * drops to defineChannelPlugin + its own gateway class, with zero loss.
 */

/** The canonical inbound shape every webhook channel must produce. */
export interface WebhookInboundMessage {
  userId: string;
  chatId: string;
  rawText: string;
  messageId?: string | null;
  isGroup?: boolean;
  fields?: Record<string, unknown>;
}

export interface WebhookChannelDefinition {
  id: string;
  label: string;
  /** Optional manifest credential (a reference to the env var that holds it). */
  envRef?: string;
  /** Full credential list override (env-ref references only). */
  credentials?: Array<{ name: string; envRef: string; required: boolean }>;
  /** Optional credential display name (defaults to 'webhook'). */
  credentialName?: string;
  /** Honest capability overrides; webhook archetype defaults apply. */
  capabilities?: {
    editMessages?: boolean;
    interactiveApprovals?: boolean;
    mediaAttachments?: boolean;
  };
  maxMessageLength?: number;
  /** The channel's transport mode (defaults to 'webhook'). */
  mode?: WebhookGatewayMode;
  /** The channel's configuration predicate (its own config source). */
  isConfigured: () => boolean;
  /** The channel's outbox directory resolver (its own config source). */
  outboxDir: () => string;
  /** The channel's status-file resolver (its own config source). */
  statusFile: () => string;
  /** Operator guidance rendered by describe() when unconfigured (derived from the label by default). */
  setupHint?: string;
  /** Operator guidance rendered by describe() when configured (derived from the label by default). */
  readyHint?: string;
  /** The UNIQUE delta: the platform payload -> the canonical inbound shape. */
  mapInbound: (webhookPayload: Record<string, unknown>) => WebhookInboundMessage | null;
}

export interface DefinedWebhookChannel {
  /** The generated WebhookGateway subclass (exportable for barrels/tests). */
  gatewayClass: new (options: WebhookGatewayOptions) => WebhookGateway;
  /** The validated ChannelPlugin (the caller registers it). */
  plugin: ChannelPlugin;
}

export function defineWebhookChannel(definition: WebhookChannelDefinition): DefinedWebhookChannel {
  const id = String(definition.id || '').trim().toLowerCase();
  if (!id) {
    throw new Error('defineWebhookChannel requires a non-empty id');
  }

  class GeneratedWebhookGateway extends WebhookGateway {
    public readonly id = id;
    public readonly name = definition.label;
    public readonly type = 'async' as const;
    public readonly mode: WebhookGatewayMode = definition.mode ?? 'webhook';

    constructor(options: WebhookGatewayOptions) {
      super({
        ...options,
        outboxDir: options.outboxDir || definition.outboxDir(),
        statusFile: options.statusFile || definition.statusFile(),
      });
    }

    public describe(): ChannelAdapterStatus {
      const configured = this.resolveConfigured();
      return {
        ...this.buildDefaultDescribe(),
        webhookPath: `/api/webhooks/${id}`,
        doctorCommand: `/channels doctor ${id}`,
        operatorNextStep: configured
          ? (definition.readyHint ?? `${definition.label} configured. Ready to send messages.`)
          : (definition.setupHint ?? `Configure the ${definition.label} credentials to enable.`),
      };
    }

    public resolveConfigured(): boolean {
      try {
        return definition.isConfigured() === true;
      } catch {
        return false;
      }
    }

    public resolveEnabled(): boolean {
      return this.resolveConfigured();
    }

    protected resolveOutboxDir(): string {
      return definition.outboxDir();
    }

    protected resolveStatusFile(): string {
      return definition.statusFile();
    }

    protected extractInboundPayload(webhookPayload: Record<string, unknown>):
      | { userId: string; chatId: string; rawText: string; messageId?: string | null; isGroup?: boolean; fields?: Record<string, unknown> }
      | null {
      try {
        return definition.mapInbound(webhookPayload);
      } catch {
        // A malformed platform payload degrades to "no message" — the same
        // fail-soft contract the hand-written gateways follow.
        return null;
      }
    }
  }

  const plugin = defineChannelPlugin({
    manifest: {
      id,
      label: definition.label,
      manifestVersion: 1,
      capabilities: {
        sendMessage: true,
        editMessages: definition.capabilities?.editMessages ?? false,
        reactToMessages: false,
        interactiveApprovals: definition.capabilities?.interactiveApprovals ?? false,
        mediaAttachments: definition.capabilities?.mediaAttachments ?? false,
        webhookIngress: true,
        sessionManagement: false,
      },
      ...(definition.maxMessageLength ? { limits: { maxMessageLength: definition.maxMessageLength } } : {}),
      ...(definition.credentials && definition.credentials.length
        ? { credentials: definition.credentials }
        : definition.envRef
          ? {
              credentials: [
                {
                  name: definition.credentialName ?? 'webhook',
                  envRef: definition.envRef,
                  required: true,
                },
              ],
            }
          : {}),
    },
    module: {
      createGateway: (options) => new GeneratedWebhookGateway(options as WebhookGatewayOptions),
      isConfigured: () => {
        try {
          return definition.isConfigured() === true;
        } catch {
          return false;
        }
      },
      // Every kit-born channel carries the universal doctor, generated from
      // its own declaration: configured → healthy with the ready hint,
      // unconfigured → not_applicable with the setup hint as the next step.
      repairPolicy: {
        inspect: () => {
          let configured = false;
          try {
            configured = definition.isConfigured() === true;
          } catch {
            configured = false;
          }
          return {
            status: configured ? 'healthy' : 'not_applicable',
            summary: configured
              ? (definition.readyHint ?? `${definition.label} configured. Ready to send messages.`)
              : (definition.setupHint ?? `Configure the ${definition.label} credentials to enable.`),
            recommendedActions: [],
            nextStep: configured ? null : `zavorth channels ${id}`,
          };
        },
      },
    },
  });

  return { gatewayClass: GeneratedWebhookGateway, plugin };
}
