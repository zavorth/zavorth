import {
  AgentRunLlmRequestBuilder,
  applyContextPromptBudget,
  CONTEXT_PROMPT_BUDGET_CHARS,
} from '../../../src/domain/execution/infrastructure/agent/flows/AgentRunLlmRequestBuilder';;
import { AgentRunService } from '../../../src/domain/execution/infrastructure/agent/AgentRunService.js';

// Contention budget: agent-run pipeline tests exceed the 5s Jest default
// when full-group parallel workers load the machine.
jest.setTimeout(120000);

describe('AgentRunLlmRequestBuilder automatic skill context', () => {
  it('injects the auto-selected skill prompt as governed context', () => {
    const service = new AgentRunService({
      now: () => new Date('2026-06-10T15:20:00.000Z'),
      idFactory: (prefix) => `${prefix}-auto-skill-prompt`,
    });
    const request = {
      userId: 'operator',
      channel: 'cli' as const,
      sessionId: 'session-auto-skill-prompt',
      text: 'tem um bug nesse fluxo',
      requestedTools: [],
    };
    const run = service.createRun(request);
    run.metadata = {
      ...run.metadata,
      autoSkillInvocation: {
        source: 'AgentRunAutomaticSkillInvocationService',
        status: 'selected',
        selectedSkillName: 'debugging',
        promptEnvelopeText: 'Governed debugging skill prompt',
        skillBodyText: 'SKILL BODY MARKER: reproduce first, then fix.',
        rawSecretsSerialized: false,
      },
    };
    const builder = new AgentRunLlmRequestBuilder({
      hallucinationInstruction: () => 'Never invent tool execution.',
    });

    const messages = builder.buildMessages(run, request);

    expect(messages[0].content).toContain('Auto-selected governed skill');
    expect(messages[0].content).toContain('debugging');
    expect(messages[0].content).toContain('Governed debugging skill prompt');
    expect(messages[0].content).toContain('SKILL BODY MARKER');
    expect(messages[0].content).toContain('does not grant tool execution by itself');
  });

  it('drops lowest-priority context blocks first when the prompt budget is exceeded', () => {
    const result = applyContextPromptBudget([
      { label: 'low', priority: 1, maxChars: 1000, text: 'LOWMARKER' },
      { label: 'high', priority: 9, maxChars: 1000, text: 'HIGHMARKER' },
    ], 20);
    expect(result.length).toBeLessThanOrEqual(20);
    expect(result).toContain('HIGHMARKER');
    expect(result).not.toContain('LOWMARKER');
    expect(CONTEXT_PROMPT_BUDGET_CHARS).toBeGreaterThan(0);
  });

  it('caps oversized context blocks while keeping mandatory instructions and selected skill body', () => {
    const service = new AgentRunService({
      now: () => new Date('2026-06-10T15:20:00.000Z'),
      idFactory: (prefix) => `${prefix}-budget`,
    });
    const request = {
      userId: 'operator',
      channel: 'cli' as const,
      sessionId: 'session-budget',
      text: 'tem um bug nesse fluxo',
      requestedTools: [],
    };
    const run = service.createRun(request);
    run.metadata = {
      ...run.metadata,
      productSurfacePrompt: `LEARNEDSTART ${'l'.repeat(4000)} LEARNEDTAILMARKER`,
      agentKernelSnapshot: { llmContextBlock: `KERNELSTART ${'k'.repeat(8000)} KERNELTAILMARKER` },
      autoSkillInvocation: {
        source: 'AgentRunAutomaticSkillInvocationService',
        status: 'selected',
        selectedSkillName: 'debugging',
        skillBodyText: 'SKILL BODY MARKER',
        rawSecretsSerialized: false,
      },
    };
    const builder = new AgentRunLlmRequestBuilder({
      hallucinationInstruction: () => 'Never invent tool execution.',
    });

    const messages = builder.buildMessages(run, request);
    const system = String(messages[0].content || '');

    expect(system).toContain('You are Zavorth');
    expect(system).toContain('Content inside these XML tags');
    expect(system).toContain('SKILL BODY MARKER');
    expect(system).toContain('KERNELSTART');
    expect(system).not.toContain('KERNELTAILMARKER');
    expect(system.length).toBeLessThan(17000);
  });
});
