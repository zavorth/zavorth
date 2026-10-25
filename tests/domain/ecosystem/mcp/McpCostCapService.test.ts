import { describe, expect, test } from '@jest/globals';
import { McpCostCapService } from '../../../../src/domain/ecosystem/mcp/McpCostCapService.js';

describe('McpCostCapService (F7)', () => {
  test('allows calls under the limit and records them atomically', () => {
    const cap = new McpCostCapService({ maxToolCallsPerSession: 3 });

    const first = cap.tryReserve('s1', 'github', 'list_issues');
    const second = cap.tryReserve('s1', 'slack', 'list_channels');

    expect(first.ok).toBe(true);
    expect(second.ok).toBe(true);
    expect(cap.getUsage('s1').toolCalls).toBe(2);
  });

  test('blocks at the session call limit with a clear, actionable error', () => {
    const cap = new McpCostCapService({ maxToolCallsPerSession: 2 });
    cap.tryReserve('s1', 'github', 'list_issues');
    cap.tryReserve('s1', 'github', 'get_issue');

    const blocked = cap.tryReserve('s1', 'stripe', 'list_charges');

    expect(blocked.ok).toBe(false);
    if (!blocked.ok) {
      expect(blocked.code).toBe('SESSION_TOOL_CALL_LIMIT');
      expect(blocked.reason).toContain('2/2 tool calls');
      expect(blocked.reason).toContain('stripe:list_charges');
      expect(blocked.reason).toContain('reset the session');
    }
  });

  test('a blocked call consumes nothing from the budget', () => {
    const cap = new McpCostCapService({ maxToolCallsPerSession: 1 });
    cap.tryReserve('s1', 'github', 'list_issues');

    cap.tryReserve('s1', 'github', 'list_issues');
    cap.tryReserve('s1', 'github', 'list_issues');

    expect(cap.getUsage('s1').toolCalls).toBe(1);
  });

  test('enforces the USD ceiling when configured and includes both amounts in the reason', () => {
    const cap = new McpCostCapService({ maxToolCallsPerSession: 100, maxEstimatedCostUsdPerSession: 0.5 });
    cap.tryReserve('s1', 'stripe', 'list_charges', 0.4);

    const blocked = cap.tryReserve('s1', 'stripe', 'create_charge', 0.2);

    expect(blocked.ok).toBe(false);
    if (!blocked.ok) {
      expect(blocked.code).toBe('SESSION_COST_LIMIT');
      expect(blocked.reason).toContain('0.4000 USD');
      expect(blocked.reason).toContain('0.5000 USD');
      expect(blocked.reason).toContain('0.2000 USD');
    }
  });

  test('USD ceiling disabled by default: calls with estimates pass freely', () => {
    const cap = new McpCostCapService();
    const result = cap.tryReserve('s1', 'stripe', 'list_charges', 999);
    expect(result.ok).toBe(true);
  });

  test('resetSession clears the ledger; other sessions are unaffected', () => {
    const cap = new McpCostCapService({ maxToolCallsPerSession: 1 });
    cap.tryReserve('s1', 'github', 'list_issues');
    cap.tryReserve('s2', 'slack', 'list_channels');

    cap.resetSession('s1');

    expect(cap.getUsage('s1').toolCalls).toBe(0);
    expect(cap.getUsage('s2').toolCalls).toBe(1);
    expect(cap.tryReserve('s1', 'github', 'list_issues').ok).toBe(true);
  });

  test('readSnapshot exposes the audit trail across sessions', () => {
    const cap = new McpCostCapService();
    cap.tryReserve('b', 'github', 'list_issues', 0.1);
    cap.tryReserve('a', 'slack', 'list_channels');

    const snapshot = cap.readSnapshot();

    expect(snapshot.sessions.map((s) => s.sessionId)).toEqual(['a', 'b']);
    expect(snapshot.sessions[1].estimatedCostUsd).toBeCloseTo(0.1, 5);
    expect(snapshot.sessions[0].toolCalls).toBe(1);
  });
});
