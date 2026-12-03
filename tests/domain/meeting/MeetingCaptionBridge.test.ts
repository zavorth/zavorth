import { runInNewContext } from 'node:vm';
import { describe, expect, it } from '@jest/globals';
import {
  createMeetingCaptionInitScript,
  normalizeMeetingCaptionParts,
} from '../../../src/domain/meeting/MeetingCaptionBridge.js';
import { meetingProviderProfile } from '../../../src/domain/meeting/MeetingProviderCatalog.js';

describe('normalizeMeetingCaptionParts', () => {
  it('infers a Google Meet speaker from the leading caption line', () => {
    expect(normalizeMeetingCaptionParts({
      full: 'Alice\nWe need fifteen volunteers',
      text: 'We need fifteen volunteers',
    }, true)).toEqual({ speaker: 'Alice', text: 'We need fifteen volunteers' });
  });

  it('does not infer attribution for providers without that caption structure', () => {
    expect(normalizeMeetingCaptionParts({
      full: 'Alice\nWe need fifteen volunteers',
      text: 'We need fifteen volunteers',
    })).toEqual({ text: 'We need fifteen volunteers' });
  });

  it('preserves explicit attribution and removes a duplicated speaker prefix', () => {
    expect(normalizeMeetingCaptionParts({
      full: 'Bob: The agenda is ready',
      speaker: 'Bob',
      text: 'Bob: The agenda is ready',
    }, true)).toEqual({ speaker: 'Bob', text: 'The agenda is ready' });
  });

  it('filters speakerless caption controls without filtering attributed speech', () => {
    expect(normalizeMeetingCaptionParts({ full: 'Live captions are on.' }, true)).toBeUndefined();
    expect(normalizeMeetingCaptionParts({ full: 'Alice\nLive captions are on.' }, true)).toEqual({
      speaker: 'Alice',
      text: 'Live captions are on.',
    });
  });

  it('keeps speaker attribution in the generated Google Meet page script', () => {
    const captions: Array<{ readonly speaker?: string; readonly text: string }> = [];
    const textNode = { innerText: 'We need fifteen volunteers', textContent: 'We need fifteen volunteers' };
    const row = {
      innerText: 'Alice\nWe need fifteen volunteers',
      textContent: 'Alice\nWe need fifteen volunteers',
      isConnected: true,
      hidden: false,
      getAttribute: () => undefined,
      getClientRects: () => [{}],
      querySelector: (selector: string) => selector === 'div[jsname="tgaKEf"]' ? textNode : undefined,
    };
    const browserWindow: Record<string, unknown> = {
      __zavorthMeetingCaptionSink: (payload: { readonly speaker?: string; readonly text: string }) => {
        captions.push(payload);
      },
      addEventListener: () => undefined,
    };
    const document = {
      readyState: 'complete',
      documentElement: {},
      querySelectorAll: (selector: string) => selector === 'div[jsname="dsyhDe"]' ? [row] : [],
    };
    const source = createMeetingCaptionInitScript(meetingProviderProfile('google-meet'), 'caption-session');
    runInNewContext(`(${source})()`, {
      window: browserWindow,
      document,
      MutationObserver: class { observe(): void {} },
      setTimeout,
      clearTimeout,
    });
    const state = browserWindow.__zavorthMeetingCaptions as { readonly flush: () => unknown };
    state.flush();
    expect(captions).toEqual([
      expect.objectContaining({ speaker: 'Alice', text: 'We need fifteen volunteers' }),
    ]);
  });

  it('drains an owned Slack caption but collects nothing after cross-channel navigation', () => {
    const sessionId = 'slack-caption-session';
    const meetingUrl = 'https://app.slack.com/client/T01234567/C01234567';
    const browserLocation = new URL(meetingUrl);
    const captions: Array<{ readonly speaker?: string; readonly text: string }> = [];
    const row = {
      innerText: 'Owned caption',
      textContent: 'Owned caption',
      isConnected: true,
      hidden: false,
      getAttribute: () => undefined,
      getClientRects: () => [{}],
      querySelector: () => undefined,
    };
    const member = {
      isConnected: true,
      hidden: false,
      getAttribute: () => undefined,
    };
    const browserWindow: Record<string, unknown> = {
      __zavorthMeetingLifecycle: {
        sessionId,
        bindable: true,
        workspaceTeam: 'T01234567',
        leavePending: false,
      },
      __zavorthMeetingCaptionSink: (payload: { readonly speaker?: string; readonly text: string }) => {
        captions.push(payload);
      },
      addEventListener: () => undefined,
    };
    const document = {
      readyState: 'complete',
      documentElement: {},
      body: {},
      querySelectorAll: (selector: string) => {
        if (selector === '.p-huddle_channel_header_button--in_huddle') return [member];
        if (selector === '.p-huddle_closed_caption_event__wrapper') return [row];
        return [];
      },
    };
    const source = createMeetingCaptionInitScript(
      meetingProviderProfile('slack-huddles'),
      sessionId,
      meetingUrl,
    );
    runInNewContext(`(${source})()`, {
      window: browserWindow,
      document,
      location: browserLocation,
      URL,
      MutationObserver: class { observe(): void {} },
      setTimeout,
      clearTimeout,
    });
    const state = browserWindow.__zavorthMeetingCaptions as {
      readonly flush: () => { readonly recent: readonly unknown[] };
    };

    browserLocation.href = 'https://app.slack.com/client/T01234567/C87654321';
    expect(state.flush().recent).toHaveLength(1);
    expect(captions).toEqual([expect.objectContaining({ text: 'Owned caption' })]);

    row.innerText = 'Foreign caption';
    row.textContent = 'Foreign caption';
    expect(state.flush().recent).toHaveLength(1);
    expect(captions).toHaveLength(1);
  });
});
