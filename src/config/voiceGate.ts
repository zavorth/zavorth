import { loadZavorthYaml } from './zavorthYaml.js';

export interface VoiceYamlSection {
  readonly whisperModelPath?: string;
  readonly whisperLanguage?: string;
  readonly whisperBinary?: string;
  readonly whisperTempDir?: string;
  readonly whisperArgs?: string;
  readonly micCommand?: string;
  readonly micArgs?: string;
  readonly duplexDurable?: boolean;
  readonly duplexStorePath?: string;
  readonly metricsPath?: string;
  readonly metricsPersist?: boolean;
  readonly sttGlobalTimeoutMs?: number;
  readonly allowLegacyEchoTts?: boolean;
  readonly ttsVoice?: string;
  readonly ttsVoiceEn?: string;
  readonly ttsVoiceEs?: string;
  readonly sttProvidersDir?: string;
  readonly ttsProvidersDir?: string;
  readonly audioDeliveryUrl?: string;
}

function pickString(value: unknown): string | undefined {
  return typeof value === 'string' ? value : undefined;
}

function pickNumber(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
}

function pickBoolean(value: unknown): boolean | undefined {
  return typeof value === 'boolean' ? value : undefined;
}

export function loadVoiceYaml(projectRoot?: string): VoiceYamlSection {
  const section = loadZavorthYaml(projectRoot).voice;
  if (!section || typeof section !== 'object') {
    return {};
  }
  return {
    whisperModelPath: pickString(section.whisperModelPath),
    whisperLanguage: pickString(section.whisperLanguage),
    whisperBinary: pickString(section.whisperBinary),
    whisperTempDir: pickString(section.whisperTempDir),
    whisperArgs: pickString(section.whisperArgs),
    micCommand: pickString(section.micCommand),
    micArgs: pickString(section.micArgs),
    duplexDurable: pickBoolean(section.duplexDurable),
    duplexStorePath: pickString(section.duplexStorePath),
    metricsPath: pickString(section.metricsPath),
    metricsPersist: pickBoolean(section.metricsPersist),
    sttGlobalTimeoutMs: pickNumber(section.sttGlobalTimeoutMs),
    allowLegacyEchoTts: pickBoolean(section.allowLegacyEchoTts),
    ttsVoice: pickString(section.ttsVoice),
    ttsVoiceEn: pickString(section.ttsVoiceEn),
    ttsVoiceEs: pickString(section.ttsVoiceEs),
    sttProvidersDir: pickString(section.sttProvidersDir),
    ttsProvidersDir: pickString(section.ttsProvidersDir),
    audioDeliveryUrl: pickString(section.audioDeliveryUrl),
  };
}
