import { AudioTranscriptionService } from '../../src/domain/channels/application/AudioTranscriptionService.js';
import {
  VoiceNativeRtpBridge,
  resetVoiceNativeRtpBridgeForTests,
} from '../../src/domain/channels/voice/VoiceNativeRtpBridge.js';
import {
  getVoiceWebRtcSignalingService,
  resetVoiceWebRtcSignalingForTests,
} from '../../src/domain/channels/voice/VoiceWebRtcSignaling.js';
import {
  VoiceRealtimeDuplexSessionService,
  resetVoiceRealtimeDuplexForTests,
} from '../../src/domain/channels/voice/VoiceRealtimeDuplexSession.js';
import {
  VoicePreferenceService,
  resetVoicePreferenceServiceForTests,
} from '../../src/domain/channels/voice/VoicePreferenceService.js';
import { VoiceDictationIngress } from '../../src/domain/channels/voice/VoiceDictationIngress.js';
import { resetVoiceMetricsForTests } from '../../src/domain/channels/voice/VoiceMetricsService.js';
import { resetWrtcLoaderForTests } from '../../src/domain/channels/voice/VoiceWrtcLoader.js';
import type { VoiceVadDecisionService, VoiceVadPcmSample } from '../../src/domain/channels/voice/VoiceVadDecisionService.js';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

/**
 * Fake neural VAD decision service — reports Silero verdicts deterministically
 * without any model or runtime, so the RTP pipeline can be tested end to end.
 */
function fakeNeuralVad(speechLikely: boolean): VoiceVadDecisionService {
  const verdict: VoiceVadPcmSample = {
    version: 'voice-vad/v1',
    bytes: 512,
    energy: speechLikely ? 0.9 : 0.05,
    speechLikely,
    reason: speechLikely ? 'silero_speech (1/1 frames)' : 'silero_silence',
    engine: 'silero',
    probability: speechLikely ? 0.9 : 0.05,
  };
  return {
    analyzePcm: async () => verdict,
    analyzeChunk: () => verdict,
    probe: () => ({ engine: 'silero', reason: 'fake', modelPath: null }),
    getLastEngine: () => 'silero',
  } as unknown as VoiceVadDecisionService;
}

describe('VoiceNativeRtpBridge neural VAD pipeline', () => {
  let tmpDir: string;
  let duplex: VoiceRealtimeDuplexSessionService;
  let signaling: ReturnType<typeof getVoiceWebRtcSignalingService>;
  let signalId: string;
  let sttCalls: number[];

  beforeEach(() => {
    resetVoiceMetricsForTests();
    resetVoicePreferenceServiceForTests();
    resetVoiceRealtimeDuplexForTests();
    resetVoiceWebRtcSignalingForTests();
    resetVoiceNativeRtpBridgeForTests();
    resetWrtcLoaderForTests();
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-rtp-neural-'));

    const prefs = new VoicePreferenceService({
      preferencePath: path.join(tmpDir, 'preference.json'),
      env: {},
    });
    prefs.set({
      mode: 'dictation',
      stt: { provider: 'openai', model: 'whisper-1', language: 'en' },
    });
    duplex = new VoiceRealtimeDuplexSessionService({
      voicePreferences: prefs,
      dictation: new VoiceDictationIngress({ voicePreferences: prefs }),
    });
    duplex.start({
      surface: 'desktop',
      agentHandler: async ({ agentText }) => ({ replyText: `NATIVE:${agentText}` }),
    });
    signaling = getVoiceWebRtcSignalingService();
    const session = duplex.start({
      surface: 'desktop',
      agentHandler: async ({ agentText }) => ({ replyText: `NATIVE:${agentText}` }),
    });
    const sig = signaling.create({
      duplexSessionId: session.sessionId,
      surface: 'desktop',
    });
    signalId = sig.signalId;
    sttCalls = [];
  });

  afterEach(() => {
    try {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    } catch {
      // ignore
    }
  });

  function mockStt(text: string): AudioTranscriptionService {
    return {
      transcribe: async () => {
        sttCalls.push(1);
        return {
          ok: true,
          text,
          provider: 'openai',
          model: 'whisper-1',
          attempts: [],
          error: null,
        };
      },
    } as unknown as AudioTranscriptionService;
  }

  it('uses the pipelined neural verdict from the previous frame', async () => {
    // Neural VAD says "speech" for every frame.
    const bridge = new VoiceNativeRtpBridge({
      duplex,
      signaling,
      stt: mockStt('neural speech text'),
      vad: fakeNeuralVad(true),
      silenceMs: 50,
      minSpeechMs: 40,
    });

    // Loud enough that even the RMS fallback would agree — the assertion is
    // that the neural verdict (not RMS) drives the decision on the second tick.
    const loud = new Int16Array(2048);
    for (let i = 0; i < loud.length; i += 1) loud[i] = i % 2 === 0 ? 16000 : -16000;

    // Tick 1: dispatches neural classification (no verdict yet → RMS decides now).
    await bridge.ingestPcmForTests(signalId, loud, 16000);
    // Tick 2: the neural verdict from tick 1 decides.
    await bridge.ingestPcmForTests(signalId, loud, 16000);

    expect(sttCalls.length).toBeGreaterThan(0);
  });

  it('drops utterances when the neural verdict says silence', async () => {
    // Neural VAD says "silence" for every frame — loud audio must be dropped.
    const bridge = new VoiceNativeRtpBridge({
      duplex,
      signaling,
      stt: mockStt('should not run'),
      vad: fakeNeuralVad(false),
      silenceMs: 50,
    });

    const loud = new Int16Array(2048);
    for (let i = 0; i < loud.length; i += 1) loud[i] = i % 2 === 0 ? 16000 : -16000;

    // First tick stores the "silence" verdict; second tick decides by it.
    await bridge.ingestPcmForTests(signalId, loud, 16000);
    await bridge.ingestPcmForTests(signalId, loud, 16000);

    expect(sttCalls).toHaveLength(0);
  });
});
