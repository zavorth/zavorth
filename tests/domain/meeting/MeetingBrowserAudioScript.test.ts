import { runInNewContext } from 'node:vm';
import { describe, expect, it } from '@jest/globals';
import {
  createMeetingBrowserAudioInitScript,
  type MeetingBrowserAudioHealth,
} from '../../../src/domain/meeting/MeetingBrowserAudioScript.js';
import { meetingProviderProfile } from '../../../src/domain/meeting/MeetingProviderCatalog.js';

class FakeTrack {
  readyState: 'live' | 'ended' = 'live';
  stopped = false;
  private readonly endedListeners = new Set<() => void>();

  constructor(readonly kind: 'audio' | 'video') {}

  clone(): FakeTrack {
    return new FakeTrack(this.kind);
  }

  addEventListener(name: string, listener: () => void): void {
    if (name === 'ended') this.endedListeners.add(listener);
  }

  end(): void {
    if (this.readyState === 'ended') return;
    this.readyState = 'ended';
    for (const listener of this.endedListeners) listener();
  }

  stop(): void {
    this.stopped = true;
    this.end();
  }
}

class FakeMediaStream {
  constructor(private readonly tracks: FakeTrack[]) {}

  getAudioTracks(): FakeTrack[] {
    return this.tracks.filter((track) => track.kind === 'audio');
  }

  getVideoTracks(): FakeTrack[] {
    return this.tracks.filter((track) => track.kind === 'video');
  }

  getTracks(): FakeTrack[] {
    return this.tracks.slice();
  }
}

class FakeProcessor {
  onaudioprocess: ((event: { readonly inputBuffer: FakeInputBuffer }) => void) | undefined;

  connect(): void {}

  disconnect(): void {}
}

interface FakeInputBuffer {
  readonly numberOfChannels: number;
  readonly length: number;
  readonly sampleRate: number;
  getChannelData(channel: number): Float32Array;
}

class FakeAudioContext {
  readonly sampleRate = 24_000;
  readonly destination = {};
  readonly processors: FakeProcessor[] = [];
  readonly outputTrack = new FakeTrack('audio');
  readonly outputStream = new FakeMediaStream([this.outputTrack]);
  state: 'running' | 'closed' = 'running';

  createMediaStreamDestination(): { readonly stream: FakeMediaStream } {
    return { stream: this.outputStream };
  }

  createScriptProcessor(): FakeProcessor {
    const processor = new FakeProcessor();
    this.processors.push(processor);
    return processor;
  }

  createGain(): { readonly gain: { value: number }; connect(): void; disconnect(): void } {
    return { gain: { value: 1 }, connect: () => {}, disconnect: () => {} };
  }

  createMediaStreamSource(): {
    readonly channelCount: number;
    connect(target: unknown): void;
    disconnect(): void;
  } {
    return { channelCount: 1, connect: () => {}, disconnect: () => {} };
  }

  createMediaElementSource(): { connect(target: unknown): void; disconnect(): void } {
    return { connect: () => {}, disconnect: () => {} };
  }

  async resume(): Promise<void> {
    this.state = 'running';
  }

  async close(): Promise<void> {
    this.state = 'closed';
  }
}

interface BrowserAudioState {
  start(): Promise<MeetingBrowserAudioHealth>;
  health(): MeetingBrowserAudioHealth;
  writeOutput(encoded: string, sampleRate?: number): Promise<void>;
  stop(): Promise<void>;
}

function createSlackAudioHarness() {
  const sessionId = 'slack-audio-session';
  const meetingUrl = 'https://app.slack.com/client/T01234567/C01234567';
  const location = new URL(meetingUrl);
  const physicalRequests: unknown[] = [];
  const inputs: Array<{ readonly sessionId: string; readonly sequence: number; readonly audio: string }> = [];
  const elements: Array<{ readonly srcObject: FakeMediaStream }> = [];
  const mediaDevices = {
    getUserMedia: async (constraints: unknown): Promise<FakeMediaStream> => {
      physicalRequests.push(constraints);
      return new FakeMediaStream([new FakeTrack('audio')]);
    },
  };
  const browserWindow: Record<string, unknown> = {
    __zavorthMeetingLifecycle: {
      sessionId,
      bindable: true,
      workspaceTeam: 'T01234567',
      leavePending: false,
    },
    __zavorthMeetingAudioInputSink: (payload: { readonly sessionId: string; readonly sequence: number; readonly audio: string }) => {
      inputs.push(payload);
    },
    AudioContext: FakeAudioContext,
    addEventListener: () => undefined,
  };
  const document = {
    documentElement: {},
    querySelectorAll: (selector: string) => {
      if (selector === '.p-huddle_channel_header_button--in_huddle') {
        return [{ isConnected: true, hidden: false, getAttribute: () => undefined }];
      }
      if (selector === 'audio, video') return elements;
      return [];
    },
  };
  const source = createMeetingBrowserAudioInitScript(
    sessionId,
    meetingProviderProfile('slack-huddles'),
    meetingUrl,
  );
  runInNewContext(`(${source})()`, {
    window: browserWindow,
    document,
    location,
    navigator: { mediaDevices },
    URL,
    MediaStream: FakeMediaStream,
    MutationObserver: class {
      observe(): void {}
      disconnect(): void {}
    },
    btoa: (value: string) => Buffer.from(value, 'binary').toString('base64'),
    atob: (value: string) => Buffer.from(value, 'base64').toString('binary'),
  });
  const state = browserWindow.__zavorthMeetingAudio as BrowserAudioState;
  const context = browserWindow.__zavorthMeetingAudio as unknown as { readonly context: FakeAudioContext };
  return {
    location,
    physicalRequests,
    inputs,
    elements,
    state,
    get context() { return context.context; },
    requestMedia: (constraints: unknown) => mediaDevices.getUserMedia(constraints),
  };
}

describe('Meeting browser audio ownership', () => {
  it('supplies only owned synthetic clones, reports ended clones inactive, and stops every clone', async () => {
    const harness = createSlackAudioHarness();
    const firstStream = await harness.requestMedia({ audio: true });
    const firstTrack = firstStream.getAudioTracks()[0];
    if (!firstTrack) throw new Error('The synthetic audio track is missing.');

    expect(harness.physicalRequests).toEqual([]);
    expect(harness.state.health()).toMatchObject({ outputTrackRequests: 1, outputTrackLive: true });

    firstTrack.end();
    expect(harness.state.health().outputTrackLive).toBe(false);

    const secondStream = await harness.requestMedia({ audio: true });
    const secondTrack = secondStream.getAudioTracks()[0];
    if (!secondTrack) throw new Error('The second synthetic audio track is missing.');
    expect(harness.state.health()).toMatchObject({ outputTrackRequests: 2, outputTrackLive: true });

    await harness.state.stop();
    expect(firstTrack.stopped).toBe(true);
    expect(secondTrack.stopped).toBe(true);
    expect(harness.context.outputTrack.stopped).toBe(true);
    expect(harness.context.state).toBe('closed');
    expect(harness.state.health().outputTrackLive).toBe(false);
  });

  it('suppresses PCM and new output while the tracked Slack page is foreign', async () => {
    const harness = createSlackAudioHarness();
    const remoteTrack = new FakeTrack('audio');
    harness.elements.push({ srcObject: new FakeMediaStream([remoteTrack]) });
    await harness.state.start();
    await flushPromises();
    const processor = harness.context.processors.at(-1);
    if (!processor?.onaudioprocess) throw new Error('The remote-audio processor was not attached.');
    const samples = new Float32Array([0.25, 0.25, 0.25, 0.25]);
    const inputBuffer: FakeInputBuffer = {
      numberOfChannels: 1,
      length: samples.length,
      sampleRate: 24_000,
      getChannelData: () => samples,
    };

    processor.onaudioprocess({ inputBuffer });
    expect(harness.inputs).toHaveLength(1);
    expect(harness.state.health().captureSources).toBe(1);

    harness.location.href = 'https://app.slack.com/client/T01234567/C87654321';
    processor.onaudioprocess({ inputBuffer });
    expect(harness.inputs).toHaveLength(1);
    expect(harness.state.health().captureSources).toBe(0);
    await expect(harness.state.writeOutput(Buffer.from([1, 0]).toString('base64')))
      .rejects.toThrow('no longer authorizes audio output');

    harness.location.href = 'https://app.slack.com/client/T01234567/C01234567';
    processor.onaudioprocess({ inputBuffer });
    expect(harness.inputs).toHaveLength(2);
    expect(harness.state.health().captureSources).toBe(1);
    await harness.state.stop();
  });
});

async function flushPromises(): Promise<void> {
  await new Promise<void>((resolve) => setImmediate(resolve));
  await new Promise<void>((resolve) => setImmediate(resolve));
}
