import type { CanonicalMeetingMode } from './MeetingRuntimeContract.js';

export type MeetingSetupAction = 'status' | 'open-login' | 'test';
export type MeetingSetupCheckState = 'ready' | 'configuration_required' | 'unavailable' | 'unknown';

export interface MeetingSetupCheck {
  readonly id: 'runtime' | 'browser' | 'login' | 'microphone' | 'transcription' | 'realtime' | 'audio_bridge';
  readonly state: MeetingSetupCheckState;
  readonly message: string;
}

export interface MeetingModeReadiness {
  readonly mode: CanonicalMeetingMode;
  readonly installationReady: boolean;
  readonly userReady: boolean;
  readonly checks: readonly MeetingSetupCheck[];
}

export interface CanonicalMeetingSetupResult {
  readonly providerId: string;
  readonly providerLabel: string;
  readonly installed: true;
  readonly installationReady: boolean;
  readonly userReady: boolean;
  readonly checks: readonly MeetingSetupCheck[];
  readonly modes: readonly MeetingModeReadiness[];
  readonly openedLogin?: boolean;
  readonly tested?: boolean;
  readonly retainedPage?: boolean;
}
