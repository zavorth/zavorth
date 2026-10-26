import {
  VoiceRealtimeDuplexSessionService,
  resetVoiceRealtimeDuplexForTests,
} from '../../src/domain/channels/voice/VoiceRealtimeDuplexSession.js';

describe('VoiceRealtimeDuplexSession S2S path', () => {
  beforeEach(() => resetVoiceRealtimeDuplexForTests());

  it('uses direct reply audio when S2S succeeds and skips the classic handler', async () => {
    const agentCalls: string[] = [];
    const service = new VoiceRealtimeDuplexSessionService();
    const session = service.start({
      surface: 'test',
      agentHandler: async ({ agentText }) => {
        agentCalls.push(agentText);
        return { replyText: 'classic reply' };
      },
      s2sHandler: async () => ({
        ok: true,
        replyAudioBase64: Buffer.from('direct-reply').toString('base64'),
        replyMimeType: 'audio/wav',
        replyTranscript: 'direct reply text',
        inputTranscript: 'hello',
        latencyMs: 5,
        error: null,
        fallback: 'handled' as const,
      }),
    });

    const result = await service.completeListenAudio(session.sessionId, {
      audio: Buffer.from('input'),
      mimeType: 'audio/wav',
    });

    expect(agentCalls).toHaveLength(0);
    expect(result.lastAgentText).toBe('direct reply text');
    expect(result.lastTtsAudio?.audioBase64).toBe(Buffer.from('direct-reply').toString('base64'));
    expect(result.lastTtsAudio?.provider).toBe('s2s');
    expect(result.phase).toBe('listening');
  });

  it('falls back to classic agent when S2S fails and provides a transcript', async () => {
    const agentCalls: string[] = [];
    const service = new VoiceRealtimeDuplexSessionService();
    const session = service.start({
      surface: 'test',
      agentHandler: async ({ agentText }) => {
        agentCalls.push(agentText);
        return { replyText: 'classic reply' };
      },
      s2sHandler: async () => ({
        ok: false,
        replyAudioBase64: null,
        replyMimeType: 'audio/wav',
        replyTranscript: null,
        inputTranscript: 'fallback transcript',
        latencyMs: 5,
        error: 'endpoint unavailable',
        fallback: 'classic' as const,
      }),
    });

    const result = await service.completeListenAudio(session.sessionId, {
      audio: Buffer.from('input'),
      mimeType: 'audio/wav',
    });

    expect(agentCalls).toEqual(['fallback transcript']);
    expect(result.lastAgentText).toBe('classic reply');
    expect(result.phase).toBe('listening');
  });

  it('keeps the classic path when no S2S handler is attached', async () => {
    const service = new VoiceRealtimeDuplexSessionService();
    const session = service.start({
      surface: 'test',
      agentHandler: async ({ agentText }) => ({ replyText: `classic:${agentText}` }),
    });

    const result = await service.completeListenAudio(session.sessionId, {
      audio: Buffer.from('input'),
      mimeType: 'audio/wav',
      transcriptFallback: 'classic input',
    });

    expect(result.lastAgentText).toBe('classic:classic input');
  });
});
