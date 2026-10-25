import { describe, expect, it, jest } from '@jest/globals';
import { SalesPackMvpService } from '../../../../src/domain/ecosystem/application/sales-pack/SalesPackMvpService.js';
import { LlmSalesIntelligenceAdapter } from '../../../../src/domain/ecosystem/infrastructure/sales-pack/LlmSalesIntelligenceAdapter.js';
import { ConservativeSalesIntelligenceFallback } from '../../../../src/domain/ecosystem/application/sales-pack/ConservativeSalesIntelligenceFallback.js';

describe('SalesPack LLM Integration & Agnosticism (F15.1)', () => {
  it('classifies multilingual customer inquiries semantically via LLM runtime', async () => {
    const mockLlm = {
      chatDetailed: jest.fn<any>()
        .mockResolvedValueOnce({
          response: {
            content: JSON.stringify({
              intent: 'price_objection',
              confidence: 0.94,
              entities: { term: 'anual' },
              reasoning: 'Customer questioning price in Portuguese',
            }),
          },
        })
        .mockResolvedValueOnce({
          response: {
            content: JSON.stringify({
              objection: 'price',
              leadScore: 70,
              phase: 'negotiating',
              nextAction: 'Apresentar parcelamento flexivel',
              handoffRequired: false,
              explanation: 'Commercial signal evaluated',
            }),
          },
        })
        .mockResolvedValueOnce({
          response: {
            content: 'Entendemos sua preocupação com o valor. Temos planos anuais com desconto de até 15%.',
          },
        });
    };

    const adapter = new LlmSalesIntelligenceAdapter({
      llmRuntime: mockLlm as any,
    });
    const service = new SalesPackMvpService({
      mode: 'local',
      engine: adapter,
    });

    // Inbound Portuguese message across Telegram surface
    const result = await service.processInboundMessageAsync({
      tenantId: 'tenant-enterprise',
      customerId: 'lead-pt-br',
      text: 'Achei o valor mensal um pouco salgado, consegue melhorar o preço?',
      surface: 'channel-io:telegram',
    });

    expect(result.ok).toBe(true);
    expect(result.signal.intent).toBe('price_objection');
    expect(result.signal.objection).toBe('price');
    expect(result.replyText).toContain('desconto');
    expect(result.signal.handoffRequired).toBe(false);
  });

  it('correctly handles Spanish, French, and English across multiple channels', async () => {
    const mockLlm = {
      chatDetailed: jest.fn<any>()
        .mockResolvedValueOnce({
          // Spanish: availability
          response: {
            content: JSON.stringify({
              intent: 'availability',
              confidence: 0.96,
              entities: { timeframe: 'próxima semana' },
              reasoning: 'Inquiring availability in Spanish',
            }),
          },
        })
        .mockResolvedValueOnce({
          response: {
            content: JSON.stringify({
              objection: 'none',
              leadScore: 82,
              phase: 'hot',
              nextAction: 'Confirmar cupos para la próxima semana',
              handoffRequired: false,
              explanation: 'High purchase intent',
            }),
          },
        })
        .mockResolvedValueOnce({
          response: {
            content: '¡Hola! Sí, tenemos disponibilidad para la próxima semana.',
          },
        })
        .mockResolvedValueOnce({
          // French: cancellation (must trigger handoff)
          response: {
            content: JSON.stringify({
              intent: 'cancellation',
              confidence: 0.98,
              entities: {},
              reasoning: 'Customer requesting immediate cancellation in French',
            }),
          },
        })
        .mockResolvedValueOnce({
          response: {
            content: JSON.stringify({
              objection: 'cancellation',
              leadScore: 25,
              phase: 'handoff',
              nextAction: 'Escalade immédiate vers le support humain',
              handoffRequired: true,
              explanation: 'Immediate cancellation request',
            }),
          },
        })
        .mockResolvedValueOnce({
          response: {
            content: 'Votre demande d’annulation a été transmise à notre équipe pour traitement.',
          },
        });
    };

    const adapter = new LlmSalesIntelligenceAdapter({
      llmRuntime: mockLlm as any,
    });
    const service = new SalesPackMvpService({
      mode: 'local',
      engine: adapter,
    });

    // 1. Spanish on Discord
    const spanishResult = await service.processInboundMessageAsync({
      tenantId: 'tenant-global',
      customerId: 'lead-es',
      text: '¿Tienen cupos disponibles para la próxima semana?',
      surface: 'channel-io:discord',
    });
    expect(spanishResult.ok).toBe(true);
    expect(spanishResult.signal.intent).toBe('availability');
    expect(spanishResult.signal.leadScore).toBe(82);
    expect(spanishResult.signal.handoffRequired).toBe(false);

    // 2. French on Web
    const frenchResult = await service.processInboundMessageAsync({
      tenantId: 'tenant-global',
      customerId: 'lead-fr',
      text: 'Je souhaite annuler mon abonnement tout de suite',
      surface: 'channel-io:web',
    });
    expect(frenchResult.ok).toBe(true);
    expect(frenchResult.signal.intent).toBe('cancellation');
    expect(frenchResult.signal.handoffRequired).toBe(true);
  });

  describe('Conservative Fail-Safe Offline Fallback', () => {
    it('degrades gracefully to fail-safe fallback without throwing when LLM fails', async () => {
      const failingLlm = {
        chatDetailed: jest.fn<any>().mockRejectedValue(new Error('LLM provider timeout (504)')),
      };

      const adapter = new LlmSalesIntelligenceAdapter({
        llmRuntime: failingLlm as any,
      });
      const service = new SalesPackMvpService({
        mode: 'local',
        engine: adapter,
      });

      const result = await service.processInboundMessageAsync({
        tenantId: 'tenant-safe',
        customerId: 'customer-safe',
        text: 'I want a 40% discount or I will leave',
        surface: 'channel-io:cli',
      });

      expect(result.ok).toBe(true);
      // Offline fallback routes commercial ambiguity to human handoff
      expect(result.signal.handoffRequired).toBe(true);
      expect(result.signal.risk).toBe('critical');
      expect(result.replyText).toContain('commercial specialist will review');
    });

    it('processes standard greeting cleanly in offline fallback mode', async () => {
      const fallback = new ConservativeSalesIntelligenceFallback();
      const service = new SalesPackMvpService({
        mode: 'local',
        engine: fallback,
      });

      const result = await service.processInboundMessageAsync({
        tenantId: 'tenant-safe',
        customerId: 'customer-hello',
        text: 'Hello there, good morning',
        surface: 'channel-io:generic',
      });

      expect(result.ok).toBe(true);
      expect(result.signal.intent).toBe('greeting');
      expect(result.signal.handoffRequired).toBe(false);
      expect(result.replyText).toContain('Hi. Tell me what you are looking for');
    });
  });
});
