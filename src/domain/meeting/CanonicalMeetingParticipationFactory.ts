import type { MeetingBrowserPage } from './MeetingBrowserDriver.js';
import type { MeetingProviderProfile } from './MeetingProviderCatalog.js';
import {
  CanonicalMeetingBrowserAudioBridge,
  MeetingAudioBridgeError,
} from './MeetingBrowserAudioBridge.js';
import type {
  MeetingAgentConsult,
  MeetingAgentToolPolicy,
  MeetingAgentTranscriptEntry,
  MeetingSpeechProvider,
  MeetingTranscriptionProvider,
  MeetingTranscriptionProviderSession,
} from './MeetingAgentParticipationContract.js';
import { MeetingAgentTalkbackQueue } from './MeetingAgentTalkbackQueue.js';
import type {
  MeetingParticipation,
  MeetingParticipationFactory,
  MeetingParticipationHealth,
  MeetingParticipationReadiness,
} from './MeetingParticipationContract.js';
import { configuredMeetingProviderReadiness } from './MeetingProviderReadiness.js';
import type { MeetingRealtimeProvider, MeetingRealtimeProviderSession } from './MeetingRealtimeProviderContract.js';
import { MeetingRealtimeOutputPump } from './MeetingRealtimeOutputPump.js';
import type { CanonicalMeetingMode } from './MeetingRuntimeContract.js';
import {
  resolveFabricMeetingSpeechProvider,
  resolveFabricMeetingTranscriptionProvider,
  type MeetingAdapterFabric,
} from './FabricMeetingProviderAdapters.js';
import {
  pluginRealtimeVoiceProvider,
  pluginSpeechProvider,
  pluginTranscriptionProvider,
  type MeetingProviderBindingSnapshot,
} from './PluginMeetingProviderAdapters.js';

const MAX_CONVERSATION_ENTRIES = 100;
const MAX_TTS_TEXT_CHARS = 3_500;

interface ProviderResolution<T> {
  readonly provider?: T;
  readonly error?: string;
}

export class MeetingParticipationError extends Error {
  constructor(
    readonly code: 'audio_bridge_required' | 'realtime_credentials_required' | 'realtime_unavailable',
    message: string,
    options?: ErrorOptions,
  ) {
    super(message, options);
    this.name = 'MeetingParticipationError';
  }
}

export class CanonicalMeetingParticipationFactory implements MeetingParticipationFactory {
  private readonly bridges = new WeakMap<MeetingBrowserPage, CanonicalMeetingBrowserAudioBridge>();

  constructor(private readonly options: {
    readonly providers?: readonly MeetingRealtimeProvider[];
    readonly transcriptionProviders?: readonly MeetingTranscriptionProvider[];
    readonly speechProviders?: readonly MeetingSpeechProvider[];
    readonly fabric?: MeetingAdapterFabric;
    readonly bindings?: () => MeetingProviderBindingSnapshot;
    readonly consultAgent?: MeetingAgentConsult;
    readonly agentAvailable?: () => boolean;
    readonly sleep?: (timeoutMs: number) => Promise<void>;
  } = {}) {}

  readiness(
    config: Readonly<Record<string, unknown>>,
    mode: Extract<CanonicalMeetingMode, 'agent' | 'bidi'> = 'bidi',
  ): MeetingParticipationReadiness {
    if (!configuredToolPolicy(config)) {
      return unavailable('Meeting realtime.toolPolicy must be safe-read-only, owner, or none.');
    }
    if (mode === 'bidi') {
      const providerId = configuredProviderId(config, 'voiceProvider');
      if (!providerId) {
        return unavailable('Meeting realtime.voiceProvider must name an installed realtime voice provider. No default provider is selected.');
      }
      const resolution = this.resolveVoiceProvider(providerId);
      if (resolution.error) return unavailable(resolution.error);
      if (!resolution.provider) return unavailable(`The "${providerId}" realtime voice provider is not installed in Plugin OS.`);
      return providerReadiness(resolution.provider, scopedProviderConfig(config, resolution.provider.id));
    }

    const transcriptionId = configuredProviderId(config, 'transcriptionProvider');
    if (!transcriptionId) {
      return unavailable('Meeting realtime.transcriptionProvider must name an installed streaming transcription provider for agent mode.');
    }
    const transcriptionResolution = this.resolveTranscriptionProvider(transcriptionId);
    if (transcriptionResolution.error) return unavailable(transcriptionResolution.error);
    const transcription = transcriptionResolution.provider;
    if (!transcription) return unavailable(`The "${transcriptionId}" Meeting STT provider is not installed in Adapter Fabric or Plugin OS.`);
    const transcriptionReadiness = providerReadiness(transcription, scopedProviderConfig(config, transcription.id));
    if (!transcriptionReadiness.ready) return transcriptionReadiness;

    const speechId = configuredProviderId(config, 'ttsProvider', false);
    if (!speechId) {
      return unavailable('Meeting realtime.ttsProvider must name an installed TTS provider for canonical-agent replies.');
    }
    const speechResolution = this.resolveSpeechProvider(speechId);
    if (speechResolution.error) return unavailable(speechResolution.error);
    const speech = speechResolution.provider;
    if (!speech) return unavailable(`The "${speechId}" Meeting TTS provider is not installed in Adapter Fabric or Plugin OS.`);
    const speechReadiness = speech.readiness(scopedProviderConfig(config, speech.id));
    if (!speechReadiness.ready) return speechReadiness;
    if (!this.options.consultAgent || this.options.agentAvailable?.() === false) {
      return unavailable('The canonical Zavorth agent gateway is not available for Meeting agent consultation.');
    }
    return {
      ready: true,
      message: `Agent mode uses ${transcription.id} streaming STT, the canonical Zavorth agent, and ${speech.id} TTS. A real join must still verify these sessions and isolated browser audio.`,
    };
  }

  async prepare(request: {
    readonly sessionId: string;
    readonly mode: Extract<CanonicalMeetingMode, 'agent' | 'bidi'>;
    readonly page: MeetingBrowserPage;
    readonly profile: MeetingProviderProfile;
    readonly meetingUrl: string;
    readonly config: Readonly<Record<string, unknown>>;
  }): Promise<void> {
    const readinessTimeoutMs = optionalNumber(request.config.audioBridgeTimeoutMs, 1_000, 60_000) ?? 10_000;
    const bridge = new CanonicalMeetingBrowserAudioBridge(request.page, request.sessionId, {
      profile: request.profile,
      meetingUrl: request.meetingUrl,
      readinessTimeoutMs,
      ...(this.options.sleep ? { sleep: this.options.sleep } : {}),
    });
    await bridge.prepare();
    this.bridges.set(request.page, bridge);
  }

  async start(request: Parameters<MeetingParticipationFactory['start']>[0]): Promise<MeetingParticipation> {
    const readiness = this.readiness(request.config, request.mode);
    if (!readiness.ready) {
      throw new MeetingParticipationError(readiness.code || 'realtime_unavailable', readiness.message);
    }
    const preparedBridge = this.bridges.get(request.page);
    if (!preparedBridge) {
      throw new MeetingParticipationError(
        'audio_bridge_required',
        'The isolated browser audio bridge was not prepared before provider navigation.',
      );
    }
    const bridge: CanonicalMeetingBrowserAudioBridge = preparedBridge;

    let voiceSession: MeetingRealtimeProviderSession | undefined;
    let transcriptionSession: MeetingTranscriptionProviderSession | undefined;
    let talkback: MeetingAgentTalkbackQueue | undefined;
    let providerConnected = false;
    let realtimeReady = false;
    let stopped = false;
    let stopPromise: Promise<void> | undefined;
    let lastError: string | undefined;
    let browserHealth = bridge.health();
    let speechChain: Promise<void> = Promise.resolve();
    let speechAbortController = new AbortController();
    let speechGeneration = 0;
    const conversation: MeetingAgentTranscriptEntry[] = [];
    const output = new MeetingRealtimeOutputPump(bridge, stopAfterFailure);

    const append = (role: MeetingAgentTranscriptEntry['role'], text: string): void => {
      const normalized = text.trim();
      if (stopped || !normalized) return;
      conversation.push({ role, text: normalized });
      if (conversation.length > MAX_CONVERSATION_ENTRIES) conversation.shift();
      request.appendTranscript({ speaker: role === 'assistant' ? 'Zavorth' : 'Meeting audio', text: normalized });
    };

    const consult: NonNullable<Parameters<MeetingRealtimeProvider['connect']>[0]['consultAgent']> = async (consultRequest) => {
      if (!this.options.consultAgent) throw new Error('The canonical Zavorth agent gateway is unavailable.');
      return await this.options.consultAgent({
        sessionId: request.sessionId,
        agentId: request.agentId,
        meetingUrl: request.meetingUrl,
        question: consultRequest.question,
        ...(consultRequest.context ? { context: consultRequest.context } : {}),
        responseStyle: consultRequest.responseStyle,
        transcript: conversation.map((entry) => ({ ...entry })),
        toolPolicy: configuredToolPolicy(request.config) || 'safe-read-only',
        signal: consultRequest.signal,
      });
    };

    const stop = async (): Promise<void> => {
      if (stopPromise) return await stopPromise;
      stopped = true;
      realtimeReady = false;
      providerConnected = false;
      bridge.onInput = undefined;
      talkback?.close();
      speechGeneration += 1;
      speechAbortController.abort(new Error('Meeting realtime participation stopped.'));
      output.stop();
      stopPromise = (async () => {
        const failures: unknown[] = [];
        for (const session of [voiceSession, transcriptionSession]) {
          if (!session) continue;
          try {
            await session.close();
          } catch (error) {
            failures.push(error);
          }
        }
        try {
          await output.drain();
        } catch (error) {
          failures.push(error);
        }
        try {
          await bridge.stop();
        } catch (error) {
          failures.push(error);
        }
        if (failures.length) throw new AggregateError(failures, 'Meeting realtime participation did not stop cleanly.');
      })();
      return await stopPromise;
    };

    function stopAfterFailure(error: unknown): void {
      if (stopped) return;
      lastError = errorMessage(error);
      realtimeReady = false;
      void stop().catch((cleanupError) => {
        lastError = `${lastError || 'Meeting realtime failed'}; cleanup failed: ${errorMessage(cleanupError)}`;
      });
    }

    function interruptAgentSpeech(): void {
      if (stopped) return;
      talkback?.interrupt();
      speechGeneration += 1;
      speechAbortController.abort(new Error('Meeting participant interrupted the agent response.'));
      speechAbortController = new AbortController();
      output.clear();
    }

    try {
      browserHealth = await bridge.start();
      if (request.mode === 'bidi') {
        const providerId = configuredProviderId(request.config, 'voiceProvider') || '';
        const resolution = this.resolveVoiceProvider(providerId);
        const provider = resolution.provider;
        if (resolution.error || !provider) {
          throw new Error(resolution.error || `The "${providerId}" realtime voice provider disappeared before connection.`);
        }
        voiceSession = await provider.connect({
          mode: 'bidi',
          agentId: request.agentId,
          config: scopedProviderConfig(request.config, provider.id),
          consultAgent: this.options.consultAgent && configuredToolPolicy(request.config) !== 'none' ? consult : undefined,
          events: {
            onOutputAudio: (audio) => {
              if (!stopped && realtimeReady) output.enqueue(audio);
            },
            onTranscript: ({ role, text }) => append(role, text),
            onClearOutput: () => output.clear(),
            onError: (error) => {
              if (!stopped) lastError = error.message;
            },
            onClose: (reason) => stopAfterFailure(new Error(reason)),
          },
        });
      } else {
        const transcriptionId = configuredProviderId(request.config, 'transcriptionProvider') || '';
        const transcriptionResolution = this.resolveTranscriptionProvider(transcriptionId);
        const transcription = transcriptionResolution.provider;
        const speechId = configuredProviderId(request.config, 'ttsProvider', false) || '';
        const speechResolution = this.resolveSpeechProvider(speechId);
        const speech = speechResolution.provider;
        if (transcriptionResolution.error || speechResolution.error) {
          throw new Error(transcriptionResolution.error || speechResolution.error);
        }
        if (!transcription || !speech) throw new Error('The configured agent STT/TTS providers disappeared before connection.');
        const speechConfig = scopedProviderConfig(request.config, speech.id);
        talkback = new MeetingAgentTalkbackQueue({
          debounceMs: optionalNumber(request.config.turnDebounceMs, 0, 5_000) ?? 900,
          isStopped: () => stopped,
          consult: async (question, signal) => await consult({ question, responseStyle: 'Brief, natural spoken answer for a live meeting.', signal }),
          deliver: (text) => {
            const generation = speechGeneration;
            const signal = speechAbortController.signal;
            append('assistant', text);
            speechChain = speechChain.then(async () => {
              for (const chunk of chunkSpeechText(text)) {
                if (stopped || generation !== speechGeneration || signal.aborted) return;
                const synthesized = await speech.synthesize({
                  text: chunk,
                  config: speechConfig,
                  signal,
                });
                if (!stopped && generation === speechGeneration && !signal.aborted) {
                  output.enqueue(synthesized.audio, synthesized.sampleRate);
                }
              }
            }).catch((error: unknown) => {
              if (!stopped && generation === speechGeneration && !signal.aborted) {
                lastError = `Meeting TTS failed: ${errorMessage(error)}`;
              }
            });
          },
          onError: (error) => {
            if (!stopped) lastError = `Meeting agent consultation failed: ${error.message}`;
          },
        });
        transcriptionSession = await transcription.connect({
          config: scopedProviderConfig(request.config, transcription.id),
          events: {
            onTranscript: (text) => {
              append('participant', text);
              talkback?.enqueue(text);
            },
            onSpeechStart: interruptAgentSpeech,
            onError: (error) => stopAfterFailure(error),
            onClose: (reason) => stopAfterFailure(new Error(reason)),
          },
        });
      }

      if (stopped) throw new Error('Meeting participation stopped while the provider was connecting.');
      const activeSession = voiceSession || transcriptionSession;
      providerConnected = activeSession?.isConnected() === true;
      realtimeReady = providerConnected;
      if (!realtimeReady || !activeSession) throw new Error('The Meeting provider returned a session that is not connected.');
      bridge.onInput = (audio) => {
        if (stopped || !realtimeReady) return;
        try {
          activeSession.sendInput(audio);
        } catch (error) {
          stopAfterFailure(error);
        }
      };
      browserHealth = await bridge.refreshHealth();
      const health = participationHealth();
      if (!health.audioInputActive || !health.audioOutputActive) {
        throw new MeetingAudioBridgeError('The isolated browser audio bridge became unavailable during realtime setup.');
      }
      return { health: participationHealth, refreshHealth, stop };
    } catch (error) {
      let cleanupFailure: unknown;
      try {
        await stop();
      } catch (cleanupError) {
        cleanupFailure = cleanupError;
      }
      const cleanupMessage = cleanupFailure ? ` Cleanup also failed: ${errorMessage(cleanupFailure)}` : '';
      const cause = cleanupFailure ? new AggregateError([error, cleanupFailure], 'Meeting start and cleanup failed.') : error;
      if (error instanceof MeetingParticipationError) {
        throw new MeetingParticipationError(error.code, `${error.message}${cleanupMessage}`, { cause });
      }
      if (error instanceof MeetingAudioBridgeError) {
        throw new MeetingParticipationError('audio_bridge_required', `${error.message}${cleanupMessage}`, { cause });
      }
      throw new MeetingParticipationError(
        'realtime_unavailable',
        `Canonical Meeting realtime participation could not start: ${errorMessage(error)}.${cleanupMessage}`,
        { cause },
      );
    }

    function participationHealth(): MeetingParticipationHealth {
      const activeSession = voiceSession || transcriptionSession;
      const connected = providerConnected && activeSession?.isConnected() === true;
      return {
        providerConnected: connected,
        realtimeReady: realtimeReady && connected,
        audioInputActive: !stopped && browserHealth.contextState === 'running' && browserHealth.captureSources > 0,
        audioOutputActive: !stopped && browserHealth.contextState === 'running' && browserHealth.outputTrackLive,
        ...(lastError || browserHealth.lastError
          ? { lastError: lastError || browserHealth.lastError }
          : {}),
      };
    }

    async function refreshHealth(): Promise<MeetingParticipationHealth> {
      if (!stopped) browserHealth = await bridge.refreshHealth();
      return participationHealth();
    }
  }

  private resolveVoiceProvider(selectedId: string): ProviderResolution<MeetingRealtimeProvider> {
    const direct = resolveProviderList(this.options.providers || [], selectedId, 'realtime voice');
    if (direct.provider || direct.error) return direct;
    const bindings = (this.options.bindings?.().realtimeVoiceProviders || []).map(pluginRealtimeVoiceProvider);
    return resolveProviderList(bindings, selectedId, 'realtime voice');
  }

  private resolveTranscriptionProvider(selectedId: string): ProviderResolution<MeetingTranscriptionProvider> {
    const direct = resolveProviderList(this.options.transcriptionProviders || [], selectedId, 'STT');
    if (direct.provider || direct.error) return direct;
    const fabric = resolveFabricMeetingTranscriptionProvider(this.options.fabric, selectedId);
    if (fabric.provider || fabric.error) return fabric;
    const bindings = (this.options.bindings?.().transcriptionProviders || []).map(pluginTranscriptionProvider);
    return resolveProviderList(bindings, selectedId, 'STT');
  }

  private resolveSpeechProvider(selectedId: string): ProviderResolution<MeetingSpeechProvider> {
    const direct = resolveProviderList(this.options.speechProviders || [], selectedId, 'TTS');
    if (direct.provider || direct.error) return direct;
    const fabric = resolveFabricMeetingSpeechProvider(this.options.fabric, selectedId);
    if (fabric.provider || fabric.error) return fabric;
    const bindings = (this.options.bindings?.().ttsProviders || []).map(pluginSpeechProvider);
    return resolveProviderList(bindings, selectedId, 'TTS');
  }
}

function configuredProviderId(
  config: Readonly<Record<string, unknown>>,
  key: 'voiceProvider' | 'transcriptionProvider' | 'ttsProvider',
  allowLegacyAlias = true,
): string | undefined {
  const selected = config[key] ?? (allowLegacyAlias ? config.provider : undefined);
  return typeof selected === 'string' && selected.trim() ? selected.trim().toLowerCase() : undefined;
}

function providerMatches(
  provider: { readonly id: string; readonly aliases?: readonly string[] },
  selectedId: string,
): boolean {
  const id = selectedId.toLowerCase();
  return provider.id.toLowerCase() === id || provider.aliases?.some((alias) => alias.toLowerCase() === id) === true;
}

function resolveProviderList<T extends { readonly id: string; readonly aliases?: readonly string[] }>(
  providers: readonly T[],
  selectedId: string,
  kind: 'realtime voice' | 'STT' | 'TTS',
): ProviderResolution<T> {
  const matches = providers.filter((provider) => providerMatches(provider, selectedId));
  if (matches.length > 1) {
    return { error: `The "${selectedId}" Meeting ${kind} selection is ambiguous.` };
  }
  return matches[0] ? { provider: matches[0] } : {};
}

function providerReadiness(
  provider: MeetingRealtimeProvider | MeetingTranscriptionProvider,
  config: Readonly<Record<string, unknown>>,
): MeetingParticipationReadiness {
  return provider.readiness?.(config) || configuredMeetingProviderReadiness(provider, config);
}

function scopedProviderConfig(
  config: Readonly<Record<string, unknown>>,
  providerId: string,
): Readonly<Record<string, unknown>> {
  const shared = Object.fromEntries(Object.entries(config).filter(([key]) => key !== 'providers'));
  const providers = isRecord(config.providers) ? config.providers : undefined;
  const scoped = providers && isRecord(providers[providerId]) ? providers[providerId] : undefined;
  if (!scoped) return shared;
  const providerOwned = Object.fromEntries(Object.entries(scoped).filter(([key]) => key !== 'providers'));
  return { ...shared, ...providerOwned };
}

function configuredToolPolicy(config: Readonly<Record<string, unknown>>): MeetingAgentToolPolicy | undefined {
  if (config.toolPolicy === undefined) return 'safe-read-only';
  return config.toolPolicy === 'safe-read-only' || config.toolPolicy === 'owner' || config.toolPolicy === 'none'
    ? config.toolPolicy
    : undefined;
}

function chunkSpeechText(text: string): string[] {
  const chunks: string[] = [];
  let remaining = text.trim();
  while (remaining.length > MAX_TTS_TEXT_CHARS) {
    const boundary = remaining.lastIndexOf(' ', MAX_TTS_TEXT_CHARS);
    const splitAt = boundary >= 1_000 ? boundary : MAX_TTS_TEXT_CHARS;
    chunks.push(remaining.slice(0, splitAt).trim());
    remaining = remaining.slice(splitAt).trim();
  }
  if (remaining) chunks.push(remaining);
  return chunks;
}

function optionalNumber(value: unknown, minimum: number, maximum: number): number | undefined {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= minimum && value <= maximum
    ? value
    : undefined;
}

function unavailable(message: string): MeetingParticipationReadiness {
  return { ready: false, code: 'realtime_unavailable', message };
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}
