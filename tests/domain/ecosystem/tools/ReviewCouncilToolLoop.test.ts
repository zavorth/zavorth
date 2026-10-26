import { ToolRegistry } from '../../../../src/domain/ecosystem/tools/ToolRegistry.js';
import { registerCodingTools } from '../../../../src/bootstrap/bootstrapToolRuntime.Coding.js';
import { ReviewCouncilTool } from '../../../../src/domain/ecosystem/tools/ReviewCouncilTool.js';
import {
  BOOTSTRAP_NATIVE_TOOL_SECURITY_MANIFEST,
} from '../../../../src/domain/security/AgentToolSecurityCatalog.js';
import { AgentRunAutomaticSkillInvocationService } from '../../../../src/domain/execution/infrastructure/agent/AgentRunAutomaticSkillInvocationService.js';

describe('Review council tool in the agent loop', () => {
  it('is exposed to the agent among the coding tools', () => {
    const registry = new ToolRegistry();
    registerCodingTools(registry);

    const names = registry.getToolDefinitions().map((definition) => definition.name);
    expect(names).toContain('review_council');
  });

  it('carries a security definition in the bootstrap manifest', () => {
    const entry = BOOTSTRAP_NATIVE_TOOL_SECURITY_MANIFEST.find(
      (tool) => tool.toolName === 'review_council',
    );

    expect(entry).toBeDefined();
    expect(entry?.className).toBe('ReviewCouncilTool');
  });

  it('declares a contract the agent can call from any surface', () => {
    const tool = new ReviewCouncilTool();

    expect(tool.name).toBe('review_council');
    expect(tool.parameters.required).toEqual(['request']);
    expect(Object.keys(tool.parameters.properties ?? {})).toEqual(
      expect.arrayContaining(['request', 'models', 'fix']),
    );
  });

  it('selects and bridges the council skill from an operator request', async () => {
    const skillLoader = {
      loadAll: () => [
        {
          name: 'code-review',
          description: 'Review code for regressions, tests, behavior, and maintainability.',
          dirPath: 'skill-library/native/code-review',
          skillFilePath: 'skill-library/native/code-review/SKILL.md',
          aliases: [],
        },
        {
          name: 'review-council',
          description: 'Run a multi-reviewer governed review with isolated specialist lenses, a blind reviewer, cross-verification against real code, and an approval-gated fix loop.',
          dirPath: 'skill-library/native/review-council',
          skillFilePath: 'skill-library/native/review-council/SKILL.md',
          aliases: [],
        },
      ],
    };
    const skillBridge = {
      invoke: jest.fn().mockResolvedValue({
        status: 'delivered',
        receipts: [{ id: 'skill-bridge-receipt-1' }],
        promptEnvelope: { text: 'council skill envelope' },
      }),
    };
    const service = new AgentRunAutomaticSkillInvocationService({
      skillLoader: skillLoader as never,
      skillSelector: async () => ({
        primarySkillName: 'review-council',
        supportSkillName: null,
      }),
      skillBridge: skillBridge as never,
      approvalHarness: {
        evaluateAutoApproval: () => ({ autoApproved: true, reason: 'test mandate' }),
      } as never,
    });

    const snapshot = await service.apply({
      run: {
        id: 'run-1',
        metadata: {},
        events: [],
      } as never,
      request: {
        text: 'revise isso com o conselho antes de eu commitar',
      } as never,
    });

    expect(snapshot.selectedSkillName).toBe('review-council');
    expect(skillBridge.invoke).toHaveBeenCalledTimes(1);
    expect(snapshot.receiptIds).toContain('skill-bridge-receipt-1');
  });
});
