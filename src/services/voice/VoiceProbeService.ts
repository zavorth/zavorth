/**
 * Dry-run probes for STT/TTS configuration (Desktop Settings → Test).
 * Does not invent providers — only validates preference + policy.
 */

import {
  getVoicePreferenceService,
  type VoicePreferenceService,
} from './VoicePreferenceService.js';
import { resolveVoiceTts } from './VoiceTtsPolicy.js';
import { recordVoiceMetric } from './VoiceMetricsService.js';
import { VoiceVadDecisionService } from './VoiceVadDecisionService.js';
import { getLocalSpeechToSpeechAdapter } from './LocalSpeechToSpeechAdapter.js';

export const VOICE_PROBE_VERSION = 'voice-probe/v1' as const;

export type VoiceProbeS2sResult = {
  version: typeof VOICE_PROBE_VERSION;
  kind: 's2s';
  ok: boolean;
  code: string;
  message: string;
  engine: 's2s' | 'classic';
  provider: string | null;
  endpoint: string | null;
};

export type VoiceProbeVadResult = {
  version: typeof VOICE_PROBE_VERSION;
  kind: 'vad';
  ok: boolean;
  code: string;
  message: string;
  engine: 'silero' | 'energy-proxy' | 'silero-unavailable-fallback';
  modelPath: string | null;
};

export type VoiceProbeSttResult = {
  version: typeof VOICE_PROBE_VERSION;
  kind: 'stt';
  ok: boolean;
  code: string;
  message: string;
  providers: string[];
  model: string | null;
  language: string;
  source: string | null;
  configureHint?: string;
};

export type VoiceProbeTtsResult = {
  version: typeof VOICE_PROBE_VERSION;
  kind: 'tts';
  ok: boolean;
  code: string;
  message: string;
  provider: string | null;
  voiceId: string | null;
  /** Short phrase the client may speak via browser speechSynthesis */
  sampleText: string;
  clientSpeakRecommended: boolean;
};

export type VoiceProbeAllResult = {
  version: typeof VOICE_PROBE_VERSION;
  kind: 'all';
  stt: VoiceProbeSttResult;
  tts: VoiceProbeTtsResult;
  vad: VoiceProbeVadResult;
  s2s: VoiceProbeS2sResult;
  mode: string;
  describe: string;
};

export class VoiceProbeService {
  private readonly preferences: VoicePreferenceService;
  private readonly vadDecision: VoiceVadDecisionService;

  constructor(options: { voicePreferences?: VoicePreferenceService; vadDecision?: VoiceVadDecisionService } = {}) {
    this.preferences = options.voicePreferences || getVoicePreferenceService();
    this.vadDecision = options.vadDecision || new VoiceVadDecisionService();
  }

  /** Dry-run VAD probe: neural Silero when provisioned, energy proxy otherwise. */
  public probeVad(): VoiceProbeVadResult {
    const probe = this.vadDecision.probe();
    const result: VoiceProbeVadResult = {
      version: VOICE_PROBE_VERSION,
      kind: 'vad',
      ok: probe.engine === 'silero',
      code: probe.engine === 'silero' ? 'vad_neural_ready' : 'vad_energy_proxy',
      message: probe.reason,
      engine: probe.engine,
      modelPath: probe.modelPath,
    };
    recordVoiceMetric({
      kind: 'duplex',
      ok: result.ok,
      code: result.code,
      message: result.message,
      source: 'probe',
      surface: 'desktop',
    });
    return result;
  }

  public probeStt(): VoiceProbeSttResult {
    const pref = this.preferences.get();
    const resolved = this.preferences.resolveStt();
    const result: VoiceProbeSttResult = resolved.ok === true
      ? {
          version: VOICE_PROBE_VERSION,
          kind: 'stt',
          ok: true,
          code: 'stt_ready',
          message: `STT ready via ${resolved.source}: ${resolved.providers.join(', ')}`,
          providers: resolved.providers,
          model: resolved.model,
          language: resolved.language || pref.stt.language || 'auto',
          source: resolved.source,
        }
      : {
          version: VOICE_PROBE_VERSION,
          kind: 'stt',
          ok: false,
          code: resolved.code || 'stt_not_configured',
          message: `${resolved.message} Type your message instead.`,
          providers: [],
          model: null,
          language: pref.stt.language || 'auto',
          source: null,
          configureHint: resolved.configureHint,
        };

    recordVoiceMetric({
      kind: 'stt',
      ok: result.ok,
      code: result.code,
      message: result.message,
      provider: result.providers[0] || null,
      model: result.model,
      language: result.language,
      source: 'probe',
      surface: 'desktop',
    });
    return result;
  }

  public probeTts(sampleText?: string): VoiceProbeTtsResult {
    const pref = this.preferences.get();
    const sample =
      String(sampleText || '').trim() ||
      'Voice test. Zavorth will only speak when you enable TTS.';
    const resolved = resolveVoiceTts(
      {
        preference: pref,
        // Probe treats enabled TTS as sufficient even if mode is dictation/off
        explicitVoiceRequest: true,
        ttsReplyDesired: true,
      },
      this.preferences,
    );

    const result: VoiceProbeTtsResult = resolved.ok === true
      ? {
          version: VOICE_PROBE_VERSION,
          kind: 'tts',
          ok: true,
          code: 'tts_ready',
          message: `TTS ready (${resolved.provider}${resolved.voiceId ? ` / ${resolved.voiceId}` : ''}). Speak sample in client.`,
          provider: resolved.provider,
          voiceId: resolved.voiceId,
          sampleText: sample,
          clientSpeakRecommended: true,
        }
      : {
          version: VOICE_PROBE_VERSION,
          kind: 'tts',
          ok: false,
          code: resolved.code,
          message: resolved.reason,
          provider: null,
          voiceId: null,
          sampleText: sample,
          clientSpeakRecommended: false,
        };

    recordVoiceMetric({
      kind: 'tts',
      ok: result.ok,
      code: result.code,
      message: result.message,
      provider: result.provider,
      source: 'probe',
      surface: 'desktop',
      chars: sample.length,
    });
    return result;
  }

  /** Dry-run S2S probe: attached only when the operator enabled and configured it. */
  public probeS2s(): VoiceProbeS2sResult {
    const resolved = this.preferences.resolveS2s();
    const result: VoiceProbeS2sResult = resolved.ok === true
      ? (() => {
          const adapter = getLocalSpeechToSpeechAdapter({
            config: {
              endpoint: resolved.endpoint || undefined,
              model: resolved.model,
            },
          });
          const configured = adapter.isConfigured();
          return {
            version: VOICE_PROBE_VERSION,
            kind: 's2s',
            ok: configured,
            code: configured ? 's2s_ready' : 's2s_endpoint_missing',
            message: configured
              ? `Speech-to-speech ready via ${resolved.provider}${resolved.endpoint ? ` at ${resolved.endpoint}` : ' (env endpoint)'}.`
              : 'Speech-to-speech is enabled but the endpoint is not set. Provide --s2s-endpoint or ZAVORTH_S2S_ENDPOINT.',
            engine: 's2s',
            provider: resolved.provider,
            endpoint: resolved.endpoint,
          };
        })()
      : {
          version: VOICE_PROBE_VERSION,
          kind: 's2s',
          ok: false,
          code: resolved.code === 's2s_disabled' ? 's2s_off' : 's2s_not_configured',
          message: resolved.message,
          engine: 'classic',
          provider: null,
          endpoint: null,
        };

    recordVoiceMetric({
      kind: 'duplex',
      ok: result.ok,
      code: result.code,
      message: result.message,
      source: 'probe',
      surface: 'desktop',
    });
    return result;
  }

  public probeAll(): VoiceProbeAllResult {
    const pref = this.preferences.get();
    return {
      version: VOICE_PROBE_VERSION,
      kind: 'all',
      stt: this.probeStt(),
      tts: this.probeTts(),
      vad: this.probeVad(),
      s2s: this.probeS2s(),
      mode: pref.mode,
      describe: this.preferences.describe(),
    };
  }
}

let defaultProbe: VoiceProbeService | null = null;

export function getVoiceProbeService(): VoiceProbeService {
  if (!defaultProbe) defaultProbe = new VoiceProbeService();
  return defaultProbe;
}

export function resetVoiceProbeForTests(): void {
  defaultProbe = null;
}
