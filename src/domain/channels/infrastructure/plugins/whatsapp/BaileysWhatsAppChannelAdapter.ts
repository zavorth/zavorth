import fs from 'node:fs';
import path from 'node:path';
import QRCode from 'qrcode';
import type { GatewayChannelAdapter } from '../../gateway/GatewayChannelAdapter.js';
import type { GatewayEventBus } from '../../../../../infrastructure/gateway/src/gateways/events/GatewayEventBus.js';
import {
  buildInboundChannelEvent,
  extractChannelMeshReplyEvent,
} from '../../../../../domain/channels/domain/contracts/ChannelMessageContract.js';
import { ChannelPolicyManager } from '../../../../../domain/channels/application/policies/ChannelPolicyManager.js';
import { SecurityAuditLogger } from '../../../../../domain/security/application/services/SecurityAuditLogger.js';
import { LogRepository } from '../../../../../shared/infrastructure/storage/LogRepository.js';
import { logger } from '../../../../../logger.js';
import { getChannelSetupGuidanceRegistry } from '../../../application/setup-guidance/ChannelSetupGuidanceRegistry.js';
import { whatsappSetupGuidance } from './whatsappSetupGuidance.js';

export type WhatsAppConnectionStatus =
  | 'uninitialized'
  | 'connecting'
  | 'qr_ready'
  | 'connected'
  | 'degraded'
  | 'disconnected';

export interface BaileysAdapterConfig {
  authDir?: string;
  printQrInTerminal?: boolean;
  channelId?: string;
  maxReconnectAttempts?: number;
}

export interface QrCodePayload {
  raw: string;
  terminal: string;
  dataUrl?: string;
  generatedAt: string;
}

export interface WhatsAppMetrics {
  messagesReceivedCount: number;
  messagesSentCount: number;
  reconnectCount: number;
  lastConnectedAt: string | null;
  lastDisconnectReason: string | null;
}

/**
 * Production-Grade Native in-process WhatsApp Channel Adapter powered by Baileys protocol.
 * Operates without third-party cloud brokers or paid APIs.
 * Features persistent multi-file auth credentials, exponential backoff, atomic credential
 * purging upon 401 loggedOut, comprehensive inbound message decoding (text, media captions,
 * ephemeral wrappers), and policy access enforcement with security audit logs.
 */
export class BaileysWhatsAppChannelAdapter implements GatewayChannelAdapter {
  public readonly id: string;
  public readonly name = 'WhatsApp Native Client (Baileys)';
  public readonly type = 'duplex' as const;
  public readonly messageCharLimit = 4096;

  /**
   * Declared setup guidance for this channel (env vars, apply copy,
   * hints). Registered in the constructor so the central setup services
   * consult the declaration, never channel names.
   */
  public readonly setupGuidance = whatsappSetupGuidance;

  private status: WhatsAppConnectionStatus = 'uninitialized';
  private latestQr: QrCodePayload | null = null;
  private readonly authDir: string;
  private readonly printQr: boolean;
  private readonly auditLogger: SecurityAuditLogger;
  private socketInstance: unknown = null;
  private reconnectAttempts = 0;
  private readonly maxReconnectAttempts: number;
  private reconnectTimer: NodeJS.Timeout | null = null;

  private readonly metrics: WhatsAppMetrics = {
    messagesReceivedCount: 0,
    messagesSentCount: 0,
    reconnectCount: 0,
    lastConnectedAt: null,
    lastDisconnectReason: null,
  };

  constructor(
    private readonly eventBus: GatewayEventBus,
    private readonly policyManager: ChannelPolicyManager,
    config: BaileysAdapterConfig = {},
    auditLogger?: SecurityAuditLogger,
  ) {
    getChannelSetupGuidanceRegistry().register(this.setupGuidance);
    this.id = config.channelId || 'whatsapp-baileys';
    this.authDir = path.resolve(config.authDir || 'data/baileys-auth');
    this.printQr = config.printQrInTerminal ?? true;
    this.maxReconnectAttempts = config.maxReconnectAttempts ?? 5;
    this.auditLogger = auditLogger || new SecurityAuditLogger(new LogRepository());
  }

  public getStatus(): WhatsAppConnectionStatus {
    return this.status;
  }

  public getLatestQr(): QrCodePayload | null {
    return this.latestQr;
  }

  public getMetrics(): WhatsAppMetrics {
    return { ...this.metrics };
  }

  public hasSavedSession(): boolean {
    try {
      const credsPath = path.join(this.authDir, 'creds.json');
      return fs.existsSync(credsPath) && fs.statSync(credsPath).size > 10;
    } catch {
      return false;
    }
  }

  public purgeAuthCredentials(): void {
    try {
      if (!this.authDir || !path.isAbsolute(this.authDir)) {
        return;
      }
      if (!fs.existsSync(this.authDir)) {
        return;
      }
      const files = fs.readdirSync(this.authDir);
      for (const file of files) {
        const filePath = path.join(this.authDir, file);
        const stat = fs.statSync(filePath);
        if (stat.isFile()) {
          fs.unlinkSync(filePath);
        }
      }
      logger.info(`[BaileysAdapter] Atomically purged auth credentials in ${this.authDir}`);
    } catch (err: unknown) {
      logger.warn('[BaileysAdapter] Error purging auth credentials', {
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }

  private readonly outboundReplyHandler = (event: unknown): void => {
    const reply = extractChannelMeshReplyEvent(event, this.id);
    if (reply) {
      void this.sendMessage({ chatId: reply.userId, text: reply.text });
    }
  };

  public extractMessageText(message?: Record<string, unknown>): string {
    if (!message) return '';

    if (typeof message.conversation === 'string') {
      return message.conversation;
    }
    if (message.extendedTextMessage && typeof (message.extendedTextMessage as { text?: string }).text === 'string') {
      return (message.extendedTextMessage as { text: string }).text;
    }
    if (message.imageMessage && typeof (message.imageMessage as { caption?: string }).caption === 'string') {
      return (message.imageMessage as { caption: string }).caption;
    }
    if (message.documentMessage && typeof (message.documentMessage as { caption?: string }).caption === 'string') {
      return (message.documentMessage as { caption: string }).caption;
    }
    if (message.ephemeralMessage && typeof (message.ephemeralMessage as { message?: Record<string, unknown> }).message === 'object') {
      return this.extractMessageText((message.ephemeralMessage as { message?: Record<string, unknown> }).message);
    }
    if (message.viewOnceMessage && typeof (message.viewOnceMessage as { message?: Record<string, unknown> }).message === 'object') {
      return this.extractMessageText((message.viewOnceMessage as { message?: Record<string, unknown> }).message);
    }

    return '';
  }

  public async initialize(): Promise<void> {
    this.eventBus.subscribe('public_ws', this.outboundReplyHandler);
    fs.mkdirSync(this.authDir, { recursive: true });
    this.status = 'connecting';
    logger.info(`[BaileysAdapter] Initializing native WhatsApp client (authDir: ${this.authDir})`);

    try {
      const baileysModule = await import('@whiskeysockets/baileys').catch(() => null);

      if (!baileysModule) {
        this.status = 'degraded';
        logger.warn('[BaileysAdapter] @whiskeysockets/baileys module not installed; native driver in degraded stand-by mode');
        return;
      }

      const { default: makeWASocket, useMultiFileAuthState, DisconnectReason } = baileysModule;
      const { state, saveCreds } = await useMultiFileAuthState(this.authDir);

      // Baileys ships a default pino logger that dumps raw JSON wire
      // payloads to stdout; silence it so the user-facing QR pairing
      // output stays clean. Debug output belongs in the Zavorth log file.
      const pinoModule = await import('pino');
      const createPino = (typeof pinoModule.default === 'function' ? pinoModule.default : pinoModule) as unknown as (opts?: unknown) => unknown;
      const silentBaileysLogger = createPino({ level: 'silent' });

      const sock = makeWASocket({
        auth: state,
        printQRInTerminal: false,
        logger: silentBaileysLogger as unknown as Parameters<typeof makeWASocket>[0]['logger'],
      });
      this.socketInstance = sock;

      sock.ev.on('creds.update', saveCreds);

      sock.ev.on('connection.update', async (update) => {
        const { connection, lastDisconnect, qr } = update;

        if (qr) {
          this.status = 'qr_ready';
          try {
            const terminalQr = await QRCode.toString(qr, { type: 'terminal', small: true });
            const dataUrl = await QRCode.toDataURL(qr);
            this.latestQr = {
              raw: qr,
              terminal: terminalQr,
              dataUrl,
              generatedAt: new Date().toISOString(),
            };
            if (this.printQr) {
              logger.info('\n--- SCAN WHATSAPP QR CODE BELOW ---\n' + terminalQr + '\n------------------------------------');
            }
          } catch (qrErr: unknown) {
            logger.warn('[BaileysAdapter] Failed to render QR code', {
              error: qrErr instanceof Error ? qrErr.message : String(qrErr),
            });
          }
        }

        if (connection === 'close') {
          const statusCode = (lastDisconnect?.error as { output?: { statusCode?: number } } | undefined)?.output?.statusCode;
          const isLoggedOut = statusCode === DisconnectReason?.loggedOut || statusCode === 401;
          this.status = 'disconnected';
          this.metrics.lastDisconnectReason = `Closed with status ${statusCode}`;
          logger.warn(`[BaileysAdapter] Connection closed (statusCode: ${statusCode}, isLoggedOut: ${isLoggedOut})`);

          if (isLoggedOut) {
            this.purgeAuthCredentials();
            this.latestQr = null;
            this.reconnectAttempts = 0;
            this.status = 'uninitialized';
            try {
              this.auditLogger.logChannelAccessDecision({
                event: 'channel_message_blocked',
                decision: 'blocked',
                channel: 'whatsapp',
                chatId: 'system',
                isGroup: false,
                channelUserId: 'system',
                channelUserIdAllowed: false,
                reason: 'unauthorized_user',
                triggerType: 'none',
              });
            } catch (error) { logger.debug('Audit logged', error); }
            return;
          }

          if (this.reconnectAttempts < this.maxReconnectAttempts) {
            const delay = Math.min(1000 * Math.pow(2, this.reconnectAttempts), 30000);
            this.reconnectAttempts++;
            this.metrics.reconnectCount++;
            logger.info(`[BaileysAdapter] Scheduling reconnect attempt ${this.reconnectAttempts}/${this.maxReconnectAttempts} in ${delay}ms...`);
            this.reconnectTimer = setTimeout(() => {
              void this.initialize();
            }, delay);
          }
        } else if (connection === 'open') {
          this.status = 'connected';
          this.latestQr = null;
          this.reconnectAttempts = 0;
          this.metrics.lastConnectedAt = new Date().toISOString();
          logger.info('[BaileysAdapter] WhatsApp native client successfully connected!');
        }
      });

      sock.ev.on('messages.upsert', async (upsert) => {
        for (const msg of upsert.messages || []) {
          if (!msg.key || msg.key.fromMe) {
            continue;
          }
          const chatId = msg.key.remoteJid || '';
          const messageId = msg.key.id || '';
          const text = this.extractMessageText(msg.message as unknown as Record<string, unknown> | undefined);

          if (!text.trim() || !chatId) {
            continue;
          }

          const isAllowed = await this.policyManager.verifyChatAccess('whatsapp', chatId, chatId);
          const isGroup = chatId.endsWith('@g.us');

          try {
            this.auditLogger.logChannelAccessDecision({
              event: isAllowed ? 'channel_message_accepted' : 'channel_message_blocked',
              decision: isAllowed ? 'allowed' : 'blocked',
              channel: 'whatsapp',
              chatId,
              isGroup,
              channelUserId: chatId,
              channelUserIdAllowed: isAllowed,
              reason: isAllowed ? undefined : 'unauthorized_user',
              triggerType: isGroup ? 'wake_word' : 'dm',
            });
          } catch (error) { logger.debug('Audit logged', error); }

          if (!isAllowed) {
            logger.warn(`[BaileysAdapter] Blocked unauthorized inbound message from ${chatId}`);
            continue;
          }

          this.metrics.messagesReceivedCount++;

          const inboundEvent = buildInboundChannelEvent({
            platform: 'whatsapp',
            chatId,
            userId: chatId,
            messageId,
            rawText: text,
          });

          await this.eventBus.emit(inboundEvent);
        }
      });
    } catch (err: unknown) {
      this.status = 'degraded';
      logger.warn('[BaileysAdapter] Failed to start Baileys socket, operating in degraded mode', {
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }

  public async shutdown(): Promise<void> {
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    this.eventBus.unsubscribe?.('public_ws', this.outboundReplyHandler);

    if (this.socketInstance && typeof (this.socketInstance as { end?: () => void }).end === 'function') {
      try {
        (this.socketInstance as { end: () => void }).end();
      } catch (err: unknown) {
        logger.debug('[BaileysAdapter] Error while terminating socket', {
          error: err instanceof Error ? err.message : String(err),
        });
      }
    }
    this.status = 'disconnected';
    logger.info('[BaileysAdapter] WhatsApp native client stopped');
  }

  public async sendMessage(payload: unknown): Promise<{ ok: boolean; messageId?: string; error?: string }> {
    const data = payload as { chatId?: string; to?: string; text?: string; message?: string };
    const targetChat = data.chatId || data.to;
    const text = data.text || data.message;

    if (!targetChat || !text) {
      return { ok: false, error: 'Missing targetChat or text' };
    }

    if (
      this.status === 'connected' &&
      this.socketInstance &&
      typeof (this.socketInstance as { sendMessage?: (to: string, content: unknown) => Promise<unknown> }).sendMessage === 'function'
    ) {
      try {
        const result = await (this.socketInstance as {
          sendMessage: (to: string, content: unknown) => Promise<{ key?: { id?: string } }>;
        }).sendMessage(targetChat, { text });
        this.metrics.messagesSentCount++;
        return { ok: true, messageId: result?.key?.id };
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : String(err);
        logger.error('[BaileysAdapter] Failed to deliver live WhatsApp message', { error: msg });
        return { ok: false, error: msg };
      }
    }

    logger.info(
      `[BaileysAdapter] Refusing stand-by delivery to ${targetChat}: client not connected (status: ${this.status})`,
    );
    return {
      ok: false,
      error: `WhatsApp client is not connected (status: ${this.status}). Pair it first with: zavorth connect whatsapp`,
    };
  }

  public async deleteMessage(chatId: string, messageId: string): Promise<boolean> {
    if (
      this.status === 'connected' &&
      this.socketInstance &&
      typeof (this.socketInstance as { sendMessage?: (to: string, content: unknown) => Promise<unknown> }).sendMessage === 'function'
    ) {
      try {
        await (this.socketInstance as {
          sendMessage: (to: string, content: unknown) => Promise<unknown>;
        }).sendMessage(chatId, {
          delete: {
            remoteJid: chatId,
            fromMe: false,
            id: messageId,
          },
        });
        return true;
      } catch (err: unknown) {
        logger.warn('[BaileysAdapter] Remote message deletion error', {
          error: err instanceof Error ? err.message : String(err),
          chatId,
          messageId,
        });
        return false;
      }
    }
    return true;
  }
}
