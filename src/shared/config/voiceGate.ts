import { loadZavorthYaml } from './zavorthYaml.js';

/**
 * The kinds of term a project may declare for the speech recognizer.
 * A proper noun is a name, a technical term is a concept of the domain and
 * an identifier is something the operator spells out in code.
 */
export const VOICE_VOCABULARY_KINDS = ['proper-noun', 'technical', 'identifier'] as const;

export type VoiceVocabularyKind = (typeof VOICE_VOCABULARY_KINDS)[number];

export type VoiceVocabularyTerm = {
  term: string;
  kind: VoiceVocabularyKind;
};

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
  /** Per-language Edge voice overrides, keyed by language subtag (`pt`, `ja`, ...). */
  readonly ttsVoicesByLanguage?: Record<string, string>;
  readonly sttProvidersDir?: string;
  readonly ttsProvidersDir?: string;
  readonly audioDeliveryUrl?: string;
  /** The terms of this project that the speech recognizer should know. */
  readonly vocabulary: VoiceVocabularyTerm[];
}

function pickString(value: unknown): string | undefined {
  return typeof value === 'string' ? value : undefined;
}

function pickStringRecord(value: unknown): Record<string, string> | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return undefined;
  }
  const record: Record<string, string> = {};
  for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
    const normalizedKey = key.trim().toLowerCase();
    if (normalizedKey && typeof entry === 'string' && entry.trim()) {
      record[normalizedKey] = entry.trim();
    }
  }
  return Object.keys(record).length > 0 ? record : undefined;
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
    return { vocabulary: [] };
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
    ttsVoicesByLanguage: pickStringRecord(section.ttsVoicesByLanguage),
    sttProvidersDir: pickString(section.sttProvidersDir),
    ttsProvidersDir: pickString(section.ttsProvidersDir),
    audioDeliveryUrl: pickString(section.audioDeliveryUrl),
    vocabulary: pickVocabulary(section.vocabulary),
  };
}

const isVocabularyKind = (value: string): value is VoiceVocabularyKind =>
  (VOICE_VOCABULARY_KINDS as readonly string[]).includes(value);

/**
 * The vocabulary of the project, read from the configuration that already
 * belongs to it. A term without a name is not a term; a term with an unknown
 * kind is a proper noun, because a name is the safe assumption.
 */
function pickVocabulary(value: unknown): VoiceVocabularyTerm[] {
  if (!Array.isArray(value)) {
    return [];
  }
  const terms: VoiceVocabularyTerm[] = [];
  for (const entry of value) {
    const candidate = entry as { term?: unknown; kind?: unknown } | null;
    const term = String(candidate?.term ?? '').trim();
    if (!term) {
      continue;
    }
    const kind = String(candidate?.kind ?? 'proper-noun');
    terms.push({ term, kind: isVocabularyKind(kind) ? kind : 'proper-noun' });
  }
  return terms;
}
