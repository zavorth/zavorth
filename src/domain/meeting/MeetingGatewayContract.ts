import type { CanonicalMeetingSetupResult, MeetingSetupAction } from './MeetingSetupContract.js';

export type MeetingBotMode = 'observe' | 'assist' | 'transcribe' | 'agent' | 'bidi';
export type MeetingBotTransportKind = 'chrome' | 'chrome-node';

export type MeetingTranscriptLine = {
  readonly at: string;
  readonly speaker?: string;
  readonly text: string;
};

export type MeetingTranscriptSnapshot = {
  readonly droppedLines: number;
  readonly epoch?: string;
  readonly lines: readonly MeetingTranscriptLine[];
};

export type MeetingAudioBridgeHandle = {
  readonly type: 'command-pair' | 'node-command-pair';
  readonly provider?: string;
  readonly stop?: () => Promise<void> | void;
};

export type MeetingTransport = {
  readonly kind: MeetingBotTransportKind;
  isReady(): boolean | Promise<boolean>;
  launchSession(params: {
    readonly sessionId: string;
    readonly meetingUrl: string;
    readonly mode: MeetingBotMode;
    readonly agentId: string;
  }): Promise<{
    readonly launched: boolean;
    readonly tabId?: string;
    readonly nodeId?: string;
    readonly audioBackend?: string;
    readonly audioBridge?: MeetingAudioBridgeHandle;
    readonly note?: string;
  }>;
  leaveSession(params: {
    readonly sessionId: string;
    readonly meetingUrl: string;
    readonly tabId?: string;
    readonly nodeId?: string;
  }): Promise<{
    readonly left: boolean;
    readonly note?: string;
    readonly transcript?: MeetingTranscriptSnapshot;
  }>;
  readTranscript?(params: {
    readonly sessionId: string;
    readonly meetingUrl: string;
    readonly tabId?: string;
    readonly nodeId?: string;
    readonly finalize?: boolean;
  }): Promise<MeetingTranscriptSnapshot>;
  refreshHealth?(params: {
    readonly sessionId: string;
    readonly meetingUrl: string;
    readonly tabId?: string;
    readonly nodeId?: string;
  }): Promise<{ readonly inCall: boolean; readonly note?: string }>;
  setupProvider?(params: {
    readonly providerId: string;
    readonly action: MeetingSetupAction;
    /** Omitted mode resolves to the governed Meeting configuration, then agent. */
    readonly mode?: MeetingBotMode;
  }): Promise<CanonicalMeetingSetupResult>;
};

export type MeetingBotSession = {
  readonly sessionId: string;
  readonly meetingUrl: string;
  readonly host: string;
  readonly title: string;
  readonly mode: MeetingBotMode;
  readonly transport: MeetingBotTransportKind;
  readonly status: 'active' | 'ended';
  readonly browserTabId?: string;
  readonly nodeId?: string;
  readonly audioBackend?: string;
  readonly browserLeft?: boolean;
  readonly notes: readonly string[];
  readonly joinedAt: number;
  readonly endedAt: number | null;
  readonly transcriptCount: number;
};
