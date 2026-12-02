import {
  sttProviderConfigSchema,
  type SttProviderConfig,
} from '../../../src/domain/channels/infrastructure/adapters/speech/stt/SttProviderConfigSchema.js';
import {
  ttsProviderConfigSchema,
  type TtsProviderConfig,
} from '../../../src/domain/channels/infrastructure/adapters/speech/tts/TtsProviderConfigSchema.js';

type SttTransport = SttProviderConfig['transport'];
type TtsTransport = TtsProviderConfig['transport'];
type SttConfig<T extends SttTransport> = Extract<SttProviderConfig, { transport: T }>;
type TtsConfig<T extends TtsTransport> = Extract<TtsProviderConfig, { transport: T }>;

function hasSttTransport<T extends SttTransport>(
  config: SttProviderConfig,
  transport: T,
): config is SttConfig<T> {
  return config.transport === transport;
}

function hasTtsTransport<T extends TtsTransport>(
  config: TtsProviderConfig,
  transport: T,
): config is TtsConfig<T> {
  return config.transport === transport;
}

export function parseSttConfig<T extends SttTransport>(
  input: Record<string, unknown> & { transport: T },
): SttConfig<T> {
  const config = sttProviderConfigSchema.parse(input);
  if (!hasSttTransport(config, input.transport)) {
    throw new Error(`Expected STT transport ${input.transport}.`);
  }
  return config;
}

export function parseTtsConfig<T extends TtsTransport>(
  input: Record<string, unknown> & { transport: T },
): TtsConfig<T> {
  const config = ttsProviderConfigSchema.parse(input);
  if (!hasTtsTransport(config, input.transport)) {
    throw new Error(`Expected TTS transport ${input.transport}.`);
  }
  return config;
}
