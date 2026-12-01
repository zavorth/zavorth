import type { MeetingRealtimeAgentConsult } from './MeetingAgentParticipationContract.js';
import type { MeetingParticipationReadiness } from './MeetingParticipationContract.js';
import type { CanonicalMeetingMode } from './MeetingRuntimeContract.js';

export interface MeetingRealtimeTranscript {
  readonly role: 'participant' | 'assistant';
  readonly text: string;
}

export interface MeetingRealtimeProviderEvents {
  onOutputAudio(audio: Buffer): void;
  onTranscript(transcript: MeetingRealtimeTranscript): void;
  onClearOutput(): void;
  onError(error: Error): void;
  onClose(reason: string): void;
}

export interface MeetingRealtimeProviderSession {
  isConnected(): boolean;
  sendInput(audio: Buffer): void;
  close(): Promise<void>;
}

export interface MeetingRealtimeProvider {
  readonly id: string;
  readonly aliases?: readonly string[];
  readiness?(config: Readonly<Record<string, unknown>>): MeetingParticipationReadiness;
  hasCredentials(config: Readonly<Record<string, unknown>>): boolean;
  validateConfig?(config: Readonly<Record<string, unknown>>): string | undefined;
  connect(request: {
    readonly mode: Extract<CanonicalMeetingMode, 'agent' | 'bidi'>;
    readonly agentId: string;
    readonly config: Readonly<Record<string, unknown>>;
    readonly events: MeetingRealtimeProviderEvents;
    readonly consultAgent?: MeetingRealtimeAgentConsult;
  }): Promise<MeetingRealtimeProviderSession>;
}
