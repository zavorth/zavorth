import { AgentRunLlmRequestBuilder } from '../../../src/domain/execution/infrastructure/agent/flows/AgentRunLlmRequestBuilder';
import { AgentRunService } from '../../../src/domain/execution/infrastructure/agent/AgentRunService.js';

jest.setTimeout(120000);

describe('AgentRunLlmRequestBuilder requested tool guidance', () => {
  it('tells the model to invoke an explicitly requested visible tool before answering', () => {
    const service = new AgentRunService({
      now: () => new Date('2026-06-10T15:20:00.000Z'),
      idFactory: (prefix) => `${prefix}-requested-tool-guidance`,
    });
    const request = {
      userId: 'operator',
      channel: 'cli' as const,
      sessionId: 'session-requested-tool-guidance',
      text: 'antes de commitar, revisa isso com o conselho',
      requestedTools: ['review_council'],
    };
    const run = service.createRun(request);
    const builder = new AgentRunLlmRequestBuilder({
      hallucinationInstruction: () => 'Never invent tool execution.',
    });

    const messages = builder.buildMessages(run, request);

    expect(messages[0].content).toContain('If the user explicitly requested a visible tool by name or clear intent, invoke that tool before answering.');
  });
});
