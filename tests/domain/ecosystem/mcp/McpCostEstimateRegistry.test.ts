import { describe, expect, test } from '@jest/globals';
import { McpCostEstimateRegistry } from '../../../../src/domain/ecosystem/mcp/McpCostEstimateRegistry.js';

describe('McpCostEstimateRegistry (F7 wake-up)', () => {
  test('exact tool estimate wins over wildcard over default', () => {
    const registry = new McpCostEstimateRegistry({
      defaultUsdPerCall: 0.01,
      tools: {
        'stripe:create_charge': 0.05,
        'stripe:*': 0.02,
        'filesystem:*': 0.001,
      },
    });

    expect(registry.estimateUsdFor('stripe', 'create_charge')).toBe(0.05);
    expect(registry.estimateUsdFor('stripe', 'list_charges')).toBe(0.02);
    expect(registry.estimateUsdFor('filesystem', 'read_file')).toBe(0.001);
    expect(registry.estimateUsdFor('github', 'list_issues')).toBe(0.01);
  });

  test('no data means honest zero - nothing is invented at runtime', () => {
    const registry = new McpCostEstimateRegistry();
    expect(registry.estimateUsdFor('anything', 'anywhere')).toBe(0);
    expect(registry.describe()).toEqual({ defaultUsdPerCall: 0, entries: 0 });
  });

  test('garbage entries are dropped, never trusted', () => {
    const registry = new McpCostEstimateRegistry({
      defaultUsdPerCall: -5,
      tools: { 'bad:*': Number.NaN, 'good:*': 0.01 },
    });
    expect(registry.estimateUsdFor('bad', 'x')).toBe(0);
    expect(registry.estimateUsdFor('good', 'x')).toBe(0.01);
    expect(registry.describe().entries).toBe(1);
  });
});
