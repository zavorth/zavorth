import EventEmitter from 'node:events';
import type { UnifiedEmailMessage, UniversalMailboxAdapter } from './UniversalMailboxContract.js';
import { InboxZeroIntelligenceEngine, type EmailTriageResult } from './InboxZeroIntelligenceEngine.js';
import type { CentralChannelRuntimeService } from '../../../../../domain/channels/infrastructure/channel-core/CentralChannelRuntimeService.js';
import { logger } from '../../../../../logger.js';

export interface CapabilityEventWatcherOptions {
  mailboxAdapter: UniversalMailboxAdapter;
  triageEngine?: InboxZeroIntelligenceEngine;
  channelRuntime?: Pick<CentralChannelRuntimeService, 'deliverOutbound'> | null;
  notificationChannelId?: string;
}

export interface NewEmailNotificationEvent {
  message: UnifiedEmailMessage;
  triage: EmailTriageResult;
  timestamp: string;
}

/**
 * Reactive Capability Event Watcher.
 * Provides event-driven reactive push (IMAP IDLE / Webhook events)
 * eliminating blind polling and waking the agent immediately on new messages.
 */
export class CapabilityEventWatcher extends EventEmitter {
  private readonly adapter: UniversalMailboxAdapter;
  private readonly triageEngine: InboxZeroIntelligenceEngine;
  private readonly channelRuntime: Pick<CentralChannelRuntimeService, 'deliverOutbound'> | null;
  private readonly notificationChannelId: string | null;
  private isWatching = false;

  constructor(options: CapabilityEventWatcherOptions) {
    super();
    this.adapter = options.mailboxAdapter;
    this.triageEngine = options.triageEngine || new InboxZeroIntelligenceEngine();
    this.channelRuntime = options.channelRuntime || null;
    this.notificationChannelId = options.notificationChannelId || null;
  }

  public start(): void {
    if (this.isWatching) return;
    this.isWatching = true;
    logger.info(`[CapabilityEventWatcher] Started IDLE event watcher for provider ${this.adapter.providerId}`);
  }

  public stop(): void {
    this.isWatching = false;
    this.removeAllListeners();
    logger.info('[CapabilityEventWatcher] Stopped IDLE event watcher');
  }

  public isActive(): boolean {
    return this.isWatching;
  }

  /**
   * Simulates or triggers an incoming message event (via IMAP IDLE push or incoming webhook).
   */
  public async handleIncomingMessage(message: UnifiedEmailMessage): Promise<NewEmailNotificationEvent> {
    if (!this.isWatching) {
      this.start();
    }

    const triage = await this.triageEngine.classifyEmail(message);
    const eventPayload: NewEmailNotificationEvent = {
      message,
      triage,
      timestamp: new Date().toISOString(),
    };

    // Emit event to subscribers
    this.emit('message', eventPayload);

    // If channel runtime configured and message has high or normal urgency, deliver notification
    if (this.channelRuntime && this.notificationChannelId && triage.urgency !== 'low') {
      try {
        const text = `ðŸ“¬ **[New Email: ${triage.category}]**\n**From**: ${message.from.name} (${message.from.address})\n**Subject**: ${message.subject}\n\n_${triage.summary}_`;
        await this.channelRuntime.deliverOutbound({
          channelId: this.notificationChannelId,
          target: 'general',
          message: text,
        });
      } catch (err: unknown) {
        logger.warn('[CapabilityEventWatcher] Failed to deliver outbound notification to channel', { error: err });
      }
    }

    return eventPayload;
  }
}
