import type { ZavorthPluginSpecializedBinding } from '../../contracts/core/PluginRuntimeContract.js';
import type {
  MeetingSpeechAudio,
  MeetingSpeechProvider,
  MeetingTranscriptionProvider,
  MeetingTranscriptionProviderSession,
} from './MeetingAgentParticipationContract.js';
import type { MeetingParticipationReadiness } from './MeetingParticipationContract.js';
import type {
  MeetingRealtimeProvider,
  MeetingRealtimeProviderSession,
} from './MeetingRealtimeProviderContract.js';

export type MeetingProviderBinding = ZavorthPluginSpecializedBinding & { readonly pluginId: string };

export interface MeetingProviderBindingSnapshot {
  readonly realtimeVoiceProviders?: readonly MeetingProviderBinding[];
  readonly transcriptionProviders?: readonly MeetingProviderBinding[];
  readonly ttsProviders?: readonly MeetingProviderBinding[];
}

const MAX_SYNTHESIZED_AUDIO_BYTES = 28_800_000;

export function pluginRealtimeVoiceProvider(binding: MeetingProviderBinding): MeetingRealtimeProvider {
  return {
    id: binding.id,
    aliases: bindingAliases(binding),
    readiness: (config) => bindingReadiness(binding, config, 'bidi'),
    hasCredentials: (config) => bindingReadiness(binding, config, 'bidi').ready,
    validateConfig: (config) => {
      const readiness = bindingReadiness(binding, config, 'bidi');
      return readiness.ready || readiness.code === 'realtime_credentials_required'
        ? undefined
        : readiness.message;
    },
    connect: async (request) => {
      const output = await requireHandler(binding)({
        action: 'connect',
        ...request,
      });
      return realtimeSession(output, binding.id);
    },
  };
}

export function pluginTranscriptionProvider(binding: MeetingProviderBinding): MeetingTranscriptionProvider {
  return {
    id: binding.id,
    aliases: bindingAliases(binding),
    readiness: (config) => bindingReadiness(binding, config, 'agent'),
    hasCredentials: (config) => bindingReadiness(binding, config, 'agent').ready,
    validateConfig: (config) => {
      const readiness = bindingReadiness(binding, config, 'agent');
      return readiness.ready || readiness.code === 'realtime_credentials_required'
        ? undefined
        : readiness.message;
    },
    connect: async (request) => {
      const output = await requireHandler(binding)({
        action: 'connect',
        ...request,
      });
      return transcriptionSession(output, binding.id);
    },
  };
}

export function pluginSpeechProvider(binding: MeetingProviderBinding): MeetingSpeechProvider {
  return {
    id: binding.id,
    aliases: bindingAliases(binding),
    readiness: (config) => bindingReadiness(binding, config, 'agent'),
    synthesize: async (request): Promise<MeetingSpeechAudio> => {
      const output = await requireHandler(binding)({
        action: 'synthesize',
        realtime: true,
        ...request,
      });
      if (!isRecord(output) || output.ok !== true || typeof output.audioBase64 !== 'string') {
        throw new Error(readOutputError(output, `The ${binding.id} TTS provider did not return realtime PCM16 audio.`));
      }
      const sampleRate = output.sampleRate;
      if (!Number.isSafeInteger(sampleRate) || (sampleRate as number) < 8_000 || (sampleRate as number) > 96_000) {
        throw new Error(`The ${binding.id} TTS provider returned an invalid PCM16 sample rate.`);
      }
      return {
        audio: decodePcm16(output.audioBase64, binding.id),
        sampleRate: sampleRate as number,
      };
    },
  };
}

function bindingReadiness(
  binding: MeetingProviderBinding,
  config: Readonly<Record<string, unknown>>,
  mode: 'agent' | 'bidi',
): MeetingParticipationReadiness {
  try {
    const output = requireHandler(binding)({ action: 'readiness', config, mode });
    if (output && typeof (output as Promise<unknown>).then === 'function') {
      return unavailable(`The ${binding.id} provider readiness handler must be synchronous.`);
    }
    if (!isRecord(output) || typeof output.ready !== 'boolean' || typeof output.message !== 'string') {
      return unavailable(`The ${binding.id} provider does not expose the canonical Meeting readiness contract.`);
    }
    const code = output.code === 'realtime_credentials_required' || output.code === 'audio_bridge_required' ||
      output.code === 'realtime_unavailable'
      ? output.code
      : undefined;
    return {
      ready: output.ready,
      ...(code ? { code } : {}),
      message: output.message,
    };
  } catch (error) {
    return unavailable(`The ${binding.id} provider readiness failed: ${errorMessage(error)}`);
  }
}

function realtimeSession(value: unknown, providerId: string): MeetingRealtimeProviderSession {
  if (!isRealtimeSession(value)) {
    throw new Error(`The ${providerId} realtime voice provider returned an invalid session.`);
  }
  return value;
}

function transcriptionSession(value: unknown, providerId: string): MeetingTranscriptionProviderSession {
  if (!isTranscriptionSession(value)) {
    throw new Error(`The ${providerId} transcription provider returned an invalid realtime session.`);
  }
  return value;
}

function isRealtimeSession(value: unknown): value is MeetingRealtimeProviderSession {
  return isRecord(value) && typeof value.isConnected === 'function' &&
    typeof value.sendInput === 'function' && typeof value.close === 'function';
}

function isTranscriptionSession(value: unknown): value is MeetingTranscriptionProviderSession {
  return isRecord(value) && typeof value.isConnected === 'function' &&
    typeof value.sendInput === 'function' && typeof value.close === 'function';
}

function requireHandler(binding: MeetingProviderBinding) {
  if (typeof binding.handler !== 'function') {
    throw new Error(`The ${binding.id} provider has no executable Plugin OS handler.`);
  }
  return binding.handler;
}

function bindingAliases(binding: MeetingProviderBinding): readonly string[] {
  const aliases = binding.metadata?.aliases;
  return Array.isArray(aliases)
    ? aliases.filter((alias): alias is string => typeof alias === 'string' && Boolean(alias.trim())).map((alias) => alias.trim().toLowerCase())
    : [];
}

function decodePcm16(value: string, providerId: string): Buffer {
  if (value.length > MAX_SYNTHESIZED_AUDIO_BYTES * 2 || value.length % 4 !== 0 ||
    !/^[A-Za-z0-9+/]*={0,2}$/u.test(value)) {
    throw new Error(`The ${providerId} TTS provider returned invalid base64 audio.`);
  }
  const audio = Buffer.from(value, 'base64');
  if (audio.toString('base64') !== value || !audio.byteLength || audio.byteLength % 2 !== 0 ||
    audio.byteLength > MAX_SYNTHESIZED_AUDIO_BYTES) {
    throw new Error(`The ${providerId} TTS provider returned invalid PCM16 audio.`);
  }
  return audio;
}

function readOutputError(output: unknown, fallback: string): string {
  return isRecord(output) && typeof output.message === 'string' && output.message.trim()
    ? output.message
    : fallback;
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
