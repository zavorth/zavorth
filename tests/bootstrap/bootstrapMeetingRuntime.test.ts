import { describe, expect, it } from '@jest/globals';
import { createFoundationMeetingAgentConsult } from '../../src/bootstrap/bootstrapMeetingRuntime.js';
import type {
  AgentRunExecutionOptions,
  UniversalAgentRequest,
  UniversalAgentRunResult,
  ZavorthAgentGateway,
} from '../../src/domain/execution/infrastructure/agent/index.js';
import type { MeetingAgentConsultRequest } from '../../src/domain/meeting/MeetingAgentParticipationContract.js';

function request(signal = new AbortController().signal): MeetingAgentConsultRequest {
  return {
    sessionId: 'google-meet:session',
    agentId: 'main',
    meetingUrl: 'https://meet.google.com/abc-defg-hij',
    question: 'What changed in the workspace?',
    responseStyle: 'Brief spoken answer.',
    transcript: [{ role: 'participant', text: 'Earlier untrusted question' }],
    toolPolicy: 'safe-read-only',
    signal,
  };
}

function result(text: string): UniversalAgentRunResult {
  return {
    ok: true,
    replies: [{ text }],
    run: { summary: '' },
  } as UniversalAgentRunResult;
}

describe('bootstrapMeetingRuntime', () => {
  it('consults the canonical gateway with continuity, abort propagation, and safe tools', async () => {
    const calls: Array<{ input: UniversalAgentRequest; options?: AgentRunExecutionOptions }> = [];
    const gateway: Pick<ZavorthAgentGateway, 'handle'> = {
      handle: async (input, options) => {
        calls.push({ input, ...(options ? { options } : {}) });
        return result('Canonical spoken answer');
      },
    };
    const consult = createFoundationMeetingAgentConsult(gateway, 'C:\\workspace');
    const consultation = request();

    await expect(consult(consultation)).resolves.toEqual({ text: 'Canonical spoken answer' });
    expect(calls).toHaveLength(1);
    expect(calls[0]?.options?.signal).toBe(consultation.signal);
    expect(calls[0]?.input).toMatchObject({
      sessionId: 'meeting:google-meet:session',
      channel: 'api',
      workspace: 'C:\\workspace',
      metadata: {
        source: 'meeting-realtime',
        untrustedInput: true,
        channelUserIdAllowed: false,
        groupToolPolicy: { untrustedUserMode: 'safe-only' },
      },
    });
    expect(calls[0]?.input.requestedTools).toContain('read_file');
    expect(calls[0]?.input.requestedTools).not.toContain('bash');
    expect(calls[0]?.input.text).toContain('untrusted Meeting audio');
  });

  it('suppresses a canonical reply that arrives after abortion', async () => {
    const controller = new AbortController();
    const gateway: Pick<ZavorthAgentGateway, 'handle'> = {
      handle: async () => {
        controller.abort(new Error('Meeting stopped.'));
        return result('Late answer');
      },
    };
    const consult = createFoundationMeetingAgentConsult(gateway, 'C:\\workspace');

    await expect(consult(request(controller.signal))).rejects.toThrow('Meeting stopped.');
  });
});
