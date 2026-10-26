import { VoiceMediaStreamDuplexService } from '../../../../src/domain/channels/voice/VoiceMediaStreamDuplex';
import type { AudioTranscriptionService } from '../../../../src/domain/channels/application/AudioTranscriptionService.js';
import {
  getVoiceRealtimeDuplexSessionService,
  resetVoiceRealtimeDuplexForTests,
} from '../../../../src/domain/channels/voice/VoiceRealtimeDuplexSession';
import { VoiceSteeringBridge } from '../../../../src/domain/channels/voice/VoiceSteeringBridge';

/** Deterministic STT stub — no network, no provider configuration. */
function fakeStt(text: string): AudioTranscriptionService {
  return {
    transcribe: async () => ({
      ok: true,
      text,
      provider: 'fake-stt',
      model: 'fake',
      attempts: [],
      error: null,
    }),
  } as unknown as AudioTranscriptionService;
}

/** Noise buffer with real energy so the VAD proxy marks it speech-likely. */
function speechAudio(): string {
  const buffer = Buffer.alloc(4096);
  for (let i = 0; i < buffer.length; i += 1) {
    buffer[i] = Math.floor(128 + 120 * Math.sin(i / 5));
  }
  return buffer.toString('base64');
}

describe('VoiceMediaStreamDuplex steering integration', () => {
  let duplex: ReturnType<typeof getVoiceRealtimeDuplexSessionService>;
  let agentCalls: string[];

  beforeEach(() => {
    resetVoiceRealtimeDuplexForTests();
    duplex = getVoiceRealtimeDuplexSessionService();
    agentCalls = [];
  });

  function startSession(): string {
    const session = duplex.start({
      surface: 'test',
      agentHandler: async ({ agentText }) => {
        agentCalls.push(agentText);
        return { replyText: `ack:${agentText}` };
      },
    });
    return session.sessionId;
  }

  function steeredBridge(): VoiceSteeringBridge {
    return new VoiceSteeringBridge({
      listActiveRuns: () => [
        { runId: 'run-1', sessionId: null, status: 'running', updatedAt: new Date().toISOString() },
      ],
      recordSteering: () => ({ ok: true, steeringId: 'steer-1' }),
    });
  }

  it('routes a bound utterance to the active run instead of the chat agent', async () => {
    const sessionId = startSession();
    const media = new VoiceMediaStreamDuplexService({
      duplex,
      stt: fakeStt('use the other address'),
      steeringBridge: steeredBridge(),
    });

    const result = await media.ingestAudioChunk({
      sessionId,
      audioBase64: speechAudio(),
      endOfUtterance: true,
      boundRunId: 'run-1',
    });

    expect(result.ok).toBe(true);
    expect(result.steered).toEqual(expect.objectContaining({
      runId: 'run-1',
      steeringId: 'steer-1',
    }));
    expect(result.utteranceFlushed).toBe(true);
    expect(agentCalls).toHaveLength(0);
  });

  it('keeps unbound utterances on the regular chat path', async () => {
    const sessionId = startSession();
    const media = new VoiceMediaStreamDuplexService({
      duplex,
      stt: fakeStt('hello there'),
      steeringBridge: steeredBridge(),
    });

    const result = await media.ingestAudioChunk({
      sessionId,
      audioBase64: speechAudio(),
      endOfUtterance: true,
    });

    expect(result.steered).toBeUndefined();
    expect(result.utteranceFlushed).toBe(true);
  });

  it('falls back to chat when the bound run is gone', async () => {
    const sessionId = startSession();
    const media = new VoiceMediaStreamDuplexService({
      duplex,
      stt: fakeStt('keep going'),
      steeringBridge: steeredBridge(),
    });

    const result = await media.ingestAudioChunk({
      sessionId,
      audioBase64: speechAudio(),
      endOfUtterance: true,
      boundRunId: 'run-gone',
    });

    expect(result.steered).toBeUndefined();
    expect(result.utteranceFlushed).toBe(true);
  });

  it('setSteeringBridge swaps the bridge at runtime', () => {
    const media = new VoiceMediaStreamDuplexService({ duplex });
    expect(() => media.setSteeringBridge(steeredBridge())).not.toThrow();
    expect(() => media.setSteeringBridge(null)).not.toThrow();
  });
});
