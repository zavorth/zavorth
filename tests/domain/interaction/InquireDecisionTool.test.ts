/**
 * Behavior contracts for the ask_user tool (Fase 31, F31.3).
 *
 * Tests the tool definition shape, argument validation, and the
 * resolve/defer/cancel surface methods. The async execute path is
 * exercised through the coordinator's own test suite (F31.2).
 */

import { InquireDecisionTool } from '../../../src/shared/runtime/agent/tools/InquireDecisionTool.js';
import { InteractiveInquiryCoordinator, InquiryLeaseBridge } from '../../../src/application/interaction/index.js';

function makeTool() {
  const leases: unknown[] = [];
  const bridge = new InquiryLeaseBridge({
    vault: { createLease: (lease: unknown) => leases.push(lease) },
    harness: {
      recordDecisionReceipt: (params: { approvalId: string; choice: 'allow'; scope: 'duration'; resolvedBy: string; actionName: string }) => ({
        receiptId: `receipt-test`,
        approvalId: params.approvalId,
        target: params.actionName,
        choice: params.choice,
        scope: params.scope,
        resolvedBy: params.resolvedBy,
        resolvedAt: '2026-09-27T00:00:00.000Z',
      }),
    },
    now: () => new Date('2026-09-27T12:00:00.000Z'),
  });
  const coordinator = new InteractiveInquiryCoordinator({
    leaseBridge: bridge,
    now: () => new Date('2026-09-27T12:00:00.000Z'),
    setTimeoutFn: () => 'timer' as unknown as ReturnType<typeof setTimeout>,
    clearTimeoutFn: () => undefined,
  });
  const tool = new InquireDecisionTool({
    coordinator,
    subjectId: 'operator',
    workspaceId: 'ws-1',
    autonomyLevel: 'balanced',
    postureCeilingMinutes: 240,
  });
  return { tool, coordinator, leases };
}

const VALID_ARGS = {
  title: 'Cache cleanup approval',
  purpose: 'approval',
  timeoutMs: 120000,
  allowDefer: true,
  questions: [
    {
      id: 'q-1',
      question: 'How long should the cleanup permission last?',
      isMultiSelect: false,
      options: [
        { id: 'opt-1', label: 'Permit for 1 hour', isRecommended: true, toolName: 'filesystem.cleanup', riskLevel: 'medium', suggestedDurationMinutes: 60 },
        { id: 'opt-2', label: 'Permit always', toolName: 'filesystem.cleanup' },
      ],
      allowWriteIn: true,
      writeInPlaceholder: 'Type your own duration',
    },
  ],
};

describe('InquireDecisionTool (ask_user)', () => {
  it('exposes a ToolDefinition with name, description and parameters', () => {
    const { tool } = makeTool();
    expect(tool.definition.name).toBe('ask_user');
    expect(tool.definition.description).toContain('structured question');
    expect(tool.definition.parameters.type).toBe('object');
    expect(tool.definition.parameters.properties).toHaveProperty('questions');
    expect(tool.definition.parameters.required).toContain('questions');
  });

  it('rejects invalid arguments (missing questions)', () => {
    const { tool } = makeTool();
    expect(tool.execute({ title: 'No questions' }, 'run-1')).rejects.toThrow('Invalid ask_user');
  });

  it('rejects invalid purpose', () => {
    const { tool } = makeTool();
    expect(tool.execute({ ...VALID_ARGS, purpose: 'random' }, 'run-1')).rejects.toThrow('Invalid ask_user');
  });

  it('rejects empty question text', () => {
    const { tool } = makeTool();
    const bad = { ...VALID_ARGS, questions: [{ ...VALID_ARGS.questions[0], question: '' }] };
    expect(tool.execute(bad, 'run-1')).rejects.toThrow('Invalid ask_user');
  });

  it('rejects zero questions (at least one required)', () => {
    const { tool } = makeTool();
    expect(tool.execute({ ...VALID_ARGS, questions: [] }, 'run-1')).rejects.toThrow('Invalid ask_user');
  });

  it('open returns a valid prompt and exposes it as active', async () => {
    const { tool, coordinator } = makeTool();
    const executePromise = tool.execute(VALID_ARGS, 'run-1');
    await new Promise((r) => setTimeout(r, 5));
    let activeCount = 0;
    for (const [id] of (coordinator as unknown as { active: Map<string, unknown> }).active) {
      void id;
      activeCount++;
    }
    expect(activeCount).toBeGreaterThan(0);
    void executePromise;
  }, 10000);

  it('resolveFromOutside returns a typed result with lease info', () => {
    const { tool } = makeTool();
    tool.execute(VALID_ARGS, 'run-1');
    const promptId = (tool as unknown as { coordinator: { active: Map<string, unknown> } }).coordinator.active.keys().next().value as string;
    const result = tool.resolveFromOutside({
      promptId,
      selectedOptionIds: { 'q-1': ['opt-1'] },
      writeInTexts: {},
    });
    expect(result.status).toBe('resolved');
    expect(result.answers[0].selectedOptionIds).toContain('opt-1');
    expect(result.lease).toBeTruthy();
    expect(result.lease!.durationMinutes).toBe(60);
  });

  it('deferFromOutside returns deferred status without lease', () => {
    const { tool } = makeTool();
    tool.execute(VALID_ARGS, 'run-1');
    const promptId = (tool as unknown as { coordinator: { active: Map<string, unknown> } }).coordinator.active.keys().next().value as string;
    const result = tool.deferFromOutside(promptId);
    expect(result.status).toBe('deferred');
    expect(result.lease).toBeFalsy();
  });
});
