import type { MeetingBrowserPage } from './MeetingBrowserDriver.js';
import type { MeetingProviderProfile } from './MeetingProviderCatalog.js';
import type { CanonicalMeetingMode, CanonicalMeetingTranscriptLine } from './MeetingRuntimeContract.js';

export interface MeetingParticipationReadiness {
  readonly ready: boolean;
  readonly code?: 'realtime_credentials_required' | 'audio_bridge_required' | 'realtime_unavailable';
  readonly message: string;
}

export interface MeetingParticipationHealth {
  readonly providerConnected?: boolean;
  readonly realtimeReady?: boolean;
  readonly audioInputActive?: boolean;
  readonly audioOutputActive?: boolean;
  readonly lastError?: string;
}

export interface MeetingParticipation {
  health(): MeetingParticipationHealth;
  refreshHealth?(): Promise<MeetingParticipationHealth>;
  stop(): Promise<void>;
}

export interface MeetingParticipationFactory {
  readiness(
    config: Readonly<Record<string, unknown>>,
    mode?: Extract<CanonicalMeetingMode, 'agent' | 'bidi'>,
  ): MeetingParticipationReadiness;
  prepare?(request: {
    readonly sessionId: string;
    readonly mode: Extract<CanonicalMeetingMode, 'agent' | 'bidi'>;
    readonly page: MeetingBrowserPage;
    readonly profile: MeetingProviderProfile;
    readonly meetingUrl: string;
    readonly config: Readonly<Record<string, unknown>>;
  }): Promise<void>;
  start(request: {
    readonly sessionId: string;
    readonly mode: Extract<CanonicalMeetingMode, 'agent' | 'bidi'>;
    readonly agentId: string;
    readonly page: MeetingBrowserPage;
    readonly meetingUrl: string;
    readonly config: Readonly<Record<string, unknown>>;
    appendTranscript(line: CanonicalMeetingTranscriptLine): void;
  }): Promise<MeetingParticipation>;
}

export class UnconfiguredMeetingParticipationFactory implements MeetingParticipationFactory {
  readiness(): MeetingParticipationReadiness {
    return {
      ready: false,
      code: 'realtime_unavailable',
      message: 'No realtime Meeting participation engine is configured. Transcribe mode remains available; configure a realtime provider and isolated audio bridge for agent or bidi mode.',
    };
  }

  async start(): Promise<MeetingParticipation> {
    throw new Error(this.readiness().message);
  }
}
