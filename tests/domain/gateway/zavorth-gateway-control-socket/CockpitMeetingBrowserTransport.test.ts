import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from '@jest/globals';
import {
  createCockpitMeetingBrowserTransport,
  type CanonicalMeetingRuntime,
  type CanonicalMeetingSession,
} from '../../../../src/domain/gateway/zavorth-gateway-control-socket/cockpit/CockpitMeetingBrowserTransport.js';
import { MEETING_PROVIDER_PROFILES } from '../../../../src/domain/meeting/MeetingProviderCatalog.js';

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
      (record) =>
        record.session.state === 'active' && record.url === request.url && record.mode === request.mode,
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

  async leave(sessionId: string): Promise<{
    readonly found: boolean;
    readonly session?: CanonicalMeetingSession;
    readonly browserLeft?: boolean;
  }> {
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

  async status(sessionId: string): Promise<{
    readonly found: boolean;
    readonly session?: CanonicalMeetingSession;
  }> {
    const record = this.sessions.get(sessionId);
    return record ? { found: true, session: record.session } : { found: false };
  }

  async transcript(sessionId: string): Promise<{
    readonly found: boolean;
    readonly droppedLines: number;
    readonly lines: Array<{ readonly at: string; readonly speaker: string; readonly text: string }>;
  }> {
    this.transcriptCalls.push(sessionId);
    const record = this.sessions.get(sessionId);
    if (!record) return { found: false, droppedLines: 0, lines: [] };
    return {
      found: true,
      droppedLines: 0,
      lines: [
        { at: '2026-11-27T12:00:00.000Z', speaker: 'Host', text: `Caption for ${sessionId}` },
        ...(record.session.state === 'ended'
          ? [
              {
                at: '2026-11-27T12:00:01.000Z',
                speaker: 'Host',
                text: `Final caption for ${sessionId}`,
              },
            ]
          : []),
      ],
    };
  }
}

describe('CockpitMeetingBrowserTransport canonical composition', () => {
  it('maps legacy and canonical modes, correlates session IDs, and preserves real runtime side effects', async () => {
    const runtime = new FakeCanonicalMeetingRuntime();
    const attemptedAdapters: string[] = [];
    const transport = createCockpitMeetingBrowserTransport({
      loadAdapter: async (descriptor) => {
        attemptedAdapters.push(descriptor.id);
        if (descriptor.id !== 'google-meet') throw new Error('Adapter not installed');
        return { id: descriptor.id, runtime };
      },
    });

    await expect(transport.isReady()).resolves.toBe(true);
    expect(attemptedAdapters).toEqual([
      'google-meet',
      'zoom-meetings',
      'teams-meetings',
      'slack-huddles',
    ]);

    const observe = await transport.launchSession({
      sessionId: 'desktop-observe',
      meetingUrl: 'https://meet.google.com/abc-defg-hij',
      mode: 'observe',
      agentId: 'main',
    });
    const assist = await transport.launchSession({
      sessionId: 'desktop-assist',
      meetingUrl: 'https://meet.google.com/assist-room',
      mode: 'assist',
      agentId: 'main',
    });
    const bidi = await transport.launchSession({
      sessionId: 'desktop-bidi',
      meetingUrl: 'https://meet.google.com/bidi-room',
      mode: 'bidi',
      agentId: 'main',
    });

    expect(runtime.joinRequests.map((request) => request.mode)).toEqual([
      'transcribe',
      'agent',
      'bidi',
    ]);
    expect(observe.tabId).toBe('target-canonical-1');
    expect(observe.nodeId).toBe('node-canonical-1');
    expect(observe.audioBackend).toBe('canonical-audio');
    expect(assist.tabId).toBe('target-canonical-2');
    expect(bidi.tabId).toBe('target-canonical-3');

    const transcript = await transport.readTranscript({
      sessionId: 'desktop-observe',
      meetingUrl: 'https://meet.google.com/abc-defg-hij',
    });
    expect(transcript.lines.map((line) => line.text)).toEqual(['Caption for canonical-1']);
    expect(runtime.transcriptCalls).toEqual(['canonical-1']);

    const assistTranscript = await transport.readTranscript({
      sessionId: 'desktop-assist',
      meetingUrl: 'https://meet.google.com/assist-room',
    });
    expect(assistTranscript.lines.map((line) => line.text)).toEqual(['Caption for canonical-2']);
    expect(runtime.transcriptCalls).toEqual(['canonical-1']);

    await expect(
      transport.refreshHealth({
        sessionId: 'desktop-bidi',
        meetingUrl: 'https://meet.google.com/bidi-room',
      }),
    ).resolves.toMatchObject({ inCall: true });

    const left = await transport.leaveSession({
      sessionId: 'desktop-observe',
      meetingUrl: 'https://meet.google.com/abc-defg-hij',
    });
    expect(left.left).toBe(true);
    expect(left.transcript?.lines.map((line) => line.text)).toEqual([
      'Caption for canonical-1',
      'Final caption for canonical-1',
    ]);
    expect(runtime.leaveCalls).toEqual(['canonical-1']);

    await transport.close();
    expect(runtime.leaveCalls).toEqual(['canonical-1', 'canonical-2', 'canonical-3']);
    await expect(transport.isReady()).resolves.toBe(false);
  });

  it('reference-counts legacy aliases that reuse one canonical external participant', async () => {
    const runtime = new FakeCanonicalMeetingRuntime();
    const transport = createCockpitMeetingBrowserTransport({
      loadAdapter: async (descriptor) => ({ id: descriptor.id, runtime }),
    });
    const meetingUrl = 'https://meet.google.com/shared-room';

    await transport.launchSession({
      sessionId: 'desktop-assist',
      meetingUrl,
      mode: 'assist',
      agentId: 'main',
    });
    await transport.launchSession({
      sessionId: 'desktop-agent',
      meetingUrl,
      mode: 'agent',
      agentId: 'main',
    });
    expect(runtime.joinRequests).toHaveLength(2);
    expect(runtime.sessions.size).toBe(1);

    const detached = await transport.leaveSession({ sessionId: 'desktop-assist', meetingUrl });
    expect(detached.left).toBe(true);
    expect(runtime.leaveCalls).toEqual([]);

    const left = await transport.leaveSession({ sessionId: 'desktop-agent', meetingUrl });
    expect(left.left).toBe(true);
    expect(runtime.leaveCalls).toEqual(['canonical-1']);
    await transport.close();
  });

  it('fails closed for unsupported hosts without a controlled-page fallback', async () => {
    let adapterLoads = 0;
    const transport = createCockpitMeetingBrowserTransport({
      loadAdapter: async (descriptor) => {
        adapterLoads += 1;
        return { id: descriptor.id, runtime: new FakeCanonicalMeetingRuntime() };
      },
    });

    await expect(
      transport.launchSession({
        sessionId: 'desktop-controlled',
        meetingUrl: 'https://meeting-controlled.zavorth.invalid/room/alpha-1',
        mode: 'assist',
        agentId: 'main',
      }),
    ).rejects.toThrow('No canonical Cockpit meeting adapter supports');
    expect(adapterLoads).toBe(0);
    await transport.close();
  });

  it('caches unavailable adapter artifacts and reports the runtime as unavailable', async () => {
    let adapterLoads = 0;
    const transport = createCockpitMeetingBrowserTransport({
      loadAdapter: async () => {
        adapterLoads += 1;
        throw new Error('Canonical runtime artifact missing');
      },
    });

    await expect(transport.isReady()).resolves.toBe(false);
    await expect(
      transport.launchSession({
        sessionId: 'desktop-unavailable',
        meetingUrl: 'https://meet.google.com/unavailable-room',
        mode: 'agent',
        agentId: 'main',
      }),
    ).rejects.toThrow('Canonical runtime artifact missing');
    expect(adapterLoads).toBe(4);
    await transport.close();
  });

  it('derives the provider descriptors from the canonical provider catalog', async () => {
    const descriptors: Array<{ id: string; hosts: readonly string[] }> = [];
    const transport = createCockpitMeetingBrowserTransport({
      loadAdapter: async (descriptor) => {
        descriptors.push({ id: descriptor.id, hosts: descriptor.hosts });
        return { id: descriptor.id, runtime: new FakeCanonicalMeetingRuntime() };
      },
    });

    await expect(transport.isReady()).resolves.toBe(true);
    expect(descriptors.map((descriptor) => descriptor.id)).toEqual(
      MEETING_PROVIDER_PROFILES.map((profile) => profile.id),
    );
    expect(descriptors[0]?.hosts).toEqual(['meet.google.com']);
    await transport.close();
  });

  it('never resolves provider packages and fails closed without a canonical runtime', async () => {
    const transport = createCockpitMeetingBrowserTransport();

    await expect(transport.isReady()).resolves.toBe(false);
    await expect(
      transport.launchSession({
        sessionId: 'desktop-no-runtime',
        meetingUrl: 'https://meet.google.com/no-runtime-room',
        mode: 'agent',
        agentId: 'main',
      }),
    ).rejects.toThrow('workspace path is required');
    await expect(
      transport.launchSession({
        sessionId: 'desktop-no-runtime',
        meetingUrl: 'https://meet.google.com/no-runtime-room',
        mode: 'agent',
        agentId: 'main',
      }),
    ).rejects.not.toThrow('@zavorth/');
    await transport.close();
  });

  it('keeps provider package names and the process working directory out of the composition', () => {
    const source = fs.readFileSync(
      path.join(
        __dirname,
        '../../../../src/domain/gateway/zavorth-gateway-control-socket/cockpit/CockpitMeetingBrowserTransport.ts',
      ),
      'utf8',
    );

    expect(source).not.toContain('@zavorth/');
    expect(source).not.toContain('process.cwd()');
  });

  it('composes the injected canonical runtime without touching the process working directory', async () => {
    const runtime = new FakeCanonicalMeetingRuntime();
    const originalCwd = process.cwd();
    const transport = createCockpitMeetingBrowserTransport({ meetingRuntime: runtime });

    await expect(transport.isReady()).resolves.toBe(true);
    await transport.launchSession({
      sessionId: 'desktop-injected-runtime',
      meetingUrl: 'https://meet.google.com/injected-room',
      mode: 'transcribe',
      agentId: 'main',
    });
    expect(runtime.joinRequests.map((request) => request.url)).toEqual([
      'https://meet.google.com/injected-room',
    ]);
    expect(process.cwd()).toBe(originalCwd);
    await transport.close();
  });
});
