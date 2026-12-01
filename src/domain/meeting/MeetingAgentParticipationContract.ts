import type { MeetingParticipationReadiness } from './MeetingParticipationContract.js';

export type MeetingAgentToolPolicy = 'safe-read-only' | 'owner' | 'none';

export interface MeetingAgentTranscriptEntry {
  readonly role: 'participant' | 'assistant';
  readonly text: string;
}

export interface MeetingAgentConsultRequest {
  readonly sessionId: string;
  readonly agentId: string;
  readonly meetingUrl: string;
  readonly question: string;
  readonly context?: string;
  readonly responseStyle: string;
  readonly transcript: readonly MeetingAgentTranscriptEntry[];
  readonly toolPolicy: MeetingAgentToolPolicy;
  readonly signal: AbortSignal;
}

export type MeetingAgentConsult = (
  request: MeetingAgentConsultRequest,
) => Promise<{ readonly text: string }>;

export type MeetingRealtimeAgentConsult = (
  request: {
    readonly question: string;
    readonly context?: string;
    readonly responseStyle: string;
    readonly signal: AbortSignal;
  },
) => Promise<{ readonly text: string }>;

export interface MeetingTranscriptionProviderEvents {
  onTranscript(text: string): void;
  onSpeechStart?(): void;
  onError(error: Error): void;
  onClose(reason: string): void;
}

export interface MeetingTranscriptionProviderSession {
  isConnected(): boolean;
  sendInput(audio: Buffer): void;
  close(): Promise<void>;
}

export interface MeetingTranscriptionProvider {
  readonly id: string;
  readonly aliases?: readonly string[];
  readiness?(config: Readonly<Record<string, unknown>>): MeetingParticipationReadiness;
  hasCredentials(config: Readonly<Record<string, unknown>>): boolean;
  validateConfig?(config: Readonly<Record<string, unknown>>): string | undefined;
  connect(request: {
    readonly config: Readonly<Record<string, unknown>>;
    readonly events: MeetingTranscriptionProviderEvents;
  }): Promise<MeetingTranscriptionProviderSession>;
}

export interface MeetingSpeechSynthesisRequest {
  readonly text: string;
  readonly config: Readonly<Record<string, unknown>>;
  readonly signal?: AbortSignal;
}

export interface MeetingSpeechAudio {
  readonly audio: Buffer;
  readonly sampleRate: number;
}

export interface MeetingSpeechProvider {
  readonly id: string;
  readonly aliases?: readonly string[];
  readiness(config: Readonly<Record<string, unknown>>): MeetingParticipationReadiness;
  synthesize(request: MeetingSpeechSynthesisRequest): Promise<MeetingSpeechAudio>;
}
