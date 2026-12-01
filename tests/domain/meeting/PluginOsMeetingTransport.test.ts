import { describe, expect, it } from '@jest/globals';
import type {
  CanonicalMeetingRuntime,
  CanonicalMeetingSession,
  MeetingAdapterBinding,
  MeetingPluginOsHost,
} from '../../../src/domain/meeting/MeetingRuntimeContract.js';
import {
  createPluginOsMeetingTransport,
  type PluginOsMeetingAdapterDescriptor,
} from '../../../src/domain/meeting/PluginOsMeetingTransport.js';

interface FakeSessionRecord {
  session: CanonicalMeetingSession;
  readonly url: string;
  readonly mode: 'agent' | 'bidi' | 'transcribe';
}

class FakeCanonicalMeetingRuntime implements CanonicalMeetingRuntime {
  readonly joinRequests: Array<{
    readonly url: string;
    readonly transport: 'chrome';
    readonly mode: 'agent' | 'bidi' | 'transcribe';
    readonly agentId: string;
  }> = [];
  readonly leaveCalls: string[] = [];
  readonly transcriptCalls: string[] = [];
  readonly setupCalls: Array<{ action: 'status' | 'open-login' | 'test'; mode: 'agent' | 'bidi' | 'transcribe' }> = [];
  readonly sessions = new Map<string, FakeSessionRecord>();
  private sequence = 0;

  async join(request: {
    readonly url: string;
    readonly transport: 'chrome';
    readonly mode: 'agent' | 'bidi' | 'transcribe';
    readonly agentId: string;
  }): Promise<{ readonly session: CanonicalMeetingSession }> {
    this.joinRequests.push(request);
    const existing = [...this.sessions.values()].find(
      (record) => record.session.state === 'active' && record.url === request.url && record.mode === request.mode,
    );
    if (existing) return { session: existing.session };
    const id = `canonical-${++this.sequence}`;
    const session: CanonicalMeetingSession = {
      id,
      state: 'active',
      notes: [`Joined ${request.url} through fake canonical runtime.`],
      chrome: {
        nodeId: `node-${id}`,
        audioBackend: 'canonical-audio',
        browserTab: { targetId: `target-${id}` },
        health: {
          inCall: true,
          recentTranscript: [
            { at: '2026-11-27T12:00:00.000Z', speaker: 'Host', text: `Caption for ${id}` },
          ],
        },
      },
    };
    this.sessions.set(id, { session, url: request.url, mode: request.mode });
    return { session };
  }

  async leave(sessionId: string) {
    this.leaveCalls.push(sessionId);
    const record = this.sessions.get(sessionId);
    if (!record) return { found: false };
    const session: CanonicalMeetingSession = {
      ...record.session,
      state: 'ended',
      browserLeft: true,
      notes: [...record.session.notes, 'Canonical leave completed.'],
    };
    this.sessions.set(sessionId, { ...record, session });
    return { found: true, session, browserLeft: true };
  }

  async status(sessionId: string) {
    const record = this.sessions.get(sessionId);
    return record ? { found: true, session: record.session } : { found: false };
  }

  async setup(action: 'status' | 'open-login' | 'test', mode: 'agent' | 'bidi' | 'transcribe' = 'agent') {
    this.setupCalls.push({ action, mode });
    return {
      providerId: 'google-meet',
      providerLabel: 'Google Meet',
      installed: true as const,
      installationReady: true,
      userReady: false,
      checks: [{ id: 'login' as const, state: 'unknown' as const, message: 'Login is unverified.' }],
      modes: [],
      ...(action === 'test' ? { tested: true } : {}),
    };
  }

  async transcript(sessionId: string) {
    this.transcriptCalls.push(sessionId);
    const record = this.sessions.get(sessionId);
    if (!record) return { found: false, droppedLines: 0, lines: [] };
    return {
      found: true,
      droppedLines: 0,
      lines: [
        { at: '2026-11-27T12:00:00.000Z', speaker: 'Host', text: `Caption for ${sessionId}` },
        ...(record.session.state === 'ended'
          ? [{ at: '2026-11-27T12:00:01.000Z', speaker: 'Host', text: `Final caption for ${sessionId}` }]
          : []),
      ],
    };
  }
}

const DESCRIPTORS: readonly PluginOsMeetingAdapterDescriptor[] = [
  { id: 'google-meet', hosts: ['meet.google.com'] },
  { id: 'zoom-meetings', hosts: ['zoom.us', 'zoom.com'] },
  { id: 'teams-meetings', hosts: ['teams.microsoft.com', 'teams.live.com'] },
  { id: 'slack-huddles', hosts: ['slack.com'] },
];

function transportFor(runtime: CanonicalMeetingRuntime) {
  return createPluginOsMeetingTransport({
    listAdapters: async () => DESCRIPTORS,
    loadAdapter: async (descriptor) => ({ ...descriptor, runtime }),
  });
}

describe('PluginOsMeetingTransport', () => {
  it('maps modes, correlates sessions, and preserves health and final transcript behavior', async () => {
    const runtime = new FakeCanonicalMeetingRuntime();
    const transport = transportFor(runtime);
    await expect(transport.isReady()).resolves.toBe(true);

    await transport.launchSession({
      sessionId: 'desktop-observe',
      meetingUrl: 'https://meet.google.com/abc-defg-hij',
      mode: 'observe',
      agentId: 'main',
    });
    await transport.launchSession({
      sessionId: 'desktop-assist',
      meetingUrl: 'https://meet.google.com/assist-room',
      mode: 'assist',
      agentId: 'main',
    });
    await transport.launchSession({
      sessionId: 'desktop-bidi',
      meetingUrl: 'https://meet.google.com/bidi-room',
      mode: 'bidi',
      agentId: 'main',
    });
    expect(runtime.joinRequests.map((request) => request.mode)).toEqual(['transcribe', 'agent', 'bidi']);

    const transcript = await transport.readTranscript({
      sessionId: 'desktop-observe',
      meetingUrl: 'https://meet.google.com/abc-defg-hij',
    });
    expect(transcript.lines.map((line) => line.text)).toEqual(['Caption for canonical-1']);
    const assistTranscript = await transport.readTranscript({
      sessionId: 'desktop-assist',
      meetingUrl: 'https://meet.google.com/assist-room',
    });
    expect(assistTranscript.lines.map((line) => line.text)).toEqual(['Caption for canonical-2']);
    await expect(transport.refreshHealth({
      sessionId: 'desktop-bidi',
      meetingUrl: 'https://meet.google.com/bidi-room',
    })).resolves.toMatchObject({ inCall: true });

    const left = await transport.leaveSession({
      sessionId: 'desktop-observe',
      meetingUrl: 'https://meet.google.com/abc-defg-hij',
    });
    expect(left.transcript?.lines.map((line) => line.text)).toEqual([
      'Caption for canonical-1',
      'Final caption for canonical-1',
    ]);
    await transport.close();
    expect(runtime.leaveCalls).toEqual(['canonical-1', 'canonical-2', 'canonical-3']);
    await expect(transport.isReady()).resolves.toBe(false);
  });

  it('reference-counts Desktop aliases that reuse one canonical participant', async () => {
    const runtime = new FakeCanonicalMeetingRuntime();
    const transport = transportFor(runtime);
    const meetingUrl = 'https://meet.google.com/shared-room';
    await transport.launchSession({ sessionId: 'desktop-assist', meetingUrl, mode: 'assist', agentId: 'main' });
    await transport.launchSession({ sessionId: 'desktop-agent', meetingUrl, mode: 'agent', agentId: 'main' });
    expect(runtime.sessions.size).toBe(1);
    await transport.leaveSession({ sessionId: 'desktop-assist', meetingUrl });
    expect(runtime.leaveCalls).toEqual([]);
    await transport.leaveSession({ sessionId: 'desktop-agent', meetingUrl });
    expect(runtime.leaveCalls).toEqual(['canonical-1']);
    await transport.close();
  });

  it('routes guided setup through the selected adapter and canonical mode aliases', async () => {
    const runtime = new FakeCanonicalMeetingRuntime();
    const transport = transportFor(runtime);
    const result = await transport.setupProvider({
      providerId: 'google-meet',
      action: 'test',
      mode: 'assist',
    });
    expect(result).toMatchObject({ providerId: 'google-meet', tested: true, userReady: false });
    expect(runtime.setupCalls).toEqual([{ action: 'test', mode: 'agent' }]);
    await expect(transport.setupProvider({
      providerId: 'unknown-provider',
      action: 'status',
      mode: 'transcribe',
    })).rejects.toThrow('No Plugin OS meeting adapter is installed');
    await transport.close();
  });

  it('fails closed for unsupported hosts without loading an adapter', async () => {
    let adapterLoads = 0;
    const transport = createPluginOsMeetingTransport({
      listAdapters: async () => DESCRIPTORS,
      loadAdapter: async (descriptor) => {
        adapterLoads += 1;
        return { ...descriptor, runtime: new FakeCanonicalMeetingRuntime() };
      },
    });
    await expect(transport.launchSession({
      sessionId: 'desktop-controlled',
      meetingUrl: 'https://meeting-controlled.zavorth.invalid/room/alpha-1',
      mode: 'assist',
      agentId: 'main',
    })).rejects.toThrow('No Plugin OS meeting adapter supports');
    expect(adapterLoads).toBe(0);
    await transport.close();
  });

  it('caches adapter failures and reports the runtime unavailable', async () => {
    let adapterLoads = 0;
    const transport = createPluginOsMeetingTransport({
      listAdapters: async () => DESCRIPTORS,
      loadAdapter: async () => {
        adapterLoads += 1;
        throw new Error('Plugin OS adapter unavailable');
      },
    });
    await expect(transport.isReady()).resolves.toBe(false);
    await expect(transport.launchSession({
      sessionId: 'desktop-unavailable',
      meetingUrl: 'https://meet.google.com/unavailable-room',
      mode: 'agent',
      agentId: 'main',
    })).rejects.toThrow('Plugin OS adapter unavailable');
    expect(adapterLoads).toBe(4);
    await transport.close();
  });

  it('resolves executable specialized bindings from the existing Plugin OS snapshot', async () => {
    const runtime = new FakeCanonicalMeetingRuntime();
    const binding: MeetingAdapterBinding = {
      kind: 'meeting',
      id: 'google-meet',
      pluginId: 'google-meet',
      capabilityId: 'meeting.google.join',
      metadata: { hosts: ['meet.google.com'] },
      handler: async (input) => {
        switch (input.action) {
          case 'join':
            return runtime.join({
              url: String(input.url),
              transport: 'chrome',
              mode: input.mode as 'agent' | 'bidi' | 'transcribe',
              agentId: String(input.agentId),
            });
          case 'leave':
            return runtime.leave(String(input.sessionId));
          case 'status':
            return runtime.status(String(input.sessionId));
          case 'transcript':
            return runtime.transcript(String(input.sessionId));
          case 'setup':
            return runtime.setup(
              input.setupAction as 'status' | 'open-login' | 'test',
              input.mode as 'agent' | 'bidi' | 'transcribe',
            );
          default:
            throw new Error('Unsupported test action');
        }
      },
    };
    const pluginOs: MeetingPluginOsHost = {
      ready: Promise.resolve(null),
      wireAdapters: { snapshot: () => ({ meetingAdapters: [binding] }) },
    };
    const transport = createPluginOsMeetingTransport({ pluginOs });
    await expect(transport.isReady()).resolves.toBe(true);
    await transport.setupProvider({ providerId: 'google-meet', action: 'open-login', mode: 'bidi' });
    expect(runtime.setupCalls).toEqual([{ action: 'open-login', mode: 'bidi' }]);
    const joined = await transport.launchSession({
      sessionId: 'desktop-plugin-os',
      meetingUrl: 'https://meet.google.com/plugin-os-room',
      mode: 'agent',
      agentId: 'main',
    });
    expect(joined.tabId).toBe('target-canonical-1');
    await transport.close();
    expect(runtime.leaveCalls).toEqual(['canonical-1']);
  });
});
