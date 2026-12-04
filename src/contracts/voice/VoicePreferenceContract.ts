/**
 * Voice preference contract — user sovereignty over STT/TTS.
 * No product-level "good enough" model defaults: unconfigured means refuse, not cascade.
 */

import { CONTRACTS } from '../registry.js';
import { PROVIDER_IDS } from '../../domain/providers/catalog/ProviderIdentifiers.js';



export const ZAVORTH_VOICE_PREFERENCE_CONTRACT_VERSION = CONTRACTS.ZAVORTH_VOICE_PREFERENCE;

export type VoiceSttProviderId =
  | 'none'
  | typeof PROVIDER_IDS.gemini
  | typeof PROVIDER_IDS.openai
  | 'groq'
  | 'deepgram'
  | 'azure'
  | 'whisper.cpp'
  | 'local'
  | (string & Record<never, never>);

export type VoiceTtsProviderId =
  | 'none'
  | 'edge-tts'
  | typeof PROVIDER_IDS.gemini
  | 'local'
  | 'azure'
  | 'elevenlabs'
  | 'deepgram'
  | 'mlx'
  | (string & Record<never, never>);

/**
 * Speech-to-speech: one audio turn in, one audio reply out, skipping the
 * STT → LLM → TTS assembly line. Optional and off by default — the operator
 * opts in and points it at any endpoint they choose.
 */
export type VoiceS2sPreference = {
  /** Default false — the classic STT→LLM→TTS path runs unless the user opts in. */
  enabled: boolean;
  /** 'none' = no engine chosen; refuse rather than guess. */
  provider: VoiceS2sProviderId;
  /** Endpoint/model the chosen adapter should use; null = adapter defaults (env). */
  endpoint: string | null;
  model: string | null;
};

export type VoiceS2sProviderId = 'none' | 'local-s2s';

export type VoiceInteractionMode = 'off' | 'dictation' | 'conversation';

export type VoiceSttPreference = {
  /** 'none' = STT not chosen (refuse until user configures). */
  provider: VoiceSttProviderId;
  /**
   * Model id for the chosen provider.
   * null = use that provider's own default ONLY after the user selected the provider.
   * Never invent a Zavorth-wide default model when provider is none.
   */
  model: string | null;
  /** ISO-ish language or 'auto'. */
  language: string;
};

export type VoiceTtsPreference = {
  /** Default false — agent does not speak unless user enables. */
  enabled: boolean;
  provider: VoiceTtsProviderId;
  /** Edge/Gemini voice id chosen by user; null until set. */
  voiceId: string | null;
};

export type VoicePreference = {
  version: typeof ZAVORTH_VOICE_PREFERENCE_CONTRACT_VERSION;
  updatedAt: string;
  /** Optional operator / user scope. */
  userId: string | null;
  workspaceId: string | null;
  stt: VoiceSttPreference;
  tts: VoiceTtsPreference;
  s2s: VoiceS2sPreference;
  /**
   * off — voice features disabled
   * dictation — STT fills agent input (same tools path)
   * conversation — dictation + optional TTS replies when tts.enabled
   */
  mode: VoiceInteractionMode;
};

export type VoiceTtsResolveResult =
  | {
      ok: true;
      enabled: true;
      /** The provider that will actually be used. */
      provider: Exclude<VoiceTtsProviderId, 'none'>;
      voiceId: string | null;
      message: string;
    }
  | {
      ok: false;
      enabled: false;
      code: 'tts_disabled' | 'tts_not_configured';
      message: string;
      configureHint: string;
    };

export type VoiceSttResolveResult =
  | {
      ok: true;
      /** Single provider or explicit multi-provider list from env/user. */
      providers: Exclude<VoiceSttProviderId, 'none'>[];
      model: string | null;
      language: string;
      source: 'preference' | 'env_explicit' | 'legacy_cascade';
    }
  | {
      ok: false;
      code: 'stt_not_configured' | 'stt_disabled' | 'invalid_provider';
      message: string;
      configureHint: string;
    };

export const VOICE_STT_PROVIDER_IDS: readonly VoiceSttProviderId[] = [
  'none',
  PROVIDER_IDS.gemini,
  PROVIDER_IDS.openai,
  'groq',
  'deepgram',
  'azure',
  'whisper.cpp',
  'local',
] as const;

export const VOICE_TTS_PROVIDER_IDS: readonly VoiceTtsProviderId[] = [
  'none',
  'edge-tts',
  PROVIDER_IDS.gemini,
  'local',
  'azure',
  'elevenlabs',
  'deepgram',
  'mlx',
] as const;

export function createUnconfiguredVoicePreference(
  now: () => Date = () => new Date(),
): VoicePreference {
  return {
    version: ZAVORTH_VOICE_PREFERENCE_CONTRACT_VERSION,
    updatedAt: now().toISOString(),
    userId: null,
    workspaceId: null,
    stt: {
      provider: 'none',
      model: null,
      language: 'auto',
    },
    tts: {
      enabled: false,
      provider: 'none',
      voiceId: null,
    },
    s2s: {
      enabled: false,
      provider: 'none',
      endpoint: null,
      model: null,
    },
    mode: 'off',
  };
}

export function isVoiceSttConfigured(preference: VoicePreference | null | undefined): boolean {
  if (!preference) return false;
  const provider = String(preference.stt?.provider || 'none').toLowerCase();
  return provider !== 'none' && provider !== '';
}

export function isVoiceTtsEnabled(preference: VoicePreference | null | undefined): boolean {
  if (!preference) return false;
  return Boolean(preference.tts?.enabled) && preference.tts.provider !== 'none';
}

export function isVoiceS2sEnabled(preference: VoicePreference | null | undefined): boolean {
  if (!preference) return false;
  return Boolean(preference.s2s?.enabled) && preference.s2s?.provider !== 'none';
}

export type VoiceS2sResolveResult =
  | {
      ok: true;
      provider: Exclude<VoiceS2sProviderId, 'none'>;
      endpoint: string | null;
      model: string | null;
      message: string;
    }
  | {
      ok: false;
      code: 's2s_disabled' | 's2s_not_configured';
      message: string;
      configureHint: string;
    };

export function normalizeVoiceS2sProvider(value: unknown): VoiceS2sProviderId | null {
  const raw = String(value || '')
    .trim()
    .toLowerCase();
  if (!raw) return null;
  if (raw === 'local' || raw === 'custom' || raw === 'local-s2s') return 'local-s2s';
  if (raw === 'none') return 'none';
  return null;
}

export const VOICE_S2S_CONFIGURE_HINT =
  'Enable speech-to-speech explicitly, e.g. `npx tsx scripts/zavorth-voice-pref.ts set --s2s-enabled true --s2s-provider local-s2s --s2s-endpoint http://127.0.0.1:8080/v1/audio/speech` or set env ZAVORTH_S2S_ENDPOINT. The classic STT→LLM→TTS path keeps working when S2S is off.';

export function normalizeVoiceSttProvider(value: unknown): VoiceSttProviderId | null {
  const raw = String(value || '')
    .trim()
    .toLowerCase();
  if (!raw) return null;
  if (raw === 'whisper') return PROVIDER_IDS.openai;
  if (raw === 'local') return 'local';
  if ((VOICE_STT_PROVIDER_IDS as readonly string[]).includes(raw)) {
    return raw as VoiceSttProviderId;
  }
  if (/^[a-z0-9_.-]+$/.test(raw)) {
    return raw as VoiceSttProviderId;
  }
  return null;
}

export function normalizeVoiceTtsProvider(value: unknown): VoiceTtsProviderId | null {
  const raw = String(value || '')
    .trim()
    .toLowerCase();
  if (!raw) return null;
  if (raw === 'edge') return 'edge-tts';
  if ((VOICE_TTS_PROVIDER_IDS as readonly string[]).includes(raw)) {
    return raw as VoiceTtsProviderId;
  }
  if (/^[a-z0-9_.-]+$/.test(raw)) {
    return raw as VoiceTtsProviderId;
  }
  return null;
}

export const VOICE_STT_CONFIGURE_HINT =
  'Configure STT explicitly, e.g. `npx tsx scripts/zavorth-voice-pref.ts set --stt-provider openai --stt-model whisper-1` or set env ZAVORTH_AUDIO_STT_PROVIDERS (comma list). No automatic cascade of product defaults.';

export const VOICE_TTS_CONFIGURE_HINT =
  'Enable TTS explicitly, e.g. `npx tsx scripts/zavorth-voice-pref.ts set --tts-enabled true --tts-provider edge-tts --tts-voice en-US-JennyNeural`. No automatic voice selection of product defaults.';
