import type {
  MeetingBotMode,
  MeetingTranscriptLine,
  MeetingTranscriptSnapshot,
  MeetingTransport,
} from './MeetingGatewayContract.js';
import type {
  CanonicalMeetingAdapter,
  CanonicalMeetingMode,
  CanonicalMeetingRuntime,
  CanonicalMeetingSession,
  CanonicalMeetingTranscriptResult,
  MeetingAdapterBinding,
  MeetingPluginOsHost,
} from './MeetingRuntimeContract.js';
import { createPluginOsMeetingAdapter, meetingAdapterHosts } from './PluginOsMeetingAdapter.js';

export interface PluginOsMeetingAdapterDescriptor {
  readonly id: string;
  readonly hosts: readonly string[];
  readonly binding?: MeetingAdapterBinding;
}

export interface PluginOsMeetingTransportOptions {
  readonly pluginOs?: MeetingPluginOsHost | null;
  readonly listAdapters?: () => Promise<readonly PluginOsMeetingAdapterDescriptor[]>;
  readonly loadAdapter?: (
    descriptor: PluginOsMeetingAdapterDescriptor,
  ) => Promise<CanonicalMeetingAdapter>;
}

interface ActiveCanonicalSession {
  readonly adapter: CanonicalMeetingAdapter;
  readonly canonicalSessionId: string;
  readonly canonicalMode: CanonicalMeetingMode;
  session: CanonicalMeetingSession;
}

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

function adapterForUrl(
  adapters: readonly PluginOsMeetingAdapterDescriptor[],
  meetingUrl: string,
): PluginOsMeetingAdapterDescriptor | null {
  const host = new URL(meetingUrl).hostname.toLowerCase();
  return adapters.find((descriptor) =>
    descriptor.hosts.some((candidate) => host === candidate || host.endsWith(`.${candidate}`)),
  ) ?? null;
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

async function listPluginOsAdapters(
  pluginOs: MeetingPluginOsHost | null | undefined,
): Promise<readonly PluginOsMeetingAdapterDescriptor[]> {
  if (!pluginOs) return [];
  await pluginOs.ready;
  return pluginOs.wireAdapters.snapshot().meetingAdapters.map((binding) => ({
    id: binding.id,
    hosts: meetingAdapterHosts(binding),
    binding,
  }));
}

async function loadPluginOsAdapter(
  descriptor: PluginOsMeetingAdapterDescriptor,
): Promise<CanonicalMeetingAdapter> {
  if (!descriptor.binding) {
    throw new Error(`Plugin OS meeting adapter "${descriptor.id}" is not attached to a plugin binding.`);
  }
  return createPluginOsMeetingAdapter(descriptor.binding);
}

/**
 * Correlates Desktop sessions with canonical adapter-owned participants.
 * Plugin OS owns adapter discovery and construction; this transport owns only
 * mode mapping, alias references, health/transcript mapping, and cleanup.
 */
export function createPluginOsMeetingTransport(
  options: PluginOsMeetingTransportOptions = {},
): MeetingTransport & Required<Pick<MeetingTransport, 'readTranscript' | 'refreshHealth' | 'setupProvider'>> & {
  close(): Promise<void>;
} {
  const listAdapters = options.listAdapters ?? (() => listPluginOsAdapters(options.pluginOs));
  const loadAdapter = options.loadAdapter ?? loadPluginOsAdapter;
  const adapterPromises = new Map<string, Promise<CanonicalMeetingAdapter>>();
  const activeSessions = new Map<string, ActiveCanonicalSession>();
  let descriptorsPromise: Promise<readonly PluginOsMeetingAdapterDescriptor[]> | null = null;
  let closed = false;

  const listAdaptersOnce = (): Promise<readonly PluginOsMeetingAdapterDescriptor[]> => {
    descriptorsPromise ??= listAdapters();
    return descriptorsPromise;
  };

  const getAdapter = (
    descriptor: PluginOsMeetingAdapterDescriptor,
  ): Promise<CanonicalMeetingAdapter> => {
    let pending = adapterPromises.get(descriptor.id);
    if (!pending) {
      pending = loadAdapter(descriptor);
      adapterPromises.set(descriptor.id, pending);
    }
    return pending;
  };

  const requireSession = (sessionId: string): ActiveCanonicalSession => {
    const active = activeSessions.get(sessionId);
    if (!active) throw new Error(`No Plugin OS meeting runtime session is correlated with "${sessionId}".`);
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
    if (!active) return { left: true, note: 'Plugin OS meeting session already closed.' };

    const retainedByAnotherDesktopSession = [...activeSessions.entries()].some(
      ([otherId, other]) =>
        otherId !== sessionId
        && other.adapter.id === active.adapter.id
        && other.canonicalSessionId === active.canonicalSessionId,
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
      `Canonical ${active.adapter.id} session ${active.canonicalSessionId} left through Plugin OS.`,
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
      try {
        const descriptors = await listAdaptersOnce();
        const readiness = await Promise.all(
          descriptors.map(async (descriptor) => {
            if (descriptor.hosts.length === 0) return false;
            try {
              await getAdapter(descriptor);
              return true;
            } catch {
              return false;
            }
          }),
        );
        return readiness.some(Boolean);
      } catch {
        return false;
      }
    },
    async launchSession(params) {
      if (closed) throw new Error('Plugin OS meeting transport is closed.');
      const descriptor = adapterForUrl(await listAdaptersOnce(), params.meetingUrl);
      if (!descriptor) {
        throw new Error(
          `No Plugin OS meeting adapter supports "${new URL(params.meetingUrl).hostname}".`,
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
        throw new Error(`Plugin OS meeting runtime did not activate session "${joined.session.id}".`);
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
        note: `Canonical ${adapter.id} ${mode} session ${joined.session.id} joined through Plugin OS.`,
      };
    },
    async setupProvider(params) {
      if (closed) throw new Error('Plugin OS meeting transport is closed.');
      const descriptors = await listAdaptersOnce();
      const descriptor = descriptors.find((candidate) => candidate.id === params.providerId);
      if (!descriptor) {
        throw new Error(`No Plugin OS meeting adapter is installed for "${params.providerId}".`);
      }
      const adapter = await getAdapter(descriptor);
      if (!adapter.runtime.setup) {
        throw new Error(`Plugin OS meeting adapter "${adapter.id}" does not support guided setup.`);
      }
      const mode = params.mode === undefined ? undefined : canonicalMode(params.mode);
      return await adapter.runtime.setup(params.action, mode);
    },
    async readTranscript(params): Promise<MeetingTranscriptSnapshot> {
      return await readCanonicalTranscript(requireSession(params.sessionId));
    },
    async refreshHealth(params): Promise<{ readonly inCall: boolean; readonly note?: string }> {
      const active = requireSession(params.sessionId);
      const status = await active.adapter.runtime.status(active.canonicalSessionId);
      if (!status.found || !status.session) {
        return { inCall: false, note: 'Plugin OS meeting session is no longer available.' };
      }
      active.session = status.session;
      const ended = status.session.state === 'ended' || status.session.chrome?.health?.meetingEnded === true;
      return {
        inCall: !ended,
        note: ended
          ? `Plugin OS meeting session ${active.canonicalSessionId} ended.`
          : status.session.chrome?.health?.inCall === false
            ? `Plugin OS meeting session ${active.canonicalSessionId} is active but awaiting in-call readiness.`
            : `Plugin OS meeting session ${active.canonicalSessionId} is active.`,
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
        throw new AggregateError(failures, 'One or more Plugin OS meeting sessions failed to close.');
      }
    },
  };
}

export type { CanonicalMeetingRuntime };
