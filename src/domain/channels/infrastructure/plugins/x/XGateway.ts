/**
 * XGateway (P9/X) — the X (Twitter) channel: an agent with a public face.
 *
 * Inbound: a poller watches the mentions timeline (the agent's @-name) and
 * hands every mention to the shared spine through onMessageReceived — the
 * same allowlist, audit, and approval gates as every other channel. A
 * mention from an unknown account is still a foreign operator: governed.
 *
 * Outbound: replies addressed to a mention tweet id are posted as public
 * reply tweets (OAuth 1.0a); everything else queues in the outbox like any
 * channel.
 */

import path from 'node:path';
import os from 'node:os';
import { XMentionsClient, type XMention } from './xMentionsClient.js';
import { WebhookGateway, type WebhookGatewayOptions, type WebhookGatewayMode } from '../../../../../infrastructure/gateway/src/gateways/WebhookGateway.js';
import type { ChannelAdapterStatus } from '../../../../../contracts/channel/ChannelMeshContract.js';

export interface XGatewayOptions extends WebhookGatewayOptions {
  mentionsClient?: XMentionsClient;
  pollIntervalMs?: number;
}

export interface XEnvironment {
  bearerToken: string;
  apiKey?: string;
  apiSecret?: string;
  accessToken?: string;
  accessTokenSecret?: string;
  pollIntervalMs: number;
}

/** Reads the channel's own environment surface (no shared-config surgery). */
export function readXEnvironment(env: NodeJS.ProcessEnv = process.env): XEnvironment | null {
  const bearerToken = String(env.X_BEARER_TOKEN ?? '').trim();
  if (!bearerToken) {
    return null;
  }
  const pollIntervalMs = Number(String(env.X_MENTIONS_POLL_MS ?? '30000').trim()) || 30000;
  return {
    bearerToken,
    apiKey: String(env.X_API_KEY ?? '').trim() || undefined,
    apiSecret: String(env.X_API_SECRET ?? '').trim() || undefined,
    accessToken: String(env.X_ACCESS_TOKEN ?? '').trim() || undefined,
    accessTokenSecret: String(env.X_ACCESS_TOKEN_SECRET ?? '').trim() || undefined,
    pollIntervalMs,
  };
}

export class XGateway extends WebhookGateway {
  public readonly id = 'x';
  public readonly name = 'X';
  public readonly type = 'async' as const;
  public readonly mode: WebhookGatewayMode = 'bot-http';

  private readonly mentionsClient: XMentionsClient | null;
  private readonly environment: XEnvironment | null;
  private readonly pollIntervalMs: number;
  private pollTimer: ReturnType<typeof setInterval> | null = null;
  private mentionsCursor: string | null = null;
  private ownUserId: string | null = null;

  constructor(options: XGatewayOptions = {} as XGatewayOptions) {
    const environment = readXEnvironment((options as unknown as Record<string, unknown>).environment as NodeJS.ProcessEnv | undefined);
    super({
      ...options,
      outboxDir: options.outboxDir || path.join(os.tmpdir(), 'zavorth-x-outbox'),
      statusFile: options.statusFile || path.join(os.tmpdir(), 'zavorth-x-status.json'),
    });
    this.environment = environment;
    this.pollIntervalMs = options.pollIntervalMs ?? environment?.pollIntervalMs ?? 30000;
    this.mentionsClient = options.mentionsClient
      ?? (environment ? new XMentionsClient({
        bearerToken: environment.bearerToken,
        apiKey: environment.apiKey,
        apiSecret: environment.apiSecret,
        accessToken: environment.accessToken,
        accessTokenSecret: environment.accessTokenSecret,
      }) : null);
  }

  // ---- base contract ------------------------------------------------------

  protected resolveOutboxDir(): string {
    return path.join(os.tmpdir(), 'zavorth-x-outbox');
  }

  protected resolveStatusFile(): string {
    return path.join(os.tmpdir(), 'zavorth-x-status.json');
  }

  public resolveConfigured(): boolean {
    return this.environment !== null && this.mentionsClient !== null;
  }

  public resolveEnabled(): boolean {
    return this.resolveConfigured();
  }

  public describe(): ChannelAdapterStatus {
    const configured = this.resolveConfigured();
    return {
      ...this.buildDefaultDescribe(),
      webhookPath: '/api/webhooks/x',
      doctorCommand: '/channels doctor x',
      operatorNextStep: configured
        ? 'X mentions poller active; replies post as public tweets.'
        : 'Set X_BEARER_TOKEN (read) and the OAuth 1.0a user context (post) to give the agent a public face.',
    };
  }

  protected extractInboundPayload(webhookPayload: Record<string, unknown>): {
    userId: string;
    chatId: string;
    rawText: string;
    messageId?: string | null;
    isGroup?: boolean;
    fields?: Record<string, unknown>;
  } | null {
    const tweetId = String(webhookPayload.tweetId ?? '').trim();
    const text = String(webhookPayload.text ?? '').trim();
    if (!tweetId || !text) {
      return null;
    }
    return {
      userId: String(webhookPayload.authorUsername ?? webhookPayload.authorId ?? 'x-peer').trim(),
      chatId: tweetId,
      rawText: text,
      messageId: tweetId,
      isGroup: true,
      fields: {
        authorId: String(webhookPayload.authorId ?? ''),
        conversationId: String(webhookPayload.conversationId ?? ''),
      },
    };
  }

  // ---- the mentions poller -------------------------------------------------

  /**
   * One poll tick (public: the interval calls it, tests drive it directly).
   * Each new mention becomes a governed inbound message.
   */
  public async pollMentionsOnce(): Promise<number> {
    if (!this.mentionsClient || !this.resolveConfigured()) {
      return 0;
    }
    if (!this.ownUserId) {
      const me = await this.mentionsClient.getMe();
      if (!me) {
        this.recordError('X API rejected the bearer token.');
        return 0;
      }
      this.ownUserId = me.id;
    }
    const { mentions, newestId } = await this.mentionsClient.listMentions(this.ownUserId, this.mentionsCursor);
    for (const mention of mentions) {
      await this.ingestMention(mention);
    }
    if (newestId) {
      this.mentionsCursor = newestId;
    }
    if (mentions.length > 0) {
      this.markInbound();
    }
    return mentions.length;
  }

  protected async ingestMention(mention: XMention): Promise<void> {
    await this.onMessageReceived({
      tweetId: mention.tweetId,
      text: mention.text,
      authorId: mention.authorId,
      authorUsername: mention.authorUsername,
      conversationId: mention.conversationId,
    });
  }

  public async start(): Promise<void> {
    if (this.resolveConfigured() && !this.pollTimer) {
      this.pollTimer = setInterval(() => {
        void this.pollMentionsOnce().catch(() => {
          // A failed tick never kills the poller; the next tick retries.
        });
      }, this.pollIntervalMs);
    }
  }

  public async stop(): Promise<void> {
    if (this.pollTimer) {
      clearInterval(this.pollTimer);
      this.pollTimer = null;
    }
  }

  // ---- outbound --------------------------------------------------------------

  /**
   * The X delivery law: an unconfigured send persists as a local outbox
   * receipt (the channel law every plugin honors); a configured reply
   * addressed to a mention tweet id posts as a public reply tweet; anything
   * else is an honest failure — there is no delivery path without a tweet
   * target, and a phantom queue entry would be a lie.
   */
  public async sendMessage(
    outboundPayload: Record<string, unknown> | string,
  ): Promise<any> {
    // The channel law: an unconfigured send persists as a local outbox
    // receipt — every channel honors it, x included.
    if (!this.resolveConfigured()) {
      return super.sendMessage(outboundPayload);
    }
    const chatId = String(
      (outboundPayload as Record<string, unknown> | null)?.chatId
        ?? (outboundPayload as Record<string, unknown> | null)?.to
        ?? '',
    ).trim();
    const message =
      typeof outboundPayload === 'string'
        ? outboundPayload
        : String((outboundPayload as Record<string, unknown> | null)?.text ?? '').trim();

    // A chatId that looks like a tweet id (numeric) posts as a reply.
    if (chatId && /^\d{5,}$/.test(chatId) && this.mentionsClient) {
      try {
        const result = await this.mentionsClient.postReply(chatId, message);
        if (result.ok) {
          this.markOutbound();
          return { ok: true, status: 'delivered', transport: 'x:reply' };
        }
        this.recordError(result.reason ?? 'X reply failed.');
        return { ok: false, status: 'failed', transport: 'x:reply', reason: result.reason ?? 'X reply failed.' };
      } catch (error: unknown) {
        const reason = error instanceof Error ? error.message : String(error);
        return { ok: false, status: 'failed', transport: 'x:reply', reason };
      }
    }

    // Anything else has no delivery path on X: replies need a tweet target.
    // Honest failure beats a queue entry that can never go out.
    return {
      ok: false,
      status: 'failed',
      transport: 'x:reply',
      reason: 'X delivery requires a numeric tweet id as the reply target (chatId).',
    };
  }

  /** Diagnostic access (no secrets). */
  public get xPollerState(): { configured: boolean; polling: boolean; cursor: string | null; ownUserId: string | null } {
    return {
      configured: this.resolveConfigured(),
      polling: this.pollTimer !== null,
      cursor: this.mentionsCursor,
      ownUserId: this.ownUserId,
    };
  }
}
