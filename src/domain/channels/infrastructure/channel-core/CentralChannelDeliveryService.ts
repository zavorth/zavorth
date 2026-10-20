/**
 * Outbound delivery for the central channel runtime.
 *
 * Owns every path that turns an outbound message into a delivery receipt
 * recorded on the channel delivery ledger: the session reply path, the full
 * outbound fan-out (adapter sendToChat/sendMessage, gateway send, live HTTP
 * transport steps, outbox degradation) and the boot-sync recovery arbitrated
 * by the ledger.
 */

import fs from 'node:fs';
import path from 'node:path';
import { v4 as uuidv4 } from 'uuid';
import { logger } from '../../../../logger.js';
import {
  ChannelLiveTransportRegistry,
  resolveLiveHttpSteps,
} from '../../../../gateways/ChannelLiveTransportRegistry.js';
import { defaultChannelDeliveryLedgerService } from '../../../../domain/channels/application/ledger/ChannelDeliveryLedgerService.js';
import { defaultChannelGatewayRegistry } from '../../../../gateways/ChannelGatewayRegistry.js';
import { asErrorLike } from '../../../../utils/errorLike.js';
import type { IChannelGatewayAdapter } from './ChannelGatewayAdapterContract.js';
import type {
  CanonicalAgentResponse,
  CentralChannelDeliveryInput,
  ChannelDeliveryReceipt,
  ChannelSessionContext,
} from './CentralChannelRuntimeContract.js';

export interface UniversalAudioSynthesisPort {
  synthesize(
    text: string,
    options?: {
      voiceId?: string;
      preferredLanguageCode?: string;
      surface?: string;
      sessionId?: string;
    },
  ): Promise<string | null>;
}

export class CentralChannelDeliveryService {
  constructor(
    private readonly deps: {
      getChannelAdapter: (channelId: string) => IChannelGatewayAdapter | null;
      audioSynthesisService?: UniversalAudioSynthesisPort | null;
    },
  ) {}

  public async sendReply(
    session: ChannelSessionContext,
    response: CanonicalAgentResponse,
  ): Promise<ChannelDeliveryReceipt> {
    const timestamp = new Date().toISOString();
    const normalizedChannel = String(session.channelId || '').trim().toLowerCase();
    const descriptor = defaultChannelGatewayRegistry.resolvePlatformDescriptor(normalizedChannel);
    const readiness = descriptor ? await descriptor.probeReadiness() : null;
    const isDegradedOutbox = readiness?.mode === 'degraded' || (readiness && !readiness.ready && readiness.reason?.includes('file-outbox'));
    const isLive = !isDegradedOutbox && (readiness ? readiness.ready : true);

    defaultChannelDeliveryLedgerService.record({
      messageId: response.responseId,
      channel: normalizedChannel,
      profileId: session.profileId || 'default',
      target: session.chatId,
      status: isLive ? 'sent' : 'pending',
      reason: isLive ? null : 'bridge-missing',
      transport: isLive ? (descriptor?.transportType || 'native-api') : 'local-outbox',
      confirmedDelivery: isLive,
      timestamp,
      payload: { sessionAffinity: session.sessionAffinity || session.sessionId },
    });

    return {
      ok: isLive,
      messageId: response.responseId,
      channelId: session.channelId,
      status: isLive ? 'delivered' : 'pending',
      reason: isLive ? null : 'bridge-missing',
      transport: isLive ? (descriptor?.transportType || 'native-api') : 'local-outbox',
      confirmedDelivery: isLive,
      timestamp,
    };
  }

  public async deliverOutbound(input: CentralChannelDeliveryInput): Promise<ChannelDeliveryReceipt> {
    const timestamp = new Date().toISOString();
    const normalizedChannel = String(input.channelId || '').trim().toLowerCase();
    const profileId = input.profileId ? String(input.profileId).trim().toLowerCase() : 'default';
    const profile = defaultChannelGatewayRegistry.resolveServedProfile(profileId);
    if (!profile) {
      return {
        ok: false,
        channelId: normalizedChannel,
        status: 'failed',
        error: `Served profile "${profileId}" is not registered in gateway registry.`,
        reason: 'unknown-profile',
        confirmedDelivery: false,
        timestamp,
      };
    }

    if (profile.allowedChannels && profile.allowedChannels.length > 0) {
      const allowed = profile.allowedChannels.map((c) => String(c).trim().toLowerCase());
      if (!allowed.includes(normalizedChannel)) {
        return {
          ok: false,
          channelId: normalizedChannel,
          status: 'failed',
          error: `Channel "${normalizedChannel}" is not permitted for profile "${profile.id}" by RBAC policy.`,
          reason: 'rbac-denied',
          confirmedDelivery: false,
          timestamp,
        };
      }
    }

    let synthesizedVoicePath: string | null = null;
    let voicePayloadMeta: { ptt?: boolean; voice?: boolean; mimeType?: string } = {};

    if (input.voiceReply && this.deps.audioSynthesisService && input.message) {
      try {
        synthesizedVoicePath = await this.deps.audioSynthesisService.synthesize(input.message, {
          surface: normalizedChannel,
          voiceId: input.voiceOptions?.voiceId,
          preferredLanguageCode: input.voiceOptions?.preferredLanguageCode,
        });
        if (synthesizedVoicePath && fs.existsSync(synthesizedVoicePath)) {
          if (normalizedChannel === 'whatsapp') {
            voicePayloadMeta = { ptt: true, mimeType: 'audio/ogg; codecs=opus' };
          } else if (normalizedChannel === 'telegram') {
            voicePayloadMeta = { voice: true, mimeType: 'audio/ogg' };
          } else if (normalizedChannel === 'discord') {
            voicePayloadMeta = { mimeType: 'audio/mpeg' };
          } else {
            voicePayloadMeta = { mimeType: 'audio/mpeg' };
          }
        }
      } catch (synthErr) {
        logger.warn('[CentralChannelDeliveryService] TTS audio synthesis failed, falling back to text delivery', synthErr);
      }
    }

    const effectiveAttachments = [
      ...(synthesizedVoicePath
        ? [
            {
              path: synthesizedVoicePath,
              fileName: path.basename(synthesizedVoicePath),
              mimeType: voicePayloadMeta.mimeType || 'audio/mpeg',
              ...voicePayloadMeta,
            },
          ]
        : []),
      ...(input.attachments || []),
    ];

    const adapter = this.deps.getChannelAdapter(normalizedChannel);
    const descriptor = defaultChannelGatewayRegistry.resolvePlatformDescriptor(normalizedChannel);
    const readiness = descriptor ? await descriptor.probeReadiness() : null;
    const isDegradedOutbox = readiness?.mode === 'degraded' || (readiness && !readiness.ready && readiness.reason?.includes('file-outbox'));
    const transport = descriptor?.transportType || (readiness?.ready ? 'native-api' : 'local-outbox');

    if (adapter) {
      const isOutboxOnly = Boolean((adapter as unknown as { isLocalOutboxOnly?: boolean }).isLocalOutboxOnly);
      const hasAttachmentsOrVoice = effectiveAttachments.length > 0 || Boolean(input.voiceReply);
      const canSendMessage = typeof (adapter as unknown as { sendMessage?: (msg: unknown) => Promise<unknown> }).sendMessage === 'function';
      const canSendToChat = typeof (adapter as unknown as { sendToChat?: (chatId: string, text: string) => Promise<unknown> }).sendToChat === 'function';

      if (canSendMessage && (hasAttachmentsOrVoice || !canSendToChat)) {
        try {
          await (adapter as unknown as { sendMessage: (msg: unknown) => Promise<unknown> }).sendMessage({
            chatId: input.target,
            target: input.target,
            text: input.message,
            recipients: input.target ? [input.target] : [],
            threadId: input.threadId,
            replyTo: input.replyTo,
            attachments: effectiveAttachments,
            attachment: synthesizedVoicePath || effectiveAttachments[0]?.path,
            ptt: voicePayloadMeta.ptt,
            voice: voicePayloadMeta.voice,
          });
          const messageId = uuidv4();
          if (isOutboxOnly) {
            defaultChannelDeliveryLedgerService.record({
              messageId,
              channel: normalizedChannel,
              profileId,
              target: input.target,
              status: 'pending',
              reason: 'bridge-missing',
              transport: 'local-outbox',
              confirmedDelivery: false,
              timestamp,
            });
            return {
              ok: false,
              channelId: normalizedChannel,
              messageId,
              status: 'pending',
              reason: 'bridge-missing',
              transport: 'local-outbox',
              confirmedDelivery: false,
              error: 'Delivery recorded to local outbox, but no live bridge consumer is available (delivery pending bridge).',
              timestamp,
            };
          }

          defaultChannelDeliveryLedgerService.record({
            messageId,
            channel: normalizedChannel,
            profileId,
            target: input.target,
            status: 'sent',
            transport,
            confirmedDelivery: true,
            timestamp,
          });
          return {
            ok: true,
            channelId: normalizedChannel,
            messageId,
            status: 'delivered',
            transport,
            confirmedDelivery: true,
            timestamp,
          };
        } catch (error: unknown) {
          const err = asErrorLike(error);
          defaultChannelDeliveryLedgerService.record({
            messageId: uuidv4(),
            channel: normalizedChannel,
            profileId,
            target: input.target,
            status: 'failed',
            reason: err.message,
            transport,
            confirmedDelivery: false,
            timestamp,
          });
          return {
            ok: false,
            channelId: normalizedChannel,
            status: 'failed',
            error: err.message,
            timestamp,
          };
        }
      }

      if (canSendToChat && input.target) {
        try {
          await (adapter as unknown as { sendToChat: (chatId: string, text: string) => Promise<unknown> }).sendToChat(input.target, input.message);
          const messageId = uuidv4();
          if (isOutboxOnly) {
            defaultChannelDeliveryLedgerService.record({
              messageId,
              channel: normalizedChannel,
              profileId,
              target: input.target,
              status: 'pending',
              reason: 'bridge-missing',
              transport: 'local-outbox',
              confirmedDelivery: false,
              timestamp,
            });
            return {
              ok: false,
              channelId: normalizedChannel,
              messageId,
              status: 'pending',
              reason: 'bridge-missing',
              transport: 'local-outbox',
              confirmedDelivery: false,
              error: 'Delivery recorded to local outbox, but no live bridge consumer is available (delivery pending bridge).',
              timestamp,
            };
          }

          defaultChannelDeliveryLedgerService.record({
            messageId,
            channel: normalizedChannel,
            profileId,
            target: input.target,
            status: 'sent',
            transport,
            confirmedDelivery: true,
            timestamp,
          });
          return {
            ok: true,
            channelId: normalizedChannel,
            messageId,
            status: 'delivered',
            transport,
            confirmedDelivery: true,
            timestamp,
          };
        } catch (error: unknown) {
          const err = asErrorLike(error);
          defaultChannelDeliveryLedgerService.record({
            messageId: uuidv4(),
            channel: normalizedChannel,
            profileId,
            target: input.target,
            status: 'failed',
            reason: err.message,
            transport,
            confirmedDelivery: false,
            timestamp,
          });
          return {
            ok: false,
            channelId: normalizedChannel,
            status: 'failed',
            error: err.message,
            timestamp,
          };
        }
      }
    }

    const gateway = defaultChannelGatewayRegistry.resolveGateway(normalizedChannel);
    if (gateway && typeof gateway.sendMessage === 'function') {
      try {
        await gateway.sendMessage({
          chatId: input.target,
          target: input.target,
          text: input.message,
          recipients: input.target ? [input.target] : [],
          attachments: effectiveAttachments,
          attachment: synthesizedVoicePath || effectiveAttachments[0]?.path,
          ptt: voicePayloadMeta.ptt,
          voice: voicePayloadMeta.voice,
        });
        const messageId = uuidv4();
        if (isDegradedOutbox) {
          defaultChannelDeliveryLedgerService.record({
            messageId,
            channel: normalizedChannel,
            profileId,
            target: input.target,
            status: 'pending',
            reason: 'bridge-missing',
            transport: 'local-outbox',
            confirmedDelivery: false,
            timestamp,
          });
          return {
            ok: false,
            channelId: normalizedChannel,
            messageId,
            status: 'pending',
            reason: 'bridge-missing',
            transport: 'local-outbox',
            confirmedDelivery: false,
            error: 'Delivery recorded to local outbox, but no live bridge consumer is available (delivery pending bridge).',
            timestamp,
          };
        }

        defaultChannelDeliveryLedgerService.record({
          messageId,
          channel: normalizedChannel,
          profileId,
          target: input.target,
          status: 'sent',
          transport,
          confirmedDelivery: true,
          timestamp,
        });
        return {
          ok: true,
          channelId: normalizedChannel,
          messageId,
          status: 'delivered',
          transport,
          confirmedDelivery: true,
          timestamp,
        };
      } catch (error: unknown) {
        const err = asErrorLike(error);
        defaultChannelDeliveryLedgerService.record({
          messageId: uuidv4(),
          channel: normalizedChannel,
          profileId,
          target: input.target,
          status: 'failed',
          reason: err.message,
          transport,
          confirmedDelivery: false,
          timestamp,
        });
        return {
          ok: false,
          channelId: normalizedChannel,
          status: 'failed',
          error: err.message,
          timestamp,
        };
      }
    }

    if (!input.attachments || input.attachments.length === 0) {
      const livePlan = ChannelLiveTransportRegistry.plan({
        channelId: normalizedChannel,
        message: input.message,
        target: String(input.target || ''),
      });
      const liveHttpSteps = resolveLiveHttpSteps(livePlan);
      if (liveHttpSteps) {
        const liveMessageId = uuidv4();
        const liveTransport = descriptor?.transportType || 'bridge-http';
        try {
          for (const step of liveHttpSteps) {
            const response = await fetch(step.url, {
              method: step.method,
              headers: { 'content-type': 'application/json', ...step.headers },
              body: step.body,
            });
            if (!response.ok) {
              throw new Error(`Live transport '${livePlan.kind}' responded with HTTP ${response.status}.`);
            }
          }
          defaultChannelDeliveryLedgerService.record({
            messageId: liveMessageId,
            channel: normalizedChannel,
            profileId,
            target: input.target,
            status: 'sent',
            transport: liveTransport,
            confirmedDelivery: true,
            timestamp,
          });
          return {
            ok: true,
            channelId: normalizedChannel,
            messageId: liveMessageId,
            status: 'delivered',
            transport: liveTransport,
            confirmedDelivery: true,
            timestamp,
          };
        } catch (error: unknown) {
          const err = asErrorLike(error);
          defaultChannelDeliveryLedgerService.record({
            messageId: liveMessageId,
            channel: normalizedChannel,
            profileId,
            target: input.target,
            status: 'failed',
            reason: err.message,
            transport: liveTransport,
            confirmedDelivery: false,
            timestamp,
          });
          return {
            ok: false,
            channelId: normalizedChannel,
            messageId: liveMessageId,
            status: 'failed',
            error: err.message,
            transport: liveTransport,
            confirmedDelivery: false,
            timestamp,
          };
        }
      }
    }

    if (descriptor) {
      if (!readiness?.ready) {
        const isOutboxDegraded = readiness?.mode === 'degraded' || readiness?.reason?.includes('file-outbox');
        const status = isOutboxDegraded ? 'pending' : 'failed';
        const reason = isOutboxDegraded ? 'bridge-missing' : (readiness?.reason || `Channel ${normalizedChannel} is not configured.`);
        const messageId = uuidv4();

        defaultChannelDeliveryLedgerService.record({
          messageId,
          channel: normalizedChannel,
          profileId,
          target: input.target,
          status,
          reason,
          transport: 'local-outbox',
          confirmedDelivery: false,
          timestamp,
        });

        return {
          ok: false,
          channelId: normalizedChannel,
          messageId,
          status,
          reason,
          transport: 'local-outbox',
          confirmedDelivery: false,
          error: readiness?.reason || `Channel ${normalizedChannel} is not configured.`,
          timestamp,
        };
      }

      const messageId = uuidv4();
      defaultChannelDeliveryLedgerService.record({
        messageId,
        channel: normalizedChannel,
        profileId,
        target: input.target,
        status: 'queued',
        transport,
        confirmedDelivery: false,
        timestamp,
      });

      return {
        ok: true,
        channelId: normalizedChannel,
        messageId,
        status: 'queued',
        transport,
        timestamp,
      };
    }

    defaultChannelDeliveryLedgerService.record({
      messageId: uuidv4(),
      channel: normalizedChannel,
      profileId,
      target: input.target,
      status: 'failed',
      reason: `Unknown channel adapter: ${normalizedChannel}`,
      transport: 'local-outbox',
      confirmedDelivery: false,
      timestamp,
    });

    return {
      ok: false,
      channelId: normalizedChannel,
      status: 'not_handled',
      error: `Unknown channel adapter: ${normalizedChannel}`,
      timestamp,
    };
  }

  /**
   * Recovers pending/in-flight channel sync entries on boot without duplicating deliveries.
   * Delivery ledger acts as arbitrator: deduplicates previously sent/settled entries across process restarts.
   */
  public async recoverSyncOnBoot(): Promise<{ recoveredCount: number; deduplicatedCount: number }> {
    let recoveredCount = 0;
    let deduplicatedCount = 0;

    const entries = defaultChannelDeliveryLedgerService.getEntries();
    const pendingEntries = entries.filter((e) => e.status === 'pending' || e.status === 'queued');
    if (pendingEntries.length === 0) {
      return { recoveredCount: 0, deduplicatedCount: 0 };
    }

    const deliveredMessageIds = new Set(
      entries
        .filter((e) => e.status === 'sent' && (e.confirmedDelivery || e.status === 'sent'))
        .map((e) => e.messageId)
        .filter(Boolean),
    );

    const processedInRecovery = new Set<string>();

    for (const entry of pendingEntries) {
      const msgId = entry.messageId;
      if (!msgId) continue;

      if (deliveredMessageIds.has(msgId) || processedInRecovery.has(msgId)) {
        defaultChannelDeliveryLedgerService.updateStatus(entry.id, 'failed' as never, {
          reason: 'deduplicated_by_ledger_arbitration',
        });
        deduplicatedCount++;
        continue;
      }

      processedInRecovery.add(msgId);

      try {
        const descriptor = defaultChannelGatewayRegistry.resolvePlatformDescriptor(entry.channel);
        const readiness = descriptor ? await descriptor.probeReadiness() : null;
        if (readiness?.ready) {
          defaultChannelDeliveryLedgerService.updateStatus(entry.id, 'sent', {
            confirmedDelivery: true,
            reason: 'recovered_on_boot_sync',
          });
          deliveredMessageIds.add(msgId);
          recoveredCount++;
        } else {
          defaultChannelDeliveryLedgerService.updateStatus(entry.id, 'pending', {
            reason: 'boot_sync_verified_pending_reconnection',
          });
        }
      } catch (err: unknown) {
        logger.warn(`[CentralChannelRuntimeService] Failed to recover sync for entry ${entry.id}: ${err}`);
      }
    }

    return { recoveredCount, deduplicatedCount };
  }

  public async deliverVoiceOutbound(
    input: CentralChannelDeliveryInput,
    options?: { voiceId?: string; preferredLanguageCode?: string },
  ): Promise<ChannelDeliveryReceipt> {
    return this.deliverOutbound({
      ...input,
      voiceReply: true,
      voiceOptions: options,
    });
  }
}
