import type {
  CompanionBriefResult,
  ICompanionBriefDeliveryPort,
} from '../../../domain/companion/contracts/CompanionBriefContracts.js';

type ChannelSendLike = {
  send(channel: string, text: string): Promise<void>;
};

/**
 * Delivers the daily brief to a messaging channel using the existing channel
 * infrastructure. This adapter only knows "send text to channel X" — it
 * never decides which channel or what the brief says.
 */
export class ChannelBriefDeliveryAdapter implements ICompanionBriefDeliveryPort {
  private readonly channelSend: ChannelSendLike;

  public constructor(channelSend: ChannelSendLike) {
    this.channelSend = channelSend;
  }

  public async deliver(brief: CompanionBriefResult, channel: string): Promise<{ delivered: boolean; channel: string }> {
    const text = this.formatForChannel(brief, channel);
    await this.channelSend.send(channel, text);
    return { delivered: true, channel };
  }

  private formatForChannel(brief: CompanionBriefResult, channel: string): string {
    const header = `📋 Daily Brief (${brief.factsCount} items) — ${brief.generatedAt}`;
    const body = brief.redactedText;

    switch (channel) {
      case 'telegram':
      case 'discord':
        return `${header}\n\n${body}`;
      case 'cli':
        return `--- ${header} ---\n${body}\n--- end ---`;
      case 'whatsapp':
        return `*${header}*\n\n${body.slice(0, 800)}`;
      default:
        return `${header}\n${body}`;
    }
  }
}
