import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import {
  applyMeetingProviderChange,
  defaultMeetingConfigurationState,
  saveMeetingConfiguration,
} from '../../../../src/domain/meeting/MeetingConfiguration.js';
import {
  MeetingControlTool,
  type MeetingControlToolOptions,
} from '../../../../src/domain/ecosystem/tools/MeetingControlTool.js';

type RuntimePort = NonNullable<MeetingControlToolOptions['runtime']>;

function configureProvider(workspacePath: string, providerId: string, change: Record<string, unknown>): void {
  const result = applyMeetingProviderChange(defaultMeetingConfigurationState(), {
    operation: 'set',
    providerId,
    ...change,
  });
  if (!result.ok) throw new Error(result.errors.join('; '));
  saveMeetingConfiguration(workspacePath, result.state);
}

function createFakeRuntime() {
  const calls: string[] = [];
  let joined: Record<string, unknown> | null = null;

  const runtime = {
    async setupProvider(providerId: string, action: string, mode?: string) {
      calls.push(`setup:${providerId}:${action}:${mode || ''}`);
      return {
        providerId,
        providerLabel: 'Provider',
        installed: true,
        installationReady: true,
        userReady: true,
        checks: [],
        modes: [],
        ...(action === 'test' ? { tested: true } : {}),
      };
    },
    async join(request: Record<string, unknown>) {
      calls.push('join');
      joined = request;
      return {
        session: {
          sessionId: 'session-1',
          providerId: request.providerId || 'google-meet',
          agentId: request.agentId,
          mode: request.mode,
        },
      };
    },
    async status(sessionId: string) {
      calls.push(`status:${sessionId}`);
      return { found: sessionId === 'session-1' };
    },
    async transcript(sessionId: string, options: { sinceIndex?: number }) {
      calls.push(`transcript:${sessionId}:${options.sinceIndex ?? ''}`);
      return {
        sessionId,
        epoch: 1,
        fromIndex: options.sinceIndex ?? 0,
        lines: [],
      };
    },
    async leave(sessionId: string) {
      calls.push(`leave:${sessionId}`);
      return { found: true, browserLeft: true };
    },
  };

  return {
    runtime: runtime as unknown as RuntimePort,
    calls,
    joined: () => joined,
  };
}

describe('MeetingControlTool', () => {
  let workspacePath: string;

  beforeEach(() => {
    workspacePath = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-meeting-tool-'));
  });

  afterEach(() => {
    fs.rmSync(workspacePath, { recursive: true, force: true });
  });

  it('lists the installed providers and the governed configuration', async () => {
    configureProvider(workspacePath, 'google-meet', {
      mode: 'bidi',
      voiceProvider: 'openai-realtime',
    });
    const fake = createFakeRuntime();
    const tool = new MeetingControlTool({ workspacePath, runtime: fake.runtime });

    const output = JSON.parse(await tool.execute({ action: 'list' })) as {
      availableProviders: Array<{ providerId: string; capabilityId: string }>;
      configuredProviders: Array<{ providerId: string; mode: string }>;
    };

    expect(output.availableProviders).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          providerId: 'google-meet',
          capabilityId: 'meeting.google-meet.runtime',
        }),
      ]),
    );
    expect(output.configuredProviders).toEqual([
      expect.objectContaining({ providerId: 'google-meet', mode: 'bidi' }),
    ]);
    expect(fake.calls).toEqual([]);
  });

  it('joins with the configured mode and the trusted context identity', async () => {
    configureProvider(workspacePath, 'google-meet', { mode: 'bidi' });
    const fake = createFakeRuntime();
    const tool = new MeetingControlTool({ workspacePath, runtime: fake.runtime });

    await tool.execute(
      {
        action: 'join',
        url: 'https://meet.google.com/abc-defg-hij',
        providerId: 'google-meet',
      },
      { agentId: 'atlas' },
    );

    expect(fake.joined()).toMatchObject({
      url: 'https://meet.google.com/abc-defg-hij',
      transport: 'chrome',
      mode: 'bidi',
      agentId: 'atlas',
      providerId: 'google-meet',
    });
  });

  it('lets an explicit mode override the configuration and defaults to agent', async () => {
    configureProvider(workspacePath, 'google-meet', { mode: 'bidi' });
    const fake = createFakeRuntime();
    const tool = new MeetingControlTool({ workspacePath, runtime: fake.runtime });

    await tool.execute({
      action: 'join',
      url: 'https://meet.google.com/abc-defg-hij',
      providerId: 'google-meet',
      mode: 'transcribe',
    });
    expect(fake.joined()).toMatchObject({ mode: 'transcribe' });

    const unconfiguredWorkspace = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-meeting-empty-'));
    try {
      const unconfigured = new MeetingControlTool({
        workspacePath: unconfiguredWorkspace,
        runtime: fake.runtime,
      });
      await unconfigured.execute({
        action: 'join',
        url: 'https://meet.google.com/abc-defg-hij',
        agentId: 'scribe',
      });
      expect(fake.joined()).toMatchObject({ mode: 'agent', agentId: 'scribe' });
      expect(fake.joined()).not.toHaveProperty('providerId');
    } finally {
      fs.rmSync(unconfiguredWorkspace, { recursive: true, force: true });
    }
  });

  it('runs setup with the configured mode and status as the read-only default', async () => {
    configureProvider(workspacePath, 'teams-meetings', { mode: 'transcribe' });
    const fake = createFakeRuntime();
    const tool = new MeetingControlTool({ workspacePath, runtime: fake.runtime });

    await tool.execute({ action: 'setup', providerId: 'teams-meetings' });
    expect(fake.calls).toEqual(['setup:teams-meetings:status:transcribe']);

    const tested = JSON.parse(await tool.execute({
      action: 'setup',
      providerId: 'teams-meetings',
      setupAction: 'test',
    })) as { tested?: boolean };
    expect(tested.tested).toBe(true);
    expect(fake.calls.at(-1)).toBe('setup:teams-meetings:test:transcribe');
  });

  it('reads status and transcripts by index and leaves the session', async () => {
    const fake = createFakeRuntime();
    const tool = new MeetingControlTool({ workspacePath, runtime: fake.runtime });

    expect(JSON.parse(await tool.execute({ action: 'status', sessionId: 'session-1' }))).toEqual({
      found: true,
    });
    expect(JSON.parse(await tool.execute({
      action: 'transcript',
      sessionId: 'session-1',
      sinceIndex: 3,
    }))).toMatchObject({ sessionId: 'session-1', fromIndex: 3 });
    expect(JSON.parse(await tool.execute({
      action: 'leave',
      sessionId: 'session-1',
    }))).toEqual({ found: true, browserLeft: true });

    expect(fake.calls).toEqual([
      'status:session-1',
      'transcript:session-1:3',
      'leave:session-1',
    ]);
  });

  it('rejects invalid actions, modes, setup actions, and missing identifiers', async () => {
    const fake = createFakeRuntime();
    const tool = new MeetingControlTool({ workspacePath, runtime: fake.runtime });

    await expect(tool.execute({ action: 'dance' })).rejects.toThrow('Meeting action must be one of');
    await expect(tool.execute({ action: 'status' })).rejects.toThrow('Meeting sessionId is required.');
    await expect(tool.execute({ action: 'join', url: 'https://meet.example/room', mode: 'invalid' }))
      .rejects.toThrow('Meeting mode must be agent, bidi, or transcribe.');
    await expect(tool.execute({ action: 'setup', providerId: 'google-meet', setupAction: 'upgrade' }))
      .rejects.toThrow('Meeting setupAction must be status, open-login, or test.');
    await expect(tool.execute({ action: 'transcript', sessionId: 'session-1', sinceIndex: -1 }))
      .rejects.toThrow('Meeting sinceIndex must be a non-negative safe integer.');
  });
});
