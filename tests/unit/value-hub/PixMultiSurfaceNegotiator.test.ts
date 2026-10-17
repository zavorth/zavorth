import { PixMultiSurfaceNegotiator } from '../../../src/domain/value-hub/chat/PixMultiSurfaceNegotiator.js';
import type { PendingPixCharge } from '../../../src/domain/governance/infrastructure/transaction/connectors/pix/PixUserPresenceRailAdapter.js';

describe('PixMultiSurfaceNegotiator (Multi-Surface Channel Adaptation)', () => {
  let negotiator: PixMultiSurfaceNegotiator;
  let sampleCharge: PendingPixCharge;

  beforeEach(() => {
    negotiator = new PixMultiSurfaceNegotiator({ defaultLocale: 'en' });
    sampleCharge = {
      txid: 'ZAVTEST1234567890',
      amount: 150.0,
      currency: 'BRL',
      merchantName: 'Zavorth Cloud Infra',
      pixKey: 'treasury@zavorth.finance',
      emvPayload: '00020101021226580014br.gov.bcb.pix...6304ABCD',
      copiaECola: '00020101021226580014br.gov.bcb.pix...6304ABCD',
      qrVisual: '╔══════╗\n║  ██  ║\n╚══════╝',
      createdAt: new Date().toISOString(),
      expiresAt: new Date(Date.now() + 15 * 60 * 1000).toISOString(),
      status: 'pending',
    };
  });

  describe('Telegram Negotiation', () => {
    it('generates Markdown text with monospace copia-e-cola block and inline keyboard', () => {
      const payload = negotiator.negotiate(sampleCharge, 'telegram', { locale: 'pt-BR' });

      expect(payload.surface).toBe('telegram');
      if (payload.surface === 'telegram') {
        expect(payload.parseMode).toBe('Markdown');
        expect(payload.text).toContain('*Pagamento PIX: Zavorth Cloud Infra*');
        expect(payload.text).toContain('💰 *Valor:* R$ 150.00');
        expect(payload.text).toContain('`00020101021226580014br.gov.bcb.pix...6304ABCD`');

        // Inline keyboard check
        expect(payload.inlineKeyboard.length).toBe(1);
        const row = payload.inlineKeyboard[0];
        expect(row[0].text).toContain('Já Paguei');
        expect(row[0].callback_data).toBe('pix:paid:ZAVTEST1234567890');
        expect(row[1].text).toContain('Cancelar');
        expect(row[1].callback_data).toBe('pix:cancel:ZAVTEST1234567890');
      }
    });

    it('supports English localization for Telegram buttons and prompts', () => {
      const payload = negotiator.negotiate(sampleCharge, 'telegram', { locale: 'en' });

      expect(payload.surface).toBe('telegram');
      if (payload.surface === 'telegram') {
        expect(payload.text).toContain('PIX Payment: Zavorth Cloud Infra');
        const row = payload.inlineKeyboard[0];
        expect(row[0].text).toContain('Already Paid');
        expect(row[1].text).toContain('Cancel');
      }
    });
  });

  describe('WhatsApp Negotiation', () => {
    it('generates message text with clean isolated string and touch action buttons', () => {
      const payload = negotiator.negotiate(sampleCharge, 'whatsapp', { locale: 'pt-BR' });

      expect(payload.surface).toBe('whatsapp');
      if (payload.surface === 'whatsapp') {
        expect(payload.messageText).toContain('*Pagamento PIX: Zavorth Cloud Infra*');
        expect(payload.messageText).toContain('Valor: R$ 150.00');
        expect(payload.copiaECola).toBe(sampleCharge.copiaECola);
        expect(payload.buttons).toEqual([
          { id: 'pix_paid_ZAVTEST1234567890', title: 'Já Paguei' },
          { id: 'pix_cancel_ZAVTEST1234567890', title: 'Cancelar' },
        ]);
      }
    });
  });

  describe('CLI / Terminal / PTY Negotiation', () => {
    it('renders ASCII/Unicode QR visual and interactive prompt choices', () => {
      const payload = negotiator.negotiate(sampleCharge, 'cli', { locale: 'pt-BR' });

      expect(payload.surface).toBe('cli');
      if (payload.surface === 'cli') {
        expect(payload.banner).toContain('Pagamento PIX: Zavorth Cloud Infra - R$ 150.00');
        expect(payload.qrVisual).toContain('╔══════╗');
        expect(payload.copiaECola).toBe(sampleCharge.copiaECola);
        expect(payload.promptOptions).toEqual([
          '[1] Já Paguei',
          '[2] Cancelar',
        ]);
      }
    });
  });

  describe('Web Surface Negotiation', () => {
    it('returns structured JSON payload for browser canvas or frontend widgets', () => {
      const payload = negotiator.negotiate(sampleCharge, 'web', { locale: 'pt-BR' });

      expect(payload.surface).toBe('web');
      if (payload.surface === 'web') {
        expect(payload.title).toContain('Pagamento PIX');
        expect(payload.amount).toBe(150.0);
        expect(payload.copiaECola).toBe(sampleCharge.copiaECola);
        expect(payload.buttons).toEqual([
          { id: 'pix_paid', label: 'Já Paguei' },
          { id: 'pix_cancel', label: 'Cancelar' },
        ]);
      }
    });
  });
});
