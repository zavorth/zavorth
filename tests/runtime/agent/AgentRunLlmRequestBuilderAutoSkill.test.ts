import { AgentRunLlmRequestBuilder } from '../../../src/domain/execution/infrastructure/agent/flows/AgentRunLlmRequestBuilder';;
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
});
