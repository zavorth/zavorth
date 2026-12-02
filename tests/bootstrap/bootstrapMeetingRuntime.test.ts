import { randomUUID } from 'node:crypto';
import { describe, expect, it } from '@jest/globals';
import {
  createFoundationMeetingAgentConsult,
  wireFoundationMeetingRuntime,
} from '../../src/bootstrap/bootstrapMeetingRuntime.js';
import type {
  AgentRunExecutionOptions,
  UniversalAgentRequest,
  UniversalAgentRunResult,
  ZavorthAgentGateway,
} from '../../src/domain/execution/infrastructure/agent/index.js';
import type { MeetingAgentConsultRequest } from '../../src/domain/meeting/MeetingAgentParticipationContract.js';
import type { ISpeechTranscriptionAdapter } from '../../src/domain/channels/infrastructure/adapters/speech/stt/SpeechTranscriptionContract.js';
import type { ISpeechSynthesisAdapter } from '../../src/domain/channels/infrastructure/adapters/speech/tts/SpeechSynthesisContract.js';
import { adapterFabric } from '../../src/domain/providers/infrastructure/fabric/AdapterFabricRegistry.js';
import {
  describeSpeechSynthesisAdapter,
  describeSpeechTranscriptionAdapter,
} from '../../src/domain/providers/infrastructure/fabric/AdapterFabricAbsorption.js';
import {
  configureMeetingPluginRuntime,
  getSharedMeetingRuntime,
} from '../../src/domain/meeting/PluginMeetingAdapterHost.js';
import type { MeetingBrowserDriver } from '../../src/domain/meeting/MeetingBrowserDriver.js';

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

  it('wires the shared production runtime to the Fabric singleton before Plugin OS fallback', async () => {
    const suffix = randomUUID();
    const sttId = `composition-stt-${suffix}`;
    const ttsId = `composition-tts-${suffix}`;
    const stt: ISpeechTranscriptionAdapter = {
      providerId: sttId,
      transport: 'http',
      modelId: 'stt-model',
      meetingCapabilities: { pcm16WavInput: true },
      isAvailable: () => true,
      hasCredentials: () => true,
      transcribe: async () => {
        throw new Error('Not used by the composition readiness test.');
      },
    };
    const tts: ISpeechSynthesisAdapter = {
      providerId: ttsId,
      transport: 'http',
      modelId: 'tts-model',
      defaultVoiceId: null,
      meetingCapabilities: { pcm16WavOutput: true },
      isAvailable: () => true,
      hasCredentials: () => true,
      listVoices: () => [],
      synthesize: async () => {
        throw new Error('Not used by the composition readiness test.');
      },
    };
    const browserDriver: MeetingBrowserDriver = {
      probe: async () => ({
        available: true,
        engine: 'playwright-chromium',
        message: 'Deterministic composition test browser.',
      }),
      openPersistentContext: async () => {
        throw new Error('The status check must not open a browser.');
      },
    };
    const workspacePath = `C:\\workspace\\meeting-fabric-${suffix}`;
    adapterFabric.register(describeSpeechTranscriptionAdapter(stt));
    adapterFabric.register(describeSpeechSynthesisAdapter(tts));
    let runtime: ReturnType<typeof getSharedMeetingRuntime> | undefined;
    try {
      wireFoundationMeetingRuntime({
        agentGateway: {
          handle: async () => {
            throw new Error('Not used by the composition readiness test.');
          },
        },
        workspacePath,
        bindings: () => {
          throw new Error('Plugin OS fallback must not run when Fabric resolves both providers.');
        },
      });
      runtime = getSharedMeetingRuntime(workspacePath, { browserDriver });
      runtime.configureProvider('google-meet', {
        realtime: { transcriptionProvider: sttId, ttsProvider: ttsId },
      });

      const setup = await runtime.setupProvider('google-meet', 'status', 'agent');
      const agentMode = setup.modes.find((mode) => mode.mode === 'agent');
      const realtime = agentMode?.checks.find((check) => check.id === 'realtime');
      expect(realtime).toMatchObject({ state: 'unknown' });
      expect(realtime?.message).toContain(`${sttId} streaming STT`);
      expect(realtime?.message).toContain(`${ttsId} TTS`);
      expect(agentMode?.userReady).toBe(false);
    } finally {
      await runtime?.close();
      adapterFabric.unregisterProvider(sttId);
      adapterFabric.unregisterProvider(ttsId);
      configureMeetingPluginRuntime({});
    }
  });
});
