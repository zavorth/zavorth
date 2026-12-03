import type { ZavorthPluginSpecializedBinding } from '../../contracts/core/PluginRuntimeContract.js';
import type { CanonicalMeetingSetupResult, MeetingSetupAction } from './MeetingSetupContract.js';

export type CanonicalMeetingMode = 'agent' | 'bidi' | 'transcribe';

export interface CanonicalMeetingTranscriptLine {
  readonly at?: string;
  readonly speaker?: string;
  readonly text: string;
}

export interface CanonicalMeetingTranscriptResult {
  readonly found?: boolean;
  readonly droppedLines?: number;
  readonly epoch?: string;
  readonly lines?: readonly CanonicalMeetingTranscriptLine[];
}

export interface CanonicalMeetingSession {
  readonly id: string;
  readonly state: 'active' | 'ended';
  readonly notes: readonly string[];
  readonly browserLeft?: boolean;
  readonly chrome?: {
    readonly nodeId?: string;
    readonly audioBackend?: string;
    readonly browserTab?: { readonly targetId: string };
    readonly health?: {
      readonly inCall?: boolean;
      readonly meetingEnded?: boolean;
      readonly captioning?: boolean;
      readonly loginRequired?: boolean;
      readonly microphonePermission?: 'granted' | 'denied' | 'prompt';
      readonly manualAction?: { readonly code: string; readonly message: string };
      readonly providerConnected?: boolean;
      readonly realtimeReady?: boolean;
      readonly audioInputActive?: boolean;
      readonly audioOutputActive?: boolean;
      readonly lastError?: string;
      readonly recentTranscript?: readonly CanonicalMeetingTranscriptLine[];
    };
  };
}

export interface CanonicalMeetingRuntime {
  join(request: {
    readonly url: string;
    readonly transport: 'chrome';
    readonly mode: CanonicalMeetingMode;
    readonly agentId: string;
  }): Promise<{ readonly session: CanonicalMeetingSession }>;
  leave(sessionId: string): Promise<{
    readonly found: boolean;
    readonly session?: CanonicalMeetingSession;
    readonly browserLeft?: boolean;
  }>;
  status(sessionId: string): Promise<{
    readonly found: boolean;
    readonly session?: CanonicalMeetingSession;
  }>;
  transcript(
    sessionId: string,
    options: { readonly sinceIndex?: number },
  ): Promise<CanonicalMeetingTranscriptResult>;
  setup?(
    action: MeetingSetupAction,
    mode?: CanonicalMeetingMode,
  ): Promise<CanonicalMeetingSetupResult>;
}

export interface CanonicalMeetingAdapter {
  readonly id: string;
  readonly hosts: readonly string[];
  readonly runtime: CanonicalMeetingRuntime;
}

export type MeetingAdapterBinding = ZavorthPluginSpecializedBinding & {
  readonly pluginId: string;
};

/** Structural view of the single Plugin OS instance composed during bootstrap. */
export interface MeetingPluginOsHost {
  readonly ready?: Promise<unknown>;
  readonly wireAdapters: {
    snapshot(): {
      readonly meetingAdapters: readonly MeetingAdapterBinding[];
    };
  };
}
