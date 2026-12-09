import { describe, expect, it } from 'vitest';
import { PrismRuntimeGovernanceService } from '../../../src/domain/prism/application/PrismRuntimeGovernanceService.js';

describe('PrismRuntimeGovernanceService', () => {
  it('executes model-blind server data functions with per-agent grants', async () => {
    const service = new PrismRuntimeGovernanceService();
    service.registerDataFunction({
      id: 'activity-report',
      description: 'Returns server-verified activity figures without exposing raw rows to the LLM',
      handler: (args) => ({
        days: Number(args.days ?? 7),
        totalSessions: 42,
        verifiedByServer: true,
      }),
    });
    service.grantDataFunctionToAgent('analyst-bot', 'activity-report');

    const allowed = await service.invokeDataFunction(
      'activity-report',
      { days: 14 },
      { workspaceId: 'ws-1', agentId: 'analyst-bot' },
    );
    expect(allowed.ok).toBe(true);
    if (allowed.ok) {
      expect(allowed.data.totalSessions).toBe(42);
      expect(allowed.data.days).toBe(14);
    }

    service.grantDataFunctionToAgent('restricted-bot', 'other-fn');
    const denied = await service.invokeDataFunction(
      'activity-report',
      { days: 14 },
      { workspaceId: 'ws-1', agentId: 'restricted-bot' },
    );
    expect(denied.ok).toBe(false);
  });

  it('enforces draft/publish lifecycle, per-agent exclusions, audit log, and headless parity', async () => {
    const service = new PrismRuntimeGovernanceService();
    const draft = service.saveDraftComponent({
      slug: 'budget-split',
      title: 'Budget Split',
      description: 'Interactive budget split card',
      html: '<div>Budget</div>',
      inputSchema: { type: 'object', required: ['month'] },
    });
    expect(draft.toolName).toBe('custom_budget_split');
    expect(service.listComponentsForAgent('bot-a')).toHaveLength(0);

    const blockedDraft = await service.executeHeadlessComponentCall({
      agentId: 'bot-a',
      componentName: 'custom_budget_split',
      args: { month: '2026-12' },
      ctx: { workspaceId: 'ws-1' },
    });
    expect(blockedDraft.ok).toBe(false);

    service.publishComponent('custom_budget_split');
    service.setAgentExclusions('bot-b', ['custom_budget_split']);

    expect(service.listComponentsForAgent('bot-a')).toHaveLength(1);
    expect(service.listComponentsForAgent('bot-b')).toHaveLength(0);

    const okHeadless = await service.executeHeadlessComponentCall({
      agentId: 'bot-a',
      componentName: 'custom_budget_split',
      args: { month: '2026-12' },
      ctx: { workspaceId: 'ws-1' },
    });
    expect(okHeadless.ok).toBe(true);

    const missingRequired = await service.executeHeadlessComponentCall({
      agentId: 'bot-a',
      componentName: 'custom_budget_split',
      args: {},
      ctx: { workspaceId: 'ws-1' },
    });
    expect(missingRequired.ok).toBe(false);
    expect(service.listAuditEntries().length).toBeGreaterThanOrEqual(2);
  });
});
