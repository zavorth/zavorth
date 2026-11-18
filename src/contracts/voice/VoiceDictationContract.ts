/**
 * Voice dictation contract — the ports and shapes of the "Flow" dictation.
 *
 * The core never knows a provider, an operating system or a storage. It only
 * knows ports: the host implements them, the core decides. Every decision the
 * core makes — which consent a step needs, when silence ends the dictation,
 * what vocabulary reaches the recognizer — is pure and lives beside this file.
 */

import { CONTRACTS } from '../registry.js';
export const VOICE_DICTATION_CONTRACT_VERSION = CONTRACTS.VOICE_DICTATION;

/** Consent scopes, each one authorizing a distinct capability. */
export const VOICE_DICTATION_CONSENT_SCOPES = [
  'voice-capture-local',
  'voice-paste-external',
  'voice-mute-other-apps',
] as const;

export type VoiceDictationConsentScope = (typeof VOICE_DICTATION_CONSENT_SCOPES)[number];

export type VoiceDictationConsentState = 'pending' | 'accepted' | 'revoked';

export type VoiceDictationConsentRecord = {
  scope: VoiceDictationConsentScope;
  state: VoiceDictationConsentState;
  version: string;
  updatedAt: string | null;
};

export type VoiceDictationConsentSnapshot = {
  records: readonly VoiceDictationConsentRecord[];
};

/** Why the capture ended. */
export type VoiceDictationStopReason =
  | 'silence'
  | 'initial-silence'
  | 'max-duration'
  | 'source-exhausted'
  | 'operator';

export type VoiceDictationAudioChunk = {
  /** Encoded audio bytes of this chunk. */
  bytes: Uint8Array;
  /** Whether the voice activity detector heard speech in this chunk. */
  speechLikely: boolean;
  /** Relative energy of the chunk, 0..1. */
  energy: number;
};

export type VoiceDictationAudioPort = {
  /** MIME type of the audio the source produces. */
  readonly contentType: string;
  start: () => Promise<void>;
  /** Next chunk, or null when the source is exhausted. */
  nextChunk: () => Promise<VoiceDictationAudioChunk | null>;
  stop: () => Promise<void>;
};

export type VoiceDictationTranscriptionRequest = {
  audio: Uint8Array;
  contentType: string;
  /** Language the operator asked for; null means "detect it". */
  languageHint: string | null;
  /** Project vocabulary that helps the recognizer with proper nouns. */
  prompt: string | null;
};

export type VoiceDictationTranscription = {
  text: string;
  /** Language the provider actually detected. */
  language: string | null;
  providerId: string | null;
  modelId: string | null;
};

export type VoiceDictationTranscriberPort = {
  transcribe: (
    request: VoiceDictationTranscriptionRequest,
  ) => Promise<VoiceDictationTranscription>;
};

/** The surface that shows the live waveform and transcript. */
export type VoiceDictationSurfacePort = {
  showListening: () => Promise<void>;
  showWaveform: (energy: number) => Promise<void>;
  showTranscript: (text: string) => Promise<void>;
  showResult: (summary: string) => Promise<void>;
};

/** Where the transcript lands when the operator speaks into another app. */
export type VoiceDictationTargetPort = {
  /** Write the text into the focused field of the foreground application. */
  write: (text: string) => Promise<void>;
  /** Keep the text reachable when the foreground application refuses it. */
  keep: (text: string) => Promise<void>;
};

export type VoiceDictationConsentPort = {
  load: () => Promise<VoiceDictationConsentSnapshot>;
};

export type VoiceDictationReceiptPort = {
  write: (receipt: VoiceDictationReceipt) => Promise<void>;
};

export type VoiceDictationVocabularyEntry = {
  term: string;
  kind: 'proper-noun' | 'technical' | 'identifier';
};

/**
 * The project the dictation belongs to, with the vocabulary of that project.
 * The scope id is what keeps a vocabulary from one project out of the
 * transcription of another.
 */
export type VoiceDictationProjectContext = {
  scopeId: string;
  vocabulary: readonly VoiceDictationVocabularyEntry[];
};

export type VoiceDictationContextPort = {
  load: () => Promise<VoiceDictationProjectContext | null>;
};

export type VoiceDictationWriteOutcome = 'written' | 'copied' | 'skipped';

export type VoiceDictationDestination = 'external-app' | 'clipboard' | null;

/**
 * The receipt is the only artifact that survives a dictation: it proves the
 * consent that was checked, the provider that listened, the project the
 * vocabulary came from and where the text landed. Raw audio never reaches it.
 */
export type VoiceDictationReceipt = {
  id: string;
  contractVersion: typeof VOICE_DICTATION_CONTRACT_VERSION;
  createdAt: string;
  consent: {
    required: readonly VoiceDictationConsentScope[];
    accepted: readonly VoiceDictationConsentScope[];
    revoked: readonly VoiceDictationConsentScope[];
    pending: readonly VoiceDictationConsentScope[];
  };
  provider: {
    providerId: string | null;
    modelId: string | null;
  };
  detectedLanguage: string | null;
  projectScopeId: string | null;
  stopReason: VoiceDictationStopReason | null;
  destination: VoiceDictationDestination;
  writeOutcome: VoiceDictationWriteOutcome;
  transcriptLength: number;
  rawAudioPersisted: false;
  error: string | null;
};
