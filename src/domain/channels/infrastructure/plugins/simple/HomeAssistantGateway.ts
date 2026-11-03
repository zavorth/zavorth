import { config } from '../../../../../shared/config/index.js';
import type { ChannelAdapterStatus } from '../../../../../contracts/channel/ChannelMeshContract.js';
import { WebhookGateway, type WebhookGatewayMode, type WebhookGatewayOptions } from '../../../../../infrastructure/gateway/src/gateways/WebhookGateway.js';
import { asErrorLike } from '../../../../../utils/errorLike.js';

export class HomeAssistantGateway extends WebhookGateway {
  public readonly id = 'home-assistant';
  public readonly name = 'Home Assistant';
  public readonly type = 'async' as const;
  public readonly mode: WebhookGatewayMode = 'webhook';

  constructor(options: WebhookGatewayOptions) {
    super({
      ...options,
      outboxDir: options.outboxDir || config.homeAssistantOutboxDir,
      statusFile: options.statusFile || config.homeAssistantStatusFile,
    });
  }

  public describe(): ChannelAdapterStatus {
    return {
      ...this.buildDefaultDescribe(),
      webhookPath: '/api/webhooks/home-assistant',
      doctorCommand: '/channels doctor home-assistant',
      operatorNextStep: this.resolveConfigured() ? 'Home Assistant configured. Ready to send notifications.'
        : 'Set HOME_ASSISTANT_WEBHOOK_URL or HOME_ASSISTANT_URL and HOME_ASSISTANT_TOKEN to enable.',
    };
  }

  public resolveConfigured(): boolean {
    return Boolean(
      String(config.homeAssistantWebhookUrl || '').trim()
      || (String(config.homeAssistantUrl || '').trim() && String(config.homeAssistantToken || '').trim()),
    );
  }

  public resolveEnabled(): boolean {
    return Boolean(
      String(config.homeAssistantWebhookUrl || '').trim()
      || String(config.homeAssistantUrl || '').trim()
      || String(config.homeAssistantToken || '').trim(),
    );
  }

  protected resolveOutboxDir(): string {
    return config.homeAssistantOutboxDir;
  }

  protected resolveStatusFile(): string {
    return config.homeAssistantStatusFile;
  }

  protected extractInboundPayload(webhookPayload: Record<string, unknown>): {
    userId: string;
    chatId: string;
    rawText: string;
    messageId?: string | null;
    isGroup?: boolean;
    fields?: Record<string, unknown>;
  } | null {
    const userId = String(
      webhookPayload['user_id']
      || webhookPayload['userId']
      || webhookPayload['entity_id']
      || '',
    ).trim();
    const chatId = String(
      webhookPayload['chatId']
      || webhookPayload['source']
      || 'home-assistant',
    ).trim();
    const rawText = String(
      webhookPayload['message']
      || webhookPayload['text']
      || webhookPayload['rawText']
      || '',
    ).trim();
    const messageId = String(
      webhookPayload['messageId']
      || '',
    ).trim() || null;

    if (!rawText) {
      return null;
    }

    return {
      userId: userId || 'ha-user',
      chatId: chatId || 'home-assistant',
      rawText,
      messageId,
      isGroup: false,
      fields: {
        eventType: String(webhookPayload['event_type'] || ''),
      },
    };
  }

  public async sendText(text: string, title?: string): Promise<void> {
    if (!this.resolveConfigured() || !this.fetchImpl) {
      this.sendMessage({ text });
      return;
    }

    const webhookUrl = String(config.homeAssistantWebhookUrl || '').trim();
    const haUrl = String(config.homeAssistantUrl || '').replace(/\/+$/, '');
    const haToken = String(config.homeAssistantToken || '').trim();

    const targetUrl = webhookUrl || `${haUrl}/api/services/notify/notify`;
    const headers: Record<string, string> = { 'Content-Type': 'application/json; charset=utf-8' };
    if (haToken && !webhookUrl) {
      headers.Authorization = `Bearer ${haToken}`;
    }

    try {
      const body = webhookUrl
        ? JSON.stringify({ message: text, title: title || 'Zavorth' })
        : JSON.stringify({ message: text, title: title || 'Zavorth' });

      const response = await this.fetchImpl(targetUrl, {
        method: 'POST',
        headers,
        body,
      });

      if (!response.ok) {
        this.recordError(`Home Assistant error: HTTP ${response.status}`);
        return;
      }

      this.markOutbound();
    } catch (error: unknown) {
      const err = asErrorLike(error);
      const msg = error instanceof Error ? err.message : String(error);
      this.recordError(`Home Assistant send failed: ${msg}`);
    }
  }
}
