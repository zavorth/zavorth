import { describe, expect, test } from '@jest/globals';
import { McpCostCapService } from '../../../../src/domain/ecosystem/mcp/McpCostCapService.js';
import { ZavorthMcpMarketplaceTool } from '../../../../src/domain/ecosystem/tools/ZavorthMcpMarketplaceTool.js';

describe('cost cap — user currency (F7+)', () => {
  test('BRL: the ceiling message speaks the user currency with the given rate', () => {
    const cap = new McpCostCapService({ maxToolCallsPerSession: 100, maxEstimatedCostUsdPerSession: 0.5, currency: 'BRL', usdRate: 5.4 });
    cap.tryReserve('s1', 'stripe', 'list_charges', 0.4);

    const blocked = cap.tryReserve('s1', 'stripe', 'create_charge', 0.2);

    expect(blocked.ok).toBe(false);
    if (!blocked.ok) {
      expect(blocked.reason).toContain('2.1600 BRL'); // 0.4 * 5.4 spent
      expect(blocked.reason).toContain('2.7000 BRL'); // 0.5 * 5.4 ceiling
      expect(blocked.reason).toContain('1.0800 BRL'); // 0.2 * 5.4 this call
    }
  });

  test('configure() switches currency and limits at runtime (what the LLM action calls)', () => {
    const cap = new McpCostCapService();
    expect(cap.formatAmount(1)).toBe('1.0000 USD');

    cap.configure({ currency: 'EUR', usdRate: 0.92, maxToolCallsPerSession: 10, maxEstimatedCostUsdPerSession: 1 });

    expect(cap.describeLimits()).toMatchObject({ currency: 'EUR', usdRate: 0.92, maxToolCallsPerSession: 10 });
    expect(cap.formatAmount(1)).toBe('0.9200 EUR');
  });

  test('chat action: the agent reads and changes the cap by conversation', async () => {
    const cap = new McpCostCapService();
    const runtime = {
      reloadServer: async () => ({ ok: true, toolCount: 0, toolNames: [], error: null }),
      healthProbe: async () => ({}),
      getCostCap: () => cap,
    };
    const tool = new ZavorthMcpMarketplaceTool({
      registryDir: process.env.TEMP ?? process.cwd(),
      operatorCatalogPath: process.env.TEMP ?? process.cwd(),
      manifestLoader: { load: () => [] as never },
      manifestWriter: { writeEntry: () => ({ ok: true as const, manifestPath: 'x', mode: 'added' as const, id: 'x' }), disableEntry: () => ({ ok: true as const, manifestPath: 'x', mode: 'updated' as const, id: 'x' }) },
      runtime,
    });

    const read = await tool.execute({ action: 'cost_cap' });
    expect(read).toContain('Currency: USD');
    expect(read).toContain('Max tool calls per session: 500');

    const set = await tool.execute({
      action: 'cost_cap',
      max_calls: 50,
      max_cost: 540,
      currency: 'BRL',
      usd_rate: 5.4,
    });
    expect(set).toContain('Currency: BRL');
    expect(set).toContain('1 USD = 5.4 BRL');
    expect(set).toContain('Max cost per session: 2916.0000 BRL'); // 540 * 5.4
    expect(cap.describeLimits().maxToolCallsPerSession).toBe(50);
  });
});
