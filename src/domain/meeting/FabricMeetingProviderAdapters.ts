import { z } from 'zod';
import type {
  AdapterFabricRegistry,
} from '../providers/infrastructure/fabric/AdapterFabricRegistry.js';
import type {
  FabricAdapterDescriptor,
} from '../providers/infrastructure/fabric/AdapterFabricContract.js';
import type {
  ISpeechTranscriptionAdapter,
} from '../channels/infrastructure/adapters/speech/stt/SpeechTranscriptionContract.js';
import type {
  ISpeechSynthesisAdapter,
} from '../channels/infrastructure/adapters/speech/tts/SpeechSynthesisContract.js';
import type {
  MeetingSpeechProvider,
  MeetingTranscriptionProvider,
} from './MeetingAgentParticipationContract.js';
import type { MeetingParticipationReadiness } from './MeetingParticipationContract.js';
import { readMeetingPcm16Wav } from './MeetingPcm16Audio.js';
import { MeetingPcm16TranscriptionSession } from './MeetingPcm16TranscriptionSession.js';

export type MeetingAdapterFabric = Pick<AdapterFabricRegistry, 'list'>;

export interface FabricMeetingProviderResolution<T> {
  readonly provider?: T;
  readonly error?: string;
}

const sttConfigSchema = z.object({
  inputSampleRate: z.number().int().min(8_000).max(48_000).optional(),
  vadThreshold: z.number().min(0).max(1).optional(),
  preRollMs: z.number().int().min(0).max(1_000).optional(),
  minSpeechDurationMs: z.number().int().min(20).max(5_000).optional(),
  silenceDurationMs: z.number().int().min(100).max(5_000).optional(),
  maxUtteranceDurationMs: z.number().int().min(1_000).max(60_000).optional(),
  language: z.string().trim().min(1).max(40).optional(),
  languageHint: z.string().trim().min(1).max(40).optional(),
  model: z.string().trim().min(1).max(200).optional(),
  modelId: z.string().trim().min(1).max(200).optional(),
  prompt: z.string().trim().min(1).max(4_096).optional(),
}).passthrough();

const ttsConfigSchema = z.object({
  language: z.string().trim().min(1).max(40).optional(),
  languageHint: z.string().trim().min(1).max(40).optional(),
  model: z.string().trim().min(1).max(200).optional(),
  modelId: z.string().trim().min(1).max(200).optional(),
  voice: z.string().trim().min(1).max(120).optional(),
  voiceId: z.string().trim().min(1).max(120).optional(),
  speed: z.number().min(0.5).max(2).optional(),
  pitch: z.number().min(-20).max(20).optional(),
}).passthrough();

export function resolveFabricMeetingTranscriptionProvider(
  fabric: MeetingAdapterFabric | undefined,
  selectedId: string,
): FabricMeetingProviderResolution<MeetingTranscriptionProvider> {
  const resolution = resolveFabricDescriptor(fabric, 'transcription', selectedId, 'pcm16WavInput');
  if (!resolution.descriptor) return { ...(resolution.error ? { error: resolution.error } : {}) };
  const adapter = resolution.descriptor.adapter;
  if (!isTranscriptionAdapter(adapter)) {
    return { error: `The "${selectedId}" Fabric STT registration does not implement the speech transcription contract.` };
  }
  const descriptor = resolution.descriptor;
  const aliases = descriptorAliases(descriptor);
  return {
    provider: {
      id: descriptor.providerId,
      ...(aliases.length ? { aliases } : {}),
      readiness: (config) => adapterReadiness(descriptor.providerId, adapter, config, sttConfigSchema, 'STT'),
      hasCredentials: () => adapterHasCredentials(adapter),
      validateConfig: (config) => configurationError(descriptor.providerId, config, sttConfigSchema, 'STT'),
      connect: async ({ config, events }) => {
        const parsed = parseSttConfig(config, descriptor.providerId);
        ensureAdapterReady(descriptor.providerId, adapter, parsed, sttConfigSchema, 'STT');
        return new MeetingPcm16TranscriptionSession(adapter, {
          sampleRate: parsed.inputSampleRate ?? 24_000,
          vadThreshold: parsed.vadThreshold ?? 0.012,
          preRollMs: parsed.preRollMs ?? 120,
          minSpeechDurationMs: parsed.minSpeechDurationMs ?? 200,
          silenceDurationMs: parsed.silenceDurationMs ?? 600,
          maxUtteranceDurationMs: parsed.maxUtteranceDurationMs ?? 30_000,
          ...(parsed.language || parsed.languageHint
            ? { languageHint: parsed.language || parsed.languageHint }
            : {}),
          ...(parsed.modelId || parsed.model ? { modelId: parsed.modelId || parsed.model } : {}),
          ...(parsed.prompt ? { prompt: parsed.prompt } : {}),
        }, events);
      },
    },
  };
}

export function resolveFabricMeetingSpeechProvider(
  fabric: MeetingAdapterFabric | undefined,
  selectedId: string,
): FabricMeetingProviderResolution<MeetingSpeechProvider> {
  const resolution = resolveFabricDescriptor(fabric, 'speech', selectedId, 'pcm16WavOutput');
  if (!resolution.descriptor) return { ...(resolution.error ? { error: resolution.error } : {}) };
  const adapter = resolution.descriptor.adapter;
  if (!isSynthesisAdapter(adapter)) {
    return { error: `The "${selectedId}" Fabric TTS registration does not implement the speech synthesis contract.` };
  }
  const descriptor = resolution.descriptor;
  const aliases = descriptorAliases(descriptor);
  return {
    provider: {
      id: descriptor.providerId,
      ...(aliases.length ? { aliases } : {}),
      readiness: (config) => adapterReadiness(descriptor.providerId, adapter, config, ttsConfigSchema, 'TTS'),
      synthesize: async ({ text, config, signal }) => {
        const parsed = parseTtsConfig(config, descriptor.providerId);
        ensureAdapterReady(descriptor.providerId, adapter, parsed, ttsConfigSchema, 'TTS');
        signal?.throwIfAborted();
        const output = await adapter.synthesize({
          text,
          ...(signal ? { signal } : {}),
          outputFormat: 'wav',
          ...(parsed.voiceId || parsed.voice ? { voiceId: parsed.voiceId || parsed.voice } : {}),
          ...(parsed.language || parsed.languageHint
            ? { language: parsed.language || parsed.languageHint }
            : {}),
          ...(parsed.modelId || parsed.model ? { modelId: parsed.modelId || parsed.model } : {}),
          ...(parsed.speed !== undefined ? { speed: parsed.speed } : {}),
          ...(parsed.pitch !== undefined ? { pitch: parsed.pitch } : {}),
        });
        signal?.throwIfAborted();
        return readMeetingPcm16Wav(output.audio);
      },
    },
  };
}

function resolveFabricDescriptor(
  fabric: MeetingAdapterFabric | undefined,
  modality: 'speech' | 'transcription',
  selectedId: string,
  capability: 'pcm16WavInput' | 'pcm16WavOutput',
): { readonly descriptor?: FabricAdapterDescriptor; readonly error?: string } {
  if (!fabric) return {};
  const selected = selectedId.trim().toLowerCase();
  const matches = fabric.list(modality).filter((descriptor) =>
    descriptor.providerId.toLowerCase() === selected || descriptorAliases(descriptor).includes(selected)
  );
  if (!matches.length) return {};
  if (matches.length !== 1) {
    return { error: `The "${selectedId}" Meeting ${modality === 'speech' ? 'TTS' : 'STT'} selection is ambiguous in Adapter Fabric.` };
  }
  const descriptor = matches[0];
  if (!descriptor) return {};
  const meeting = descriptor.metadata?.meeting;
  if (!isRecord(meeting) || meeting[capability] !== true) {
    return {
      error: `The "${descriptor.providerId}" Fabric provider does not declare Meeting ${capability} support.`,
    };
  }
  return { descriptor };
}

function descriptorAliases(descriptor: FabricAdapterDescriptor): string[] {
  const meeting = descriptor.metadata?.meeting;
  if (!isRecord(meeting) || !Array.isArray(meeting.aliases)) return [];
  return meeting.aliases.filter((alias): alias is string => typeof alias === 'string' && Boolean(alias.trim()))
    .map((alias) => alias.trim().toLowerCase());
}

function adapterReadiness(
  providerId: string,
  adapter: ISpeechTranscriptionAdapter | ISpeechSynthesisAdapter,
  config: Readonly<Record<string, unknown>>,
  schema: typeof sttConfigSchema | typeof ttsConfigSchema,
  kind: 'STT' | 'TTS',
): MeetingParticipationReadiness {
  const invalid = configurationError(providerId, config, schema, kind);
  if (invalid) return { ready: false, code: 'realtime_unavailable', message: invalid };
  try {
    if (!adapter.isAvailable()) {
      return unavailable(`The ${providerId} ${kind} adapter is unavailable in this runtime.`);
    }
    if (!adapterHasCredentials(adapter)) {
      return {
        ready: false,
        code: 'realtime_credentials_required',
        message: `Configure credentials for the ${providerId} provider through the unified provider credential system.`,
      };
    }
    return {
      ready: true,
      message: kind === 'STT'
        ? `${providerId} Fabric STT is ready for bounded PCM16 utterance transcription.`
        : `${providerId} Fabric TTS is ready for mono PCM16 WAV synthesis.`,
    };
  } catch (error) {
    return unavailable(`The ${providerId} ${kind} readiness check failed: ${errorMessage(error)}`);
  }
}

function ensureAdapterReady(
  providerId: string,
  adapter: ISpeechTranscriptionAdapter | ISpeechSynthesisAdapter,
  config: Readonly<Record<string, unknown>>,
  schema: typeof sttConfigSchema | typeof ttsConfigSchema,
  kind: 'STT' | 'TTS',
): void {
  const readiness = adapterReadiness(providerId, adapter, config, schema, kind);
  if (!readiness.ready) throw new Error(readiness.message);
}

function adapterHasCredentials(
  adapter: ISpeechTranscriptionAdapter | ISpeechSynthesisAdapter,
): boolean {
  return adapter.hasCredentials?.() ?? true;
}

function configurationError(
  providerId: string,
  config: Readonly<Record<string, unknown>>,
  schema: typeof sttConfigSchema | typeof ttsConfigSchema,
  kind: 'STT' | 'TTS',
): string | undefined {
  const parsed = schema.safeParse(config);
  if (parsed.success) return undefined;
  const fields = [...new Set(parsed.error.issues.map((issue) => issue.path.join('.')).filter(Boolean))];
  return `The ${providerId} Meeting ${kind} configuration is invalid${fields.length ? `: ${fields.join(', ')}` : '.'}`;
}

function parseSttConfig(
  config: Readonly<Record<string, unknown>>,
  providerId: string,
): z.infer<typeof sttConfigSchema> {
  const parsed = sttConfigSchema.safeParse(config);
  if (!parsed.success) throw new Error(configurationError(providerId, config, sttConfigSchema, 'STT'));
  return parsed.data;
}

function parseTtsConfig(
  config: Readonly<Record<string, unknown>>,
  providerId: string,
): z.infer<typeof ttsConfigSchema> {
  const parsed = ttsConfigSchema.safeParse(config);
  if (!parsed.success) throw new Error(configurationError(providerId, config, ttsConfigSchema, 'TTS'));
  return parsed.data;
}

function isTranscriptionAdapter(value: unknown): value is ISpeechTranscriptionAdapter {
  return isRecord(value) && typeof value.providerId === 'string' && typeof value.transcribe === 'function' &&
    typeof value.isAvailable === 'function';
}

function isSynthesisAdapter(value: unknown): value is ISpeechSynthesisAdapter {
  return isRecord(value) && typeof value.providerId === 'string' && typeof value.synthesize === 'function' &&
    typeof value.isAvailable === 'function' && typeof value.listVoices === 'function';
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
