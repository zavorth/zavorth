import { describe, expect, it, jest } from '@jest/globals';
import { ZavorthSalesNegotiatorTool } from '../../src/domain/ecosystem/tools/ZavorthSalesNegotiatorTool.js';
import type { ISalesIntelligenceEngine } from '../../src/contracts/core/ISalesIntelligenceEngine.js';

describe('ZavorthSalesNegotiatorTool', () => {
  const mockEngine: ISalesIntelligenceEngine = {
    classifyIntent: jest.fn<any>().mockResolvedValue({
      intent: 'price_objection',
      confidence: 0.95,
      entities: {},
      reasoning: 'Customer questioned fee',
      executedVia: 'llm',
    }),
    evaluateSignal: jest.fn<any>().mockResolvedValue({
      leadId: 'lead-tenant-cust-1',
      customerId: 'cust-1',
      intent: 'price_objection',
      objection: 'price',
      leadScore: 72,
      phase: 'negotiating',
      nextAction: 'Offer 10% annual prepayment discount',
      risk: 'low',
      explanation: 'Evaluated via mock LLM',
      handoffRequired: false,
    }),
    generateReply: jest.fn<any>().mockResolvedValue({
      replyText: 'We can offer a 10% discount on an annual contract.',
      reasoning: 'Tailored value proposal',
      executedVia: 'llm',
    }),
  };

  it('exposes standard tool definition and parameters', () => {
    const tool = new ZavorthSalesNegotiatorTool({ engine: mockEngine });
    const definition = tool.getDefinition();

    expect(definition.name).toBe('zavorth_sales_negotiator');
    expect(definition.description).toContain('Commercial sales intelligence');
    expect(definition.parameters.type).toBe('object');
    expect(definition.parameters.properties).toHaveProperty('action');
    expect(definition.parameters.properties).toHaveProperty('requestedDiscountPercent');
  });

  it('rejects invalid action with schema error', async () => {
    const tool = new ZavorthSalesNegotiatorTool({ engine: mockEngine });
    const resultJson = await tool.execute({ action: 'invalid_action' });
    const parsed = JSON.parse(resultJson);

    expect(parsed.ok).toBe(false);
    expect(parsed.error).toBe('Invalid tool arguments');
  });

  describe('negotiate_discount action', () => {
    it('approves discounts within the 15% policy threshold', async () => {
      const tool = new ZavorthSalesNegotiatorTool({
        engine: mockEngine,
        maxAutonomousDiscountPercent: 15,
      });

      const response = await tool.execute({
        action: 'negotiate_discount',
        requestedDiscountPercent: 10,
        customerId: 'lead-123',
      });
      const parsed = JSON.parse(response);

      expect(parsed.ok).toBe(true);
      expect(parsed.status).toBe('approved');
      expect(parsed.approvedDiscountPercent).toBe(10);
      expect(parsed.requiresHumanHandoff).toBe(false);
    });

    it('requires human approval and triggers handoff when discount exceeds 15%', async () => {
      const tool = new ZavorthSalesNegotiatorTool({
        engine: mockEngine,
        maxAutonomousDiscountPercent: 15,
      });

      const response = await tool.execute({
        action: 'negotiate_discount',
        requestedDiscountPercent: 25,
        customerId: 'lead-456',
      });
      const parsed = JSON.parse(response);

      expect(parsed.ok).toBe(true);
      expect(parsed.status).toBe('requires_approval');
      expect(parsed.approvedDiscountPercent).toBe(0);
      expect(parsed.requiresHumanHandoff).toBe(true);
      expect(parsed.explanation).toContain('exceeds the autonomous authority limit (15%)');
    });

    it('fails when requestedDiscountPercent is omitted', async () => {
      const tool = new ZavorthSalesNegotiatorTool({ engine: mockEngine });
      const response = await tool.execute({ action: 'negotiate_discount' });
      const parsed = JSON.parse(response);

      expect(parsed.ok).toBe(false);
      expect(parsed.error).toContain('requestedDiscountPercent is required');
    });

    it('requires human approval when no autonomous discount limit is configured', async () => {
      const tool = new ZavorthSalesNegotiatorTool({ engine: mockEngine });
      const response = await tool.execute({
        action: 'negotiate_discount',
        requestedDiscountPercent: 5,
        customerId: 'lead-dynamic',
      });
      const parsed = JSON.parse(response);

      expect(parsed.ok).toBe(true);
      expect(parsed.status).toBe('requires_approval');
      expect(parsed.approvedDiscountPercent).toBe(0);
      expect(parsed.maxAutonomousLimitPercent).toBeNull();
      expect(parsed.requiresHumanHandoff).toBe(true);
      expect(parsed.explanation).toContain('No autonomous discount limit is configured');
    });
  });

  describe('process_message action', () => {
    it('processes message through sales pack engine and returns structured response', async () => {
      const tool = new ZavorthSalesNegotiatorTool({ engine: mockEngine });
      const response = await tool.execute({
        action: 'process_message',
        message: 'The initial cost is above our budget',
        customerId: 'cust-1',
        channel: 'telegram',
      });
      const parsed = JSON.parse(response);

      expect(parsed.ok).toBe(true);
      expect(parsed.intent).toBe('price_objection');
      expect(parsed.leadScore).toBe(72);
      expect(parsed.replyText).toContain('10% discount');
      expect(parsed.handoffRequired).toBe(false);
    });

    it('returns error when message is blank', async () => {
      const tool = new ZavorthSalesNegotiatorTool({ engine: mockEngine });
      const response = await tool.execute({
        action: 'process_message',
        message: '   ',
      });
      const parsed = JSON.parse(response);

      expect(parsed.ok).toBe(false);
      expect(parsed.error).toContain('message is required');
    });
  });

  describe('get_sales_snapshot action', () => {
    it('returns summary snapshot of sales pack state', async () => {
      const tool = new ZavorthSalesNegotiatorTool({ engine: mockEngine });
      const response = await tool.execute({ action: 'get_sales_snapshot' });
      const parsed = JSON.parse(response);

      expect(parsed.ok).toBe(true);
      expect(parsed.snapshot).toBeDefined();
      expect(parsed.snapshot.mode).toBe('local');
    });
  });
});
