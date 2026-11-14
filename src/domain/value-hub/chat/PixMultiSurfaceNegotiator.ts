import { PixPayloadGenerator } from '../../governance/infrastructure/transaction/connectors/pix/PixPayloadGenerator.js';
import { ValueHubI18n } from '../i18n/ValueHubI18n.js';
import type { PendingPixCharge } from '../../governance/infrastructure/transaction/connectors/pix/PixUserPresenceRailAdapter.js';
import { CHANNEL_IDS } from '../../channels/catalog/ChannelIdentifiers.js';

export type SurfaceChannel = typeof CHANNEL_IDS.telegram | 'whatsapp' | 'cli' | 'terminal' | 'web';

export interface TelegramInlineButton {
  readonly text: string;
  readonly callback_data: string;
}

export interface TelegramSurfacePayload {
  readonly surface: typeof CHANNEL_IDS.telegram;
  readonly text: string;
  readonly parseMode: 'Markdown';
  readonly inlineKeyboard: readonly (readonly TelegramInlineButton[])[];
  readonly copiaECola: string;
  readonly txid: string;
}

export interface WhatsAppSurfacePayload {
  readonly surface: 'whatsapp';
  readonly messageText: string;
  readonly copiaECola: string;
  readonly buttons: readonly { id: string; title: string }[];
  readonly txid: string;
}

export interface CliTerminalSurfacePayload {
  readonly surface: 'cli' | 'terminal';
  readonly banner: string;
  readonly qrVisual: string;
  readonly copiaECola: string;
  readonly promptOptions: readonly string[];
  readonly txid: string;
}

export interface WebSurfacePayload {
  readonly surface: 'web';
  readonly title: string;
  readonly prompt: string;
  readonly copiaECola: string;
  readonly qrVisual: string;
  readonly amount: number;
  readonly currency: string;
  readonly merchantName: string;
  readonly txid: string;
  readonly expiresAt: string;
  readonly buttons: readonly { id: string; label: string }[];
}

export type NegotiatedPixPayload =
  | TelegramSurfacePayload
  | WhatsAppSurfacePayload
  | CliTerminalSurfacePayload
  | WebSurfacePayload;

export interface PixMultiSurfaceNegotiatorOptions {
  readonly defaultLocale?: string;
}

export class PixMultiSurfaceNegotiator {
  private readonly defaultLocale: string;

  public constructor(options: PixMultiSurfaceNegotiatorOptions = {}) {
    this.defaultLocale = options.defaultLocale ?? 'en';
  }

  /**
   * Adapts a pending PIX charge into a surface-native representation
   * for Telegram, WhatsApp, CLI, or Web.
   */
  public negotiate(
    charge: PendingPixCharge,
    channel: SurfaceChannel | string,
    options: { locale?: string } = {},
  ): NegotiatedPixPayload {
    const locale = options.locale ?? this.defaultLocale;
    const normChannel = String(channel || '').toLowerCase().trim();

    const title = ValueHubI18n.t(
      'valueHub.pix_copia_e_cola_title',
      { merchant: charge.merchantName },
      locale,
    );
    const prompt = ValueHubI18n.t(
      'valueHub.pix_prompt',
      { amount: charge.amount.toFixed(2) },
      locale,
    );
    const btnPaid = ValueHubI18n.t('valueHub.pix_btn_paid', {}, locale);
    const btnCancel = ValueHubI18n.t('valueHub.pix_btn_cancel', {}, locale);

    // 1. Telegram Experience Payload
    if (normChannel === CHANNEL_IDS.telegram) {
      const text = [
        `*${title}*`,
        `💰 *Valor:* R$ ${charge.amount.toFixed(2)}`,
        `🏢 *Destinatário:* ${charge.merchantName}`,
        `🔑 *TxID:* \`${charge.txid}\``,
        '',
        prompt,
        '',
        `\`${charge.copiaECola}\``,
      ].join('\n');

      return {
        surface: CHANNEL_IDS.telegram,
        text,
        parseMode: 'Markdown',
        inlineKeyboard: [
          [
            { text: `✅ ${btnPaid}`, callback_data: `pix:paid:${charge.txid}` },
            { text: `❌ ${btnCancel}`, callback_data: `pix:cancel:${charge.txid}` },
          ],
        ],
        copiaECola: charge.copiaECola,
        txid: charge.txid,
      };
    }

    // 2. WhatsApp Experience Payload
    if (normChannel === 'whatsapp') {
      const messageText = [
        `*${title}*`,
        `Valor: R$ ${charge.amount.toFixed(2)}`,
        `Destinatário: ${charge.merchantName}`,
        '',
        prompt,
        '',
        charge.copiaECola,
      ].join('\n');

      return {
        surface: 'whatsapp',
        messageText,
        copiaECola: charge.copiaECola,
        buttons: [
          { id: `pix_paid_${charge.txid}`, title: btnPaid },
          { id: `pix_cancel_${charge.txid}`, title: btnCancel },
        ],
        txid: charge.txid,
      };
    }

    // 3. CLI / Terminal / PTY Experience Payload
    if (normChannel === 'cli' || normChannel === 'terminal') {
      const banner = `[PIX] ${title} - R$ ${charge.amount.toFixed(2)} (TxID: ${charge.txid})`;
      const qrVisual = charge.qrVisual || PixPayloadGenerator.renderTerminalQrVisual(charge.copiaECola, `PIX R$ ${charge.amount.toFixed(2)}`);

      return {
        surface: 'cli',
        banner,
        qrVisual,
        copiaECola: charge.copiaECola,
        promptOptions: [`[1] ${btnPaid}`, `[2] ${btnCancel}`],
        txid: charge.txid,
      };
    }

    // 4. Web / Default Surface Payload
    return {
      surface: 'web',
      title,
      prompt,
      copiaECola: charge.copiaECola,
      qrVisual: charge.qrVisual,
      amount: charge.amount,
      currency: charge.currency,
      merchantName: charge.merchantName,
      txid: charge.txid,
      expiresAt: charge.expiresAt,
      buttons: [
        { id: 'pix_paid', label: btnPaid },
        { id: 'pix_cancel', label: btnCancel },
      ],
    };
  }
}
