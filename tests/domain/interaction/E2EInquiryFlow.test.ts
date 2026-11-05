/**
 * End-to-end inquiry flow across all registered surfaces (Fase 31, wiring validation).
 *
 * Full pipeline: AskUserTool (BaseTool) opens the inquiry in a shared
 * coordinator → the spine port finds it → the inquiry projects to every
 * registered channel via the affordance engine → the spine port resolves
 * it from outside (simulating the operator) → the tool returns the typed
 * result. Zero per-channel code — the affordance engine renders everything.
 */

import {
  InteractiveInquiryCoordinator,
  InquiryLeaseBridge,
} from '../../../src/application/interaction/index.js';
import { InquirySurfaceDecisionPort } from '../../../src/domain/surface/domain/interaction/InquirySurfaceDecisionPort.js';
import { AskUserTool } from '../../../src/shared/runtime/agent/tools/InquiryAgentTools.js';
import { projectInquiryPromptForChannel } from '../../../src/domain/surface/application/surface-projection/projectInquiryPrompt.js';
import { type InquiryPromptEntity } from '../../../src/domain/surface/domain/interaction/InquiryPromptEntity.js';

const CHANNELS = [
  'telegram', 'discord', 'whatsapp', 'signal', 'imessage',
  'cli', 'web', 'desktop', 'slack', 'teams', 'email', 'instagram', 'plain',
] as const;

function makeBridge(): InquiryLeaseBridge {
  return new InquiryLeaseBridge({
    vault: { createLease: (lease: unknown) => void lease },
    harness: {
      recordDecisionReceipt: (params: { approvalId: string; choice: 'allow'; scope: string; resolvedBy: string; actionName: string }) => ({
        receiptId: 'receipt-e2e', approvalId: params.approvalId, target: params.actionName,
        choice: params.choice, scope: params.scope, resolvedBy: params.resolvedBy, resolvedAt: '2026-09-27T00:00:00.000Z',
      }),
    },
    now: () => new Date('2026-09-27T12:00:00.000Z'),
  });
}

function makeCoordinator(): InteractiveInquiryCoordinator {
  return new InteractiveInquiryCoordinator({
    leaseBridge: makeBridge(),
    now: () => new Date('2026-09-27T12:00:00.000Z'),
    setTimeoutFn: () => 'timer' as unknown as ReturnType<typeof setTimeout>,
    clearTimeoutFn: () => undefined,
  });
}

function makePortAndTool(): { port: InquirySurfaceDecisionPort; tool: AskUserTool; coordinator: InteractiveInquiryCoordinator } {
  const coordinator = makeCoordinator();
  const port = new InquirySurfaceDecisionPort({
    coordinator,
    subjectId: 'operator',
    workspaceId: 'ws-e2e',
    autonomyLevel: 'balanced',
    postureCeilingMinutes: 240,
  });
  const tool = new AskUserTool({
    coordinator,
    subjectId: 'operator',
    workspaceId: 'ws-e2e',
    autonomyLevel: 'balanced',
    postureCeilingMinutes: 240,
  });
  return { port, tool, coordinator };
}

const VALID_ARGS = {
  title: 'E2E inquiry test',
  purpose: 'approval',
  timeoutMs: 120000,
  allowDefer: true,
  questions: [
    {
      id: 'q-main',
      question: 'How long should the permission last?',
      isMultiSelect: false,
      options: [
        { id: 'opt-1h', label: 'Permit for 1 hour', isRecommended: true, toolName: 'e2e.test', riskLevel: 'medium', suggestedDurationMinutes: 60 },
        { id: 'opt-4h', label: 'Permit for 4 hours', toolName: 'e2e.test' },
      ],
      allowWriteIn: true,
      writeInPlaceholder: 'Type your own duration',
    },
  ],
};

describe('E2E: inquiry flow across all surfaces', () => {
  it('ask_user opens, projects to all 13 channels, spine resolves, tool returns typed result', async () => {
    const { port, tool, coordinator } = makePortAndTool();

    const executePromise = tool.execute(VALID_ARGS);
    await new Promise((r) => setTimeout(r, 20));

    const activeRefs = port.listPending();
    expect(activeRefs.length).toBeGreaterThan(0);
    const promptId = activeRefs[0];
    expect(port.findPending(promptId)).toBe(true);

    const activePrompt = coordinator.getActivePrompt(promptId);
    expect(activePrompt).not.toBeNull();

    const OPTION_CHANNELS = ['telegram', 'discord', 'cli', 'web', 'desktop', 'slack', 'teams'] as const;

    for (const channel of CHANNELS) {
      const projection = projectInquiryPromptForChannel(activePrompt as InquiryPromptEntity, channel);
      expect(projection.text).toContain('E2E inquiry test');
      expect(projection.text).toContain('How long should the permission last?');
    }
    for (const channel of OPTION_CHANNELS) {
      const projection = projectInquiryPromptForChannel(activePrompt as InquiryPromptEntity, channel);
      const inText = projection.text.toLowerCase().includes('1 hour');
      const inActions = projection.actions.some((a) => a.label.toLowerCase().includes('1 hour'));
      expect(inText || inActions).toBe(true);
    }

    const receipt = await port.decide({
      ref: promptId,
      choice: 'once',
      actorId: 'operator',
      surface: 'telegram',
      io: { reply: async () => null },
    });
    expect(receipt.resolved).toBe(true);
    expect(receipt.receiptText).toContain('resolved');

    const result = JSON.parse(await executePromise) as {
      status: string;
      answers: Array<{ questionId: string; selectedOptionIds: string[] }>;
      lease: { leaseId: string; durationMinutes: number; postureWarning: string | null } | null;
    };
    expect(result.status).toBe('resolved');
    expect(result.answers[0].questionId).toBe('q-main');
    expect(result.answers[0].selectedOptionIds).toContain('opt-1h');
    expect(result.lease).not.toBeNull();
    expect(result.lease?.durationMinutes).toBe(60);
  }, 15000);

  it('write-in answer in any language flows verbatim through the spine to the LLM', async () => {
    const { port, tool } = makePortAndTool();

    const executePromise = tool.execute(VALID_ARGS);
    await new Promise((r) => setTimeout(r, 20));

    const receipt = await port.decideRaw({ rawArgs: '30分', actorId: 'operator', chatId: null });
    expect(receipt.resolved).toBe(true);

    const result = JSON.parse(await executePromise) as {
      status: string;
      answers: Array<{ selectedOptionIds: string[]; writeInText?: string }>;
      writeInText: string | null;
    };
    expect(result.status).toBe('resolved');
    expect(result.answers[0].selectedOptionIds).toEqual([]);
    expect(result.writeInText).toBe('30分');
  }, 15000);

  it('explicit option id via decideRaw selects that option', async () => {
    const { port, tool } = makePortAndTool();

    const executePromise = tool.execute(VALID_ARGS);
    await new Promise((r) => setTimeout(r, 20));

    const receipt = await port.decideRaw({ rawArgs: 'opt-4h', actorId: 'operator', chatId: null });
    expect(receipt.resolved).toBe(true);

    const result = JSON.parse(await executePromise) as {
      status: string;
      answers: Array<{ selectedOptionIds: string[] }>;
    };
    expect(result.answers[0].selectedOptionIds).toEqual(['opt-4h']);
  }, 15000);

  it('deny via spine cancels the inquiry', async () => {
    const { port, tool } = makePortAndTool();

    const executePromise = tool.execute(VALID_ARGS);
    await new Promise((r) => setTimeout(r, 20));

    const promptId = port.listPending()[0];
    const receipt = await port.decide({
      ref: promptId,
      choice: 'deny',
      actorId: 'operator',
      surface: 'telegram',
      io: { reply: async () => null },
    });
    expect(receipt.resolved).toBe(true);
    expect(receipt.receiptText).toContain('cancelled');

    const result = JSON.parse(await executePromise) as { status: string };
    expect(result.status).toBe('cancelled');
  }, 15000);

  it('defer via spine returns deferred status to the tool', async () => {
    const { port, tool } = makePortAndTool();

    const executePromise = tool.execute(VALID_ARGS);
    await new Promise((r) => setTimeout(r, 20));

    const receipt = await port.decideRaw({ rawArgs: 'defer', actorId: 'operator', chatId: null });
    expect(receipt.resolved).toBe(true);

    const result = JSON.parse(await executePromise) as { status: string };
    expect(result.status).toBe('deferred');
  }, 15000);

  it('findPending returns false for non-active inquiry', () => {
    const { port } = makePortAndTool();
    expect(port.findPending('nonexistent')).toBe(false);
  });

  it('decide on a non-active inquiry throws', async () => {
    const { port } = makePortAndTool();
    await expect(port.decide({
      ref: 'nonexistent',
      choice: 'once',
      actorId: 'operator',
      surface: 'telegram',
      io: { reply: async () => null },
    })).rejects.toThrow('is not active');
  });
});