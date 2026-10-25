import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type {
  CompanionBriefResult,
  ICompanionBriefDeliveryPort,
} from '../../../domain/channels/companion/contracts/CompanionBriefContracts.js';

/** Structural gateway view - satisfied by the channel plugin gateways. */
type OutboxGatewayLike = {
  readonly outboxDirectory: string;
  resolveConfigured(): boolean;
  readonly platform?: unknown;
  readonly name?: unknown;
};

/** Structural registry - satisfied by defaultChannelGatewayRegistry. */
type GatewayRegistryLike = {
  listGateways(): readonly OutboxGatewayLike[];
};

/**
 * Delivers companion messages through the CENTRAL channel system: an
 * outbound envelope is enqueued in every configured channel gateway's
 * outbox and the runtime's OutboxRetryService delivers it with retry -
 * channels stay equal plugins (telegram, discord, whatsapp, anything
 * future) and the companion never knows which one answered. When no
 * channel is configured the delivery fails loudly - never silently.
 */
export class CentralConversationDeliveryAdapter implements ICompanionBriefPort {
  private readonly registry: GatewayRegistryLike;
  private readonly now: () => Date;

  public constructor(deps: { registry: GatewayRegistryLike; now?: () => Date }) {
    this.registry = deps.registry;
    this.now = deps.now ?? (() => new Date());
  }

  public async deliver(brief: CompanionBriefResult, _channelHintIgnored: string): Promise<{ delivered: boolean; channel: string }> {
    const text = this.formatBrief(brief);
    return this.enqueue(text);
  }

  /** Proactive notifications (asks, alerts) - same central path. */
  public async deliverNotification(text: string): Promise<{ delivered: boolean; channel: string }> {
    return this.enqueue(text);
  }

  private async enqueue(text: string): Promise<{ delivered: boolean; channel: string }> {
    const gateways = this.registry.listGateways().filter((gateway) => gateway.resolveConfigured());
    if (gateways.length === 0) {
      throw new Error(
        'NO_CONFIGURED_CHANNEL: no channel gateway is configured, so the companion cannot reach the user. '
        + 'Connect a channel (any of them - they are all equal plugins) and the next cycle delivers.',
      );
    }

    const delivered: string[] = [];
    for (const gateway of gateways) {
      const platform = String(gateway.platform ?? gateway.name ?? 'api');
      const envelope = {
        id: randomUUID(),
        createdAt: this.now().toISOString(),
        platform,
        transport: 'companion-outbox',
        recipients: [] as string[],
        message: text,
        payload: null,
      };
      fs.mkdirSync(gateway.outboxDirectory, { recursive: true });
      fs.writeFileSync(
        path.join(gateway.outboxDirectory, `${envelope.id}.json`),
        JSON.stringify(envelope, null, 2),
        'utf8',
      );
      delivered.push(platform);
    }

    return { delivered: true, channel: delivered.join('+') };
  }

  private formatBrief(brief: CompanionBriefResult): string {
    const header = `📋 Daily Brief (${brief.factsCount} itens) — ${brief.generatedAt}`;
    const body = brief.redactedText.length > 3500
      ? `${brief.redactedText.slice(0, 3500)}\n\n… (resumo completo no dashboard)`
      : brief.redactedText;
    return `${header}\n\n${body}`;
  }
}

/** Structural alias: the brief port shape, delivered centrally. */
export interface ICompanionBriefPort extends ICompanionBriefDeliveryPort {
  deliverNotification(text: string): Promise<{ delivered: boolean; channel: string }>;
}
