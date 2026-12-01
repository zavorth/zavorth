import { runInNewContext } from 'node:vm';
import { describe, expect, it } from '@jest/globals';
import {
  createMeetingLeaveScript,
  createMeetingLifecycleScript,
  type MeetingPageHealth,
} from '../../../src/domain/meeting/MeetingPageLifecycle.js';
import { MEETING_PROVIDER_PROFILES } from '../../../src/domain/meeting/MeetingProviderCatalog.js';

interface FakeNode {
  readonly innerText?: string;
  readonly textContent?: string;
  readonly isConnected: boolean;
  readonly hidden: boolean;
  readonly disabled: boolean;
  clicks: number;
  click(): void;
  getAttribute(name: string): string | null;
  getClientRects(): number[];
}

function fakeNode(options: {
  readonly text?: string;
  readonly attributes?: Record<string, string>;
} = {}): FakeNode {
  const attributes = options.attributes ?? {};
  return {
    innerText: options.text,
    textContent: options.text,
    isConnected: true,
    hidden: false,
    disabled: false,
    clicks: 0,
    click() { this.clicks += 1; },
    getAttribute: (name) => attributes[name] ?? null,
    getClientRects: () => [1],
  };
}

async function evaluateSlackHealth(
  url: string,
  options: {
    readonly nodes?: Record<string, readonly FakeNode[]>;
    readonly bodyText?: string;
    readonly allowMicrophone?: boolean;
    readonly autoJoin?: boolean;
    readonly meetingUrl?: string;
    readonly browserWindow?: Record<string, unknown>;
    readonly browserLocation?: URL;
    readonly browserNavigator?: Record<string, unknown>;
  } = {},
): Promise<MeetingPageHealth> {
  const profile = MEETING_PROVIDER_PROFILES.find((entry) => entry.id === 'slack-huddles');
  if (!profile) throw new Error('Slack Huddles provider profile is missing.');
  const source = createMeetingLifecycleScript(profile, {
    sessionId: 'slack-lifecycle-test',
    guestName: 'Zavorth',
    allowMicrophone: options.allowMicrophone ?? false,
    autoJoin: options.autoJoin ?? false,
    meetingUrl: options.meetingUrl,
  });
  const bodyText = options.bodyText ?? 'Find your workspace | Slack';
  const evaluate = runInNewContext(`(${source})`, {
    window: options.browserWindow ?? {},
    document: {
      title: bodyText,
      body: { innerText: bodyText },
      querySelectorAll: (selector: string) => options.nodes?.[selector] ?? [],
    },
    location: options.browserLocation ?? new URL(url),
    navigator: options.browserNavigator ?? {},
    URL,
  }) as () => Promise<MeetingPageHealth>;
  return evaluate();
}

describe('Meeting page lifecycle', () => {
  it('requires Slack login on the workspace-signin redirect', async () => {
    const health = await evaluateSlackHealth('https://app.slack.com/workspace-signin');
    expect(health).toMatchObject({
      inCall: false,
      loginRequired: true,
      manualAction: { code: 'login_required' },
    });
  });

  it.each([
    {
      selector: '[data-qa="huddle_join_modal"]',
      code: 'meeting_confirmation_required',
    },
    {
      selector: '[data-qa="huddle_multi_device_modal_switch_device"]',
      code: 'meeting_session_conflict',
    },
  ])('fails closed and does not join while $code is pending', async ({ selector, code }) => {
    const join = fakeNode({ text: 'Join huddle' });
    const health = await evaluateSlackHealth('https://app.slack.com/client/T01234567/C01234567', {
      autoJoin: true,
      bodyText: 'Slack huddle',
      nodes: {
        '[data-qa="huddle_toolbar__leave_button"]': [fakeNode({ text: 'Leave huddle' })],
        '.p-huddle_channel_header_button--in_huddle': [fakeNode()],
        '[data-qa="huddle_join_preview_modal_go"]': [join],
        [selector]: [fakeNode({ text: 'Resolve this Slack prompt' })],
      },
    });

    expect(health).toMatchObject({ inCall: false, manualAction: { code } });
    expect(join.clicks).toBe(0);
  });

  it.each([
    { allowMicrophone: false, mode: 'transcribe' },
    { allowMicrophone: true, mode: 'realtime' },
  ])('mutes the preview microphone and turns off its camera before $mode Join', async ({ allowMicrophone }) => {
    const microphone = fakeNode({ attributes: { 'aria-pressed': 'true' } });
    const camera = fakeNode({ attributes: { 'aria-checked': 'true' } });
    const join = fakeNode({ text: 'Join huddle' });
    const health = await evaluateSlackHealth('https://app.slack.com/client/T01234567/C01234567', {
      allowMicrophone,
      autoJoin: true,
      bodyText: 'Join this Slack huddle',
      nodes: {
        '[data-qa="huddle_join_preview_modal"]': [fakeNode()],
        '[data-qa="huddle_join_preview_mic_button"]': [microphone],
        'button[role="switch"][aria-label="Camera"]': [camera],
        '[data-qa="huddle_join_preview_modal_go"]': [join],
      },
    });

    expect(microphone.clicks).toBe(1);
    expect(camera.clicks).toBe(1);
    expect(join.clicks).toBe(1);
    expect(health.joinRequested).toBe(true);
    expect(health.manualAction).toBeUndefined();
  });

  it('does not adopt an active Slack call that predates the session', async () => {
    const meetingUrl = 'https://app.slack.com/client/T01234567/C01234567';
    const join = fakeNode({ text: 'Join huddle' });
    const health = await evaluateSlackHealth(meetingUrl, {
      meetingUrl,
      autoJoin: true,
      bodyText: 'Slack huddle',
      nodes: {
        '[data-qa="huddle_toolbar__leave_button"]': [fakeNode({ text: 'Leave huddle' })],
        '.p-huddle_channel_header_button--in_huddle': [fakeNode()],
        '[data-qa="huddle_join_preview_modal_go"]': [join],
      },
    });

    expect(health).toMatchObject({
      inCall: false,
      manualAction: { code: 'meeting_session_conflict' },
    });
    expect(join.clicks).toBe(0);
  });

  it('settles its own Join, binds a channel-only URL to one workspace, and rejects cross-channel navigation', async () => {
    const meetingUrl = 'https://slack.com/huddle/C01234567';
    const browserWindow: Record<string, unknown> = {};
    const browserLocation = new URL(meetingUrl);
    const join = fakeNode({ text: 'Join huddle' });
    const prejoin = await evaluateSlackHealth(meetingUrl, {
      meetingUrl,
      browserWindow,
      browserLocation,
      autoJoin: true,
      bodyText: 'Join this Slack huddle',
      nodes: {
        '[data-qa="huddle_join_preview_modal"]': [fakeNode()],
        '[data-qa="huddle_join_preview_modal_go"]': [join],
      },
    });
    expect(prejoin.joinRequested).toBe(true);
    expect(join.clicks).toBe(1);

    browserLocation.href = 'https://app.slack.com/client/T01234567/C01234567';
    const leave = fakeNode({ text: 'Leave huddle' });
    const settling = await evaluateSlackHealth(meetingUrl, {
      meetingUrl,
      browserWindow,
      browserLocation,
      bodyText: 'Slack huddle',
      nodes: { '[data-qa="huddle_toolbar__leave_button"]': [leave] },
    });
    expect(settling).toMatchObject({ inCall: false, joinRequested: true });
    expect(settling.manualAction).toBeUndefined();

    const member = fakeNode();
    const joined = await evaluateSlackHealth(meetingUrl, {
      meetingUrl,
      browserWindow,
      browserLocation,
      bodyText: 'Slack huddle',
      nodes: {
        '[data-qa="huddle_toolbar__leave_button"]': [leave],
        '.p-huddle_channel_header_button--in_huddle': [member],
      },
    });
    expect(joined.inCall).toBe(true);
    expect(joined.manualAction).toBeUndefined();

    browserLocation.href = 'https://app.slack.com/client/T01234567/C87654321';
    const foreign = await evaluateSlackHealth(meetingUrl, {
      meetingUrl,
      browserWindow,
      browserLocation,
      bodyText: 'Slack huddle',
      nodes: {
        '[data-qa="huddle_toolbar__leave_button"]': [leave],
        '.p-huddle_channel_header_button--in_huddle': [member],
      },
    });
    expect(foreign).toMatchObject({
      inCall: false,
      manualAction: { code: 'meeting_session_conflict' },
    });
  });

  it('rechecks page authority after an asynchronous permission probe', async () => {
    const meetingUrl = 'https://app.slack.com/client/T01234567/C01234567';
    const browserLocation = new URL(meetingUrl);
    const join = fakeNode({ text: 'Join huddle' });
    let resolvePermission!: (permission: { readonly state: string }) => void;
    const permission = new Promise<{ readonly state: string }>((resolve) => {
      resolvePermission = resolve;
    });
    const pending = evaluateSlackHealth(meetingUrl, {
      meetingUrl,
      browserLocation,
      browserNavigator: { permissions: { query: () => permission } },
      autoJoin: true,
      bodyText: 'Join this Slack huddle',
      nodes: { '[data-qa="huddle_join_preview_modal_go"]': [join] },
    });

    browserLocation.href = 'https://app.slack.com/client/T01234567/C87654321';
    resolvePermission({ state: 'granted' });
    const health = await pending;

    expect(health.manualAction).toMatchObject({ code: 'meeting_session_conflict' });
    expect(join.clicks).toBe(0);
  });

  it('does not leave a Slack call after the tracked page navigates elsewhere', async () => {
    const profile = MEETING_PROVIDER_PROFILES.find((entry) => entry.id === 'slack-huddles');
    if (!profile) throw new Error('Slack Huddles provider profile is missing.');
    const sessionId = 'slack-lifecycle-test';
    const meetingUrl = 'https://app.slack.com/client/T01234567/C01234567';
    const browserLocation = new URL('https://app.slack.com/client/T01234567/C87654321');
    const leave = fakeNode({ text: 'Leave huddle' });
    const browserWindow = {
      __zavorthMeetingLifecycle: {
        sessionId,
        bindable: true,
        workspaceTeam: 'T01234567',
        leavePending: false,
      },
    };
    const document = {
      querySelectorAll: (selector: string) => {
        if (selector === '[data-qa="huddle_toolbar__leave_button"]') return [leave];
        if (selector === '.p-huddle_channel_header_button--in_huddle') return [fakeNode()];
        return [];
      },
    };
    const source = createMeetingLeaveScript(profile, { sessionId, meetingUrl });
    const evaluate = () => runInNewContext(`(${source})`, {
      window: browserWindow,
      document,
      location: browserLocation,
      navigator: {},
      URL,
      setTimeout,
    }) as () => Promise<{ readonly leaveRequested: boolean }>;

    await expect(evaluate()()).resolves.toEqual({ leaveRequested: false });
    expect(leave.clicks).toBe(0);

    browserLocation.href = meetingUrl;
    await expect(evaluate()()).resolves.toEqual({ leaveRequested: true });
    expect(leave.clicks).toBe(1);
  });
});
