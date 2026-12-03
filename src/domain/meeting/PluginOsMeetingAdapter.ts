import type {
  CanonicalMeetingAdapter,
  CanonicalMeetingRuntime,
  CanonicalMeetingSession,
  CanonicalMeetingTranscriptLine,
  CanonicalMeetingTranscriptResult,
  MeetingAdapterBinding,
} from './MeetingRuntimeContract.js';
import type {
  CanonicalMeetingSetupResult,
  MeetingModeReadiness,
  MeetingSetupCheck,
  MeetingSetupCheckState,
} from './MeetingSetupContract.js';

type JsonRecord = Record<string, unknown>;

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function requiredRecord(value: unknown, operation: string): JsonRecord {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error(`Meeting adapter ${operation} returned an invalid result.`);
  }
  return value as JsonRecord;
}

function optionalString(value: unknown): string | undefined {
  return typeof value === 'string' && value ? value : undefined;
}

function manualAction(value: unknown): { readonly code: string; readonly message: string } {
  const record = requiredRecord(value, 'manual action');
  if (typeof record.code !== 'string' || !record.code || typeof record.message !== 'string' || !record.message) {
    throw new Error('Meeting adapter returned an invalid manual action.');
  }
  return { code: record.code, message: record.message };
}

function setupCheck(value: unknown): MeetingSetupCheck {
  const record = requiredRecord(value, 'setup check');
  const ids = ['runtime', 'browser', 'login', 'microphone', 'transcription', 'realtime', 'audio_bridge'];
  const states = ['ready', 'configuration_required', 'unavailable', 'unknown'];
  if (!ids.includes(String(record.id)) || !states.includes(String(record.state)) || typeof record.message !== 'string') {
    throw new Error('Meeting adapter returned an invalid setup check.');
  }
  return {
    id: record.id as MeetingSetupCheck['id'],
    state: record.state as MeetingSetupCheckState,
    message: record.message,
  };
}

function setupChecks(value: unknown): MeetingSetupCheck[] {
  if (!Array.isArray(value)) throw new Error('Meeting adapter returned invalid setup checks.');
  return value.map(setupCheck);
}

function setupMode(value: unknown): MeetingModeReadiness {
  const record = requiredRecord(value, 'setup mode');
  if (
    !['agent', 'bidi', 'transcribe'].includes(String(record.mode))
    || typeof record.installationReady !== 'boolean'
    || typeof record.userReady !== 'boolean'
  ) {
    throw new Error('Meeting adapter returned an invalid setup mode.');
  }
  return {
    mode: record.mode as MeetingModeReadiness['mode'],
    installationReady: record.installationReady,
    userReady: record.userReady,
    checks: setupChecks(record.checks),
  };
}

function setupResult(value: unknown): CanonicalMeetingSetupResult {
  const record = requiredRecord(value, 'setup');
  if (
    typeof record.providerId !== 'string'
    || typeof record.providerLabel !== 'string'
    || record.installed !== true
    || typeof record.installationReady !== 'boolean'
    || typeof record.userReady !== 'boolean'
    || !Array.isArray(record.modes)
  ) {
    throw new Error('Meeting adapter returned an invalid setup result.');
  }
  return {
    providerId: record.providerId,
    providerLabel: record.providerLabel,
    installed: true,
    installationReady: record.installationReady,
    userReady: record.userReady,
    checks: setupChecks(record.checks),
    modes: record.modes.map(setupMode),
    ...(typeof record.openedLogin === 'boolean' ? { openedLogin: record.openedLogin } : {}),
    ...(typeof record.tested === 'boolean' ? { tested: record.tested } : {}),
    ...(typeof record.retainedPage === 'boolean' ? { retainedPage: record.retainedPage } : {}),
  };
}

function transcriptLine(value: unknown): CanonicalMeetingTranscriptLine {
  const record = requiredRecord(value, 'transcript line');
  if (typeof record.text !== 'string') {
    throw new Error('Meeting adapter returned a transcript line without text.');
  }
  return {
    ...(optionalString(record.at) ? { at: record.at as string } : {}),
    ...(optionalString(record.speaker) ? { speaker: record.speaker as string } : {}),
    text: record.text,
  };
}

function session(value: unknown): CanonicalMeetingSession {
  const record = requiredRecord(value, 'session');
  if (
    typeof record.id !== 'string'
    || !record.id
    || (record.state !== 'active' && record.state !== 'ended')
    || !Array.isArray(record.notes)
    || !record.notes.every((note) => typeof note === 'string')
  ) {
    throw new Error('Meeting adapter returned an invalid session.');
  }
  const chromeRecord = record.chrome === undefined
    ? undefined
    : requiredRecord(record.chrome, 'session chrome');
  const tabRecord = chromeRecord?.browserTab === undefined
    ? undefined
    : requiredRecord(chromeRecord.browserTab, 'session browser tab');
  const healthRecord = chromeRecord?.health === undefined
    ? undefined
    : requiredRecord(chromeRecord.health, 'session health');
  if (tabRecord && typeof tabRecord.targetId !== 'string') {
    throw new Error('Meeting adapter returned a browser tab without a targetId.');
  }
  return {
    id: record.id,
    state: record.state,
    notes: [...record.notes] as string[],
    ...(typeof record.browserLeft === 'boolean' ? { browserLeft: record.browserLeft } : {}),
    ...(chromeRecord
      ? {
          chrome: {
            ...(optionalString(chromeRecord.nodeId) ? { nodeId: chromeRecord.nodeId as string } : {}),
            ...(optionalString(chromeRecord.audioBackend)
              ? { audioBackend: chromeRecord.audioBackend as string }
              : {}),
            ...(tabRecord ? { browserTab: { targetId: tabRecord.targetId as string } } : {}),
            ...(healthRecord
              ? {
                  health: {
                    ...(typeof healthRecord.inCall === 'boolean' ? { inCall: healthRecord.inCall } : {}),
                    ...(typeof healthRecord.meetingEnded === 'boolean'
                      ? { meetingEnded: healthRecord.meetingEnded }
                      : {}),
                    ...(typeof healthRecord.captioning === 'boolean'
                      ? { captioning: healthRecord.captioning }
                      : {}),
                    ...(typeof healthRecord.loginRequired === 'boolean'
                      ? { loginRequired: healthRecord.loginRequired }
                      : {}),
                    ...(['granted', 'denied', 'prompt'].includes(String(healthRecord.microphonePermission))
                      ? { microphonePermission: healthRecord.microphonePermission as 'granted' | 'denied' | 'prompt' }
                      : {}),
                    ...(healthRecord.manualAction !== undefined
                      ? { manualAction: manualAction(healthRecord.manualAction) }
                      : {}),
                    ...(typeof healthRecord.providerConnected === 'boolean'
                      ? { providerConnected: healthRecord.providerConnected }
                      : {}),
                    ...(typeof healthRecord.realtimeReady === 'boolean'
                      ? { realtimeReady: healthRecord.realtimeReady }
                      : {}),
                    ...(typeof healthRecord.audioInputActive === 'boolean'
                      ? { audioInputActive: healthRecord.audioInputActive }
                      : {}),
                    ...(typeof healthRecord.audioOutputActive === 'boolean'
                      ? { audioOutputActive: healthRecord.audioOutputActive }
                      : {}),
                    ...(optionalString(healthRecord.lastError)
                      ? { lastError: healthRecord.lastError as string }
                      : {}),
                    ...(Array.isArray(healthRecord.recentTranscript)
                      ? { recentTranscript: healthRecord.recentTranscript.map(transcriptLine) }
                      : {}),
                  },
                }
              : {}),
          },
        }
      : {}),
  };
}

export function meetingAdapterHosts(binding: MeetingAdapterBinding): readonly string[] {
  const hosts = binding.metadata?.hosts;
  if (!Array.isArray(hosts)) return [];
  return hosts
    .filter((host): host is string => typeof host === 'string')
    .map((host) => host.trim().toLowerCase())
    .filter((host) => host.length > 0 && !host.includes('/') && !host.includes(':'));
}

export function createPluginOsMeetingAdapter(
  binding: MeetingAdapterBinding,
): CanonicalMeetingAdapter {
  const handler = binding.handler;
  if (binding.kind !== 'meeting' || typeof handler !== 'function') {
    throw new Error(`Plugin OS meeting adapter "${binding.id}" has no executable handler.`);
  }
  const hosts = meetingAdapterHosts(binding);
  if (hosts.length === 0) {
    throw new Error(`Plugin OS meeting adapter "${binding.id}" declares no supported hosts.`);
  }

  const invoke = async (action: string, input: JsonRecord): Promise<JsonRecord> => {
    try {
      return requiredRecord(await handler({ action, ...input }), action);
    } catch (error) {
      throw new Error(`Meeting adapter "${binding.id}" ${action} failed: ${errorMessage(error)}`, {
        cause: error,
      });
    }
  };

  const runtime: CanonicalMeetingRuntime = {
    async join(request) {
      const result = await invoke('join', { ...request });
      return { session: session(result.session) };
    },
    async leave(sessionId) {
      const result = await invoke('leave', { sessionId });
      if (typeof result.found !== 'boolean') {
        throw new Error(`Meeting adapter "${binding.id}" leave returned no found state.`);
      }
      return {
        found: result.found,
        ...(result.session !== undefined ? { session: session(result.session) } : {}),
        ...(typeof result.browserLeft === 'boolean' ? { browserLeft: result.browserLeft } : {}),
      };
    },
    async status(sessionId) {
      const result = await invoke('status', { sessionId });
      if (typeof result.found !== 'boolean') {
        throw new Error(`Meeting adapter "${binding.id}" status returned no found state.`);
      }
      return {
        found: result.found,
        ...(result.session !== undefined ? { session: session(result.session) } : {}),
      };
    },
    async setup(action, mode): Promise<CanonicalMeetingSetupResult> {
      const result = await invoke('setup', {
        setupAction: action,
        ...(mode === undefined ? {} : { mode }),
      });
      return setupResult(result);
    },
    async transcript(sessionId, options): Promise<CanonicalMeetingTranscriptResult> {
      const result = await invoke('transcript', { sessionId, ...options });
      if (result.found !== undefined && typeof result.found !== 'boolean') {
        throw new Error(`Meeting adapter "${binding.id}" transcript returned an invalid found state.`);
      }
      if (result.lines !== undefined && !Array.isArray(result.lines)) {
        throw new Error(`Meeting adapter "${binding.id}" transcript returned invalid lines.`);
      }
      return {
        ...(typeof result.found === 'boolean' ? { found: result.found } : {}),
        ...(typeof result.droppedLines === 'number' && Number.isSafeInteger(result.droppedLines)
          ? { droppedLines: result.droppedLines }
          : {}),
        ...(optionalString(result.epoch) ? { epoch: result.epoch as string } : {}),
        ...(Array.isArray(result.lines) ? { lines: result.lines.map(transcriptLine) } : {}),
      };
    },
  };

  return { id: binding.id, hosts, runtime };
}
