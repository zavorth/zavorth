import type {
  CockpitMeetingTransport,
  MeetingBotMode,
  MeetingTranscriptLine,
  MeetingTranscriptSnapshot,
} from './CockpitMeetingAdapter.js';
import { MEETING_PROVIDER_PROFILES } from '../../../meeting/MeetingProviderCatalog.js';
import { getSharedMeetingRuntime } from '../../../meeting/PluginMeetingAdapterHost.js';
import { PlaywrightMeetingBrowserDriver } from '../../../meeting/MeetingBrowserDriver.js';
import type {
  CanonicalMeetingMode,
  CanonicalMeetingRuntime,
  CanonicalMeetingSession,
  CanonicalMeetingTranscriptLine,
  CanonicalMeetingTranscriptResult,
} from '../../../meeting/MeetingRuntimeContract.js';

export type {
  CanonicalMeetingMode,
  CanonicalMeetingRuntime,
  CanonicalMeetingSession,
  CanonicalMeetingTranscriptLine,
  CanonicalMeetingTranscriptResult,
} from '../../../meeting/MeetingRuntimeContract.js';

export interface CockpitMeetingAdapterDescriptor {
  readonly id: string;
  readonly hosts: readonly string[];
}

export interface CockpitMeetingBrowserTransportOptions {
  readonly loadAdapter?: (
    descriptor: CockpitMeetingAdapterDescriptor,
  ) => Promise<CanonicalMeetingAdapter>;
  /** Workspace that owns the canonical Meeting runtime for this transport. */
  readonly workspacePath?: string;
  /** Explicit canonical runtime injection (composition/test seam). */
  readonly meetingRuntime?: CanonicalMeetingRuntime;
}

export interface CanonicalMeetingAdapter {
  readonly id: string;
  readonly runtime: CanonicalMeetingRuntime;
}

interface ActiveCanonicalSession {
  readonly adapter: CanonicalMeetingAdapter;
  readonly canonicalSessionId: string;
  readonly canonicalMode: CanonicalMeetingMode;
  session: CanonicalMeetingSession;
}

/** Canonical provider descriptors owned by the Meeting provider catalog. */
const ADAPTERS: readonly CockpitMeetingAdapterDescriptor[] = MEETING_PROVIDER_PROFILES.map((profile) => ({
  id: profile.id,
  hosts: [...profile.hosts],
}));

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function canonicalMode(mode: MeetingBotMode): CanonicalMeetingMode {
  switch (mode) {
    case 'observe':
    case 'transcribe':
      return 'transcribe';
    case 'assist':
    case 'agent':
      return 'agent';
    case 'bidi':
      return 'bidi';
  }
}

function adapterForUrl(meetingUrl: string): CockpitMeetingAdapterDescriptor | null {
  const host = new URL(meetingUrl).hostname.toLowerCase();
  return ADAPTERS.find((descriptor) =>
    descriptor.hosts.some((candidate) => host === candidate || host.endsWith(`.${candidate}`)),
  ) ?? null;
}

/**
 * Loads the canonical Meeting runtime that owns the provider sessions.
 * The runtime is the workspace-owned canonical runtime composed by the Plugin
 * OS bootstrap; no provider package is resolved from the npm registry.
 */
async function createCanonicalMeetingRuntime(
  options: CockpitMeetingBrowserTransportOptions,
): Promise<CanonicalMeetingRuntime> {
  if (options.meetingRuntime) return options.meetingRuntime;
  const workspacePath = options.workspacePath?.trim();
  if (!workspacePath) {
    throw new Error(
      'A workspace path is required to load the canonical Meeting runtime for this transport.',
    );
  }
  const browserDriver = new PlaywrightMeetingBrowserDriver();
  const probe = await browserDriver.probe();
  if (!probe.available) {
    throw new Error(probe.message);
  }
  return getSharedMeetingRuntime(workspacePath, { browserDriver });
}

/**
 * Builds the adapter loader. The canonical runtime is resolved once and shared
 * by every provider descriptor, exactly like the Plugin OS composition.
 */
function createCanonicalAdapterLoader(
  options: CockpitMeetingBrowserTransportOptions,
): (descriptor: CockpitMeetingAdapterDescriptor) => Promise<CanonicalMeetingAdapter> {
  let runtimePromise: Promise<CanonicalMeetingRuntime> | null = null;
  return async (descriptor: CockpitMeetingAdapterDescriptor): Promise<CanonicalMeetingAdapter> => {
    try {
      runtimePromise ??= createCanonicalMeetingRuntime(options);
      const runtime = await runtimePromise;
      return { id: descriptor.id, runtime };
    } catch (error) {
      throw new Error(
        `Canonical meeting adapter "${descriptor.id}" is unavailable: ${errorMessage(error)}`,
        { cause: error },
      );
    }
  };
}

function transcriptSnapshot(
  result: CanonicalMeetingTranscriptResult,
): MeetingTranscriptSnapshot {
  const lines: MeetingTranscriptLine[] = (result.lines ?? [])
    .filter((line) => typeof line.text === 'string' && line.text.trim().length > 0)
    .map((line) => ({
      at: typeof line.at === 'string' && line.at ? line.at : new Date().toISOString(),
      ...(typeof line.speaker === 'string' && line.speaker ? { speaker: line.speaker } : {}),
      text: line.text,
    }));
  return {
    droppedLines:
      typeof result.droppedLines === 'number' && Number.isSafeInteger(result.droppedLines)
        ? Math.max(0, result.droppedLines)
        : 0,
    ...(typeof result.epoch === 'string' ? { epoch: result.epoch } : {}),
    lines,
  };
}

/**
 * Desktop meeting transport composed exclusively from the canonical Meeting
 * runtime owned by the Plugin OS. Provider descriptors come from the canonical
 * provider catalog; no provider package is resolved from the npm registry and
 * no artifact path depends on the process working directory.
 */
export function createCockpitMeetingBrowserTransport(
  options: CockpitMeetingBrowserTransportOptions = {},
): CockpitMeetingTransport &
  Required<Pick<CockpitMeetingTransport, 'readTranscript' | 'refreshHealth'>> & {
    close(): Promise<void>;
  } {
  const loadAdapter = options.loadAdapter ?? createCanonicalAdapterLoader(options);
  const adapterPromises = new Map<string, Promise<CanonicalMeetingAdapter>>();
  const activeSessions = new Map<string, ActiveCanonicalSession>();
  let closed = false;

  const getAdapter = (descriptor: CockpitMeetingAdapterDescriptor): Promise<CanonicalMeetingAdapter> => {
    let pending = adapterPromises.get(descriptor.id);
    if (!pending) {
      pending = loadAdapter(descriptor);
      adapterPromises.set(descriptor.id, pending);
    }
    return pending;
  };

  const requireSession = (sessionId: string): ActiveCanonicalSession => {
    const active = activeSessions.get(sessionId);
    if (!active) throw new Error(`No canonical meeting runtime session is correlated with "${sessionId}".`);
    return active;
  };

  const readCanonicalTranscript = async (
    active: ActiveCanonicalSession,
  ): Promise<MeetingTranscriptSnapshot> => {
    if (active.canonicalMode === 'transcribe') {
      const result = await active.adapter.runtime.transcript(active.canonicalSessionId, {
        sinceIndex: 0,
      });
      return result.found === false
        ? { droppedLines: 0, lines: [] }
        : transcriptSnapshot(result);
    }
    const status = await active.adapter.runtime.status(active.canonicalSessionId);
    if (status.session) active.session = status.session;
    return transcriptSnapshot({
      droppedLines: 0,
      lines: status.session?.chrome?.health?.recentTranscript ?? [],
    });
  };

  const leaveCorrelatedSession = async (sessionId: string): Promise<{
    readonly left: boolean;
    readonly note?: string;
    readonly transcript?: MeetingTranscriptSnapshot;
  }> => {
    const active = activeSessions.get(sessionId);
    if (!active) return { left: true, note: 'Canonical meeting session already closed.' };

    const retainedByAnotherDesktopSession = [...activeSessions.entries()].some(
      ([otherId, other]) =>
        otherId !== sessionId &&
        other.adapter.id === active.adapter.id &&
        other.canonicalSessionId === active.canonicalSessionId,
    );
    if (retainedByAnotherDesktopSession) {
      activeSessions.delete(sessionId);
      return {
        left: true,
        note: `Released Desktop correlation ${sessionId}; canonical session ${active.canonicalSessionId} remains active for another Desktop mode alias.`,
      };
    }

    const result = await active.adapter.runtime.leave(active.canonicalSessionId);
    activeSessions.delete(sessionId);
    if (result.session) active.session = result.session;
    let transcript: MeetingTranscriptSnapshot | undefined;
    let transcriptError: string | undefined;
    try {
      transcript = await readCanonicalTranscript(active);
    } catch (error) {
      transcriptError = errorMessage(error);
    }
    const canonicalNote = active.session.notes.at(-1);
    const notes = [
      `Canonical ${active.adapter.id} session ${active.canonicalSessionId} left through the Cockpit runtime.`,
      canonicalNote,
      transcriptError ? `Final canonical transcript capture failed: ${transcriptError}` : undefined,
    ].filter((note): note is string => Boolean(note));
    return {
      left: result.found ? (result.browserLeft ?? result.session?.browserLeft ?? true) : true,
      note: notes.join(' '),
      ...(transcript ? { transcript } : {}),
    };
  };

  return {
    kind: 'chrome',
    async isReady(): Promise<boolean> {
      if (closed) return false;
      const readiness = await Promise.all(
        ADAPTERS.map(async (descriptor) => {
          try {
            await getAdapter(descriptor);
            return true;
          } catch {
            return false;
          }
        }),
      );
      return readiness.some(Boolean);
    },
    async launchSession(params) {
      if (closed) throw new Error('Canonical meeting transport is closed.');
      const descriptor = adapterForUrl(params.meetingUrl);
      if (!descriptor) {
        throw new Error(
          `No canonical Cockpit meeting adapter supports "${new URL(params.meetingUrl).hostname}".`,
        );
      }
      const adapter = await getAdapter(descriptor);
      const mode = canonicalMode(params.mode);
      const joined = await adapter.runtime.join({
        url: params.meetingUrl,
        transport: 'chrome',
        mode,
        agentId: params.agentId,
      });
      if (joined.session.state !== 'active') {
        throw new Error(`Canonical meeting runtime did not activate session "${joined.session.id}".`);
      }
      activeSessions.set(params.sessionId, {
        adapter,
        canonicalSessionId: joined.session.id,
        canonicalMode: mode,
        session: joined.session,
      });
      return {
        launched: true,
        ...(joined.session.chrome?.browserTab?.targetId
          ? { tabId: joined.session.chrome.browserTab.targetId }
          : {}),
        ...(joined.session.chrome?.nodeId ? { nodeId: joined.session.chrome.nodeId } : {}),
        ...(joined.session.chrome?.audioBackend
          ? { audioBackend: joined.session.chrome.audioBackend }
          : {}),
        note: `Canonical ${adapter.id} ${mode} session ${joined.session.id} joined through the Cockpit runtime.`,
      };
    },
    async readTranscript(params): Promise<MeetingTranscriptSnapshot> {
      return await readCanonicalTranscript(requireSession(params.sessionId));
    },
    async refreshHealth(params): Promise<{ readonly inCall: boolean; readonly note?: string }> {
      const active = requireSession(params.sessionId);
      const status = await active.adapter.runtime.status(active.canonicalSessionId);
      if (!status.found || !status.session) {
        return { inCall: false, note: 'Canonical meeting session is no longer available.' };
      }
      active.session = status.session;
      const ended = status.session.state === 'ended' || status.session.chrome?.health?.meetingEnded === true;
      return {
        inCall: !ended,
        note: ended
          ? `Canonical meeting session ${active.canonicalSessionId} ended.`
          : status.session.chrome?.health?.inCall === false
            ? `Canonical meeting session ${active.canonicalSessionId} is active but awaiting in-call readiness.`
            : `Canonical meeting session ${active.canonicalSessionId} is active.`,
      };
    },
    async leaveSession(params) {
      return await leaveCorrelatedSession(params.sessionId);
    },
    async close(): Promise<void> {
      if (closed && activeSessions.size === 0) return;
      closed = true;
      const failures: unknown[] = [];
      for (const sessionId of [...activeSessions.keys()]) {
        try {
          await leaveCorrelatedSession(sessionId);
        } catch (error) {
          failures.push(error);
        }
      }
      if (failures.length > 0) {
        throw new AggregateError(failures, 'One or more canonical meeting sessions failed to close.');
      }
    },
  };
}
