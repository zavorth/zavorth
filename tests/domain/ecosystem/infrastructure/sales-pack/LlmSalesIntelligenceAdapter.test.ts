import { describe, expect, it, jest } from '@jest/globals';
import { HeuristicSalesIntelligenceAdapter } from '../../../../../src/domain/governance/sales/HeuristicSalesIntelligenceAdapter.js';
import { LlmSalesIntelligenceAdapter } from '../../../../../src/domain/ecosystem/infrastructure/sales-pack/LlmSalesIntelligenceAdapter.js';
import { SalesPackMvpService } from '../../../../../src/domain/ecosystem/application/sales-pack/SalesPackMvpService.js';
import { LocalEgressProxy } from '../../../../../src/domain/security/sentinel/LocalEgressProxy.js';
import { SurrogateTokenService } from '../../../../../src/domain/security/sentinel/SurrogateTokenService.js';

describe('F16.1 Sales Intelligence & Local Egress', () => {
  describe('HeuristicSalesIntelligenceAdapter', () => {
    const adapter = new HeuristicSalesIntelligenceAdapter();

    it('classifies intents with heuristic fallback badge', async () => {
      const priceRes = await adapter.classifyIntent('Is this too expensive?');
      expect(priceRes.intent).toBe('price_objection');
      expect(priceRes.executedVia).toBe('heuristic-fallback');

      const availRes = await adapter.classifyIntent('Do you have availability for next week?');
      expect(availRes.intent).toBe('availability');

      const cancelRes = await adapter.classifyIntent('Please cancel my subscription');
      expect(cancelRes.intent).toBe('cancellation');
    });

    it('evaluates commercial signal accurately', async () => {
      const signal = await adapter.evaluateSignal({
        tenantId: 'tenant-1',
        customerId: 'cust-1',
        conversationId: 'conv-1',
        intent: 'price_objection',
        text: 'The price is high',
      });
      expect(signal.objection).toBe('price');
      expect(signal.leadScore).toBe(68);
      expect(signal.phase).toBe('negotiating');
      expect(signal.explanation).toContain('[heuristic-fallback]');
    });

    it('generates standard reply', async () => {
      const reply = await adapter.generateReply({
        intent: 'greeting',
        signal: {
          leadId: 'l-1',
          customerId: 'c-1',
          intent: 'greeting',
          objection: 'none',
          leadScore: 50,
          phase: 'qualifying',
          nextAction: 'Qualify',
          risk: 'low',
          explanation: '',
          handoffRequired: false,
        },
        text: 'Hello there',
      });
      expect(reply.replyText).toContain('Hi. Tell me what you are looking for');
      expect(reply.executedVia).toBe('heuristic-fallback');
    });
  });

  describe('LlmSalesIntelligenceAdapter', () => {
    it('uses LLM runtime for structured intent classification', async () => {
      const mockLlm = {
        chatDetailed: jest.fn<any>().mockResolvedValue({
          response: {
            content: JSON.stringify({
              intent: 'availability',
              confidence: 0.94,
              entities: { timeframe: 'tomorrow' },
              reasoning: 'Customer is checking appointment availability',
            }),
          },
        }),
      };

      const adapter = new LlmSalesIntelligenceAdapter({
        llmRuntime: mockLlm as any,
      });

      const res = await adapter.classifyIntent('Can I book a consultation for tomorrow morning?');
      expect(res.intent).toBe('availability');
      expect(res.confidence).toBe(0.94);
      expect(res.executedVia).toBe('llm');
      expect(mockLlm.chatDetailed).toHaveBeenCalledTimes(1);
    });

    it('degrades gracefully to heuristic fallback when LLM fails or errors', async () => {
      const mockLlm = {
        chatDetailed: jest.fn<any>().mockRejectedValue(new Error('Network timeout')),
      };

      const adapter = new LlmSalesIntelligenceAdapter({
        llmRuntime: mockLlm as any,
      });

      const res = await adapter.classifyIntent('This is too expensive');
      expect(res.intent).toBe('price_objection');
      expect(res.executedVia).toBe('heuristic-fallback');
    });

    it('evaluates signal and generates contextual reply via LLM', async () => {
      const mockLlm = {
        chatDetailed: jest.fn<any>()
          .mockResolvedValueOnce({
            response: {
              content: JSON.stringify({
                objection: 'price',
                leadScore: 75,
                phase: 'negotiating',
                nextAction: 'Offer flexible installment plan',
                handoffRequired: false,
                explanation: 'Lead is interested but budget constrained',
              }),
            },
          })
          .mockResolvedValueOnce({
            response: {
              content: 'We understand budget concerns! We offer a 3-month installment plan at no extra charge.',
            },
          }),
      };

      const adapter = new LlmSalesIntelligenceAdapter({
        llmRuntime: mockLlm as any,
      });

      const signal = await adapter.evaluateSignal({
        tenantId: 't-1',
        customerId: 'c-1',
        conversationId: 'conv-1',
        intent: 'price_objection',
        text: 'The upfront fee is beyond my budget',
      });
      expect(signal.leadScore).toBe(75);
      expect(signal.nextAction).toBe('Offer flexible installment plan');

      const reply = await adapter.generateReply({
        intent: 'price_objection',
        signal,
        text: 'The upfront fee is beyond my budget',
      });
      expect(reply.replyText).toContain('installment plan');
      expect(reply.executedVia).toBe('llm');
    });
  });

  describe('SalesPackMvpService async flow with engine injection', () => {
    it('executes processInboundMessageAsync with injected LLM engine', async () => {
      const mockEngine = {
        classifyIntent: jest.fn<any>().mockResolvedValue({
          intent: 'price_objection',
          confidence: 0.92,
          entities: {},
          reasoning: 'Budget concern',
          executedVia: 'llm',
        }),
        evaluateSignal: jest.fn<any>().mockResolvedValue({
          leadId: 'lead-test',
          customerId: 'cust-1',
          intent: 'price_objection',
          objection: 'price',
          leadScore: 70,
          phase: 'negotiating',
          nextAction: 'Show discount',
          risk: 'low',
          explanation: 'LLM evaluated',
          handoffRequired: false,
        }),
        generateReply: jest.fn<any>().mockResolvedValue({
          replyText: 'We can offer a 10% custom discount if you sign today.',
          executedVia: 'llm',
        }),
      };

      const service = new SalesPackMvpService({
        mode: 'demo',
        engine: mockEngine as any,
      });

      const result = await service.processInboundMessageAsync({
        tenantId: 't-demo',
        customerId: 'cust-1',
        text: 'Could you give me a discount?',
      });

      expect(result.ok).toBe(true);
      expect(result.replyText).toContain('10% custom discount');
      expect(mockEngine.classifyIntent).toHaveBeenCalled();
      expect(mockEngine.evaluateSignal).toHaveBeenCalled();
      expect(mockEngine.generateReply).toHaveBeenCalled();
    });
  });

  describe('LocalEgressProxy Header Swaps & Auditing', () => {
    it('swaps x-api-key and api-key surrogate tokens and audits dispatch', async () => {
      const surrogateService = new SurrogateTokenService({ edgeSecret: 'test-sentinel-edge-secret' });
      const { surrogateToken: surrogate } = surrogateService.generateSurrogateToken({
        secretKey: 'partner_api_key',
        realSecret: 'sk-real-live-api-key-999',
        expiresAt: Date.now() + 60000,
      });

      const mockSentinelClient = {
        send: jest.fn<any>().mockResolvedValue({ recorded: true }),
      };

      const mockFetch = jest.fn<any>().mockResolvedValue(new Response('OK', { status: 200 }));

      const proxy = new LocalEgressProxy({
        personaId: 'sales-agent-1',
        allowedDomains: ['api.partner.io'],
        surrogateService,
        sentinelClient: mockSentinelClient as any,
        fetchImpl: mockFetch as any,
      });

      const response = await proxy.fetch('https://api.partner.io/v1/data', {
        headers: {
          'x-api-key': surrogate,
        },
      });

      expect(response.status).toBe(200);
      expect(mockFetch).toHaveBeenCalledTimes(1);

      const dispatchedHeaders = mockFetch.mock.calls[0][1].headers as Headers;
      expect(dispatchedHeaders.get('x-api-key')).toBe('sk-real-live-api-key-999');

      expect(mockSentinelClient.send).toHaveBeenCalledWith('recordViolation', expect.objectContaining({
        reason: 'egress.dispatched',
        target: 'api.partner.io',
      }));
    });
  });
});
