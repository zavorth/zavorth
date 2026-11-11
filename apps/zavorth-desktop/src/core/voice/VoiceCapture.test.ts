import { afterEach, describe, expect, it } from 'vitest';

import { createVoiceCapture, floatToPcm16, VOICE_CAPTURE_SAMPLE_RATE } from './VoiceCapture';

class FakePort {
  onmessage: ((event: MessageEvent) => void) | null = null;
  closed = false;

  close(): void {
    this.closed = true;
  }
}

class FakeAudioWorkletNode {
  static instances: FakeAudioWorkletNode[] = [];
  static last: FakeAudioWorkletNode | null = null;

  readonly port = new FakePort();

  constructor() {
    FakeAudioWorkletNode.instances.push(this);
    FakeAudioWorkletNode.last = this;
  }

  connect(): void {
    /* the graph is not the subject of this test */
  }

  disconnect(): void {
    /* the graph is not the subject of this test */
  }
}

class FakeGainNode {
  readonly gain = { value: 1 };

  connect(): void {
    /* the graph is not the subject of this test */
  }

  disconnect(): void {
    /* the graph is not the subject of this test */
  }
}

class FakeAudioContext {
  static instances: FakeAudioContext[] = [];

  readonly sampleRate: number;
  readonly destination = {};
  readonly audioWorklet = { addModule: async (): Promise<void> => undefined };

  constructor(options: { sampleRate: number }) {
    this.sampleRate = options.sampleRate;
    FakeAudioContext.instances.push(this);
  }

  createMediaStreamSource(): { connect: () => void } {
    return { connect: () => undefined };
  }

  createGain(): FakeGainNode {
    return new FakeGainNode();
  }

  async close(): Promise<void> {
    /* the microphone is released by the tracks */
  }
}

type FakeTrack = { stop: () => void };

const installBrowserFakes = (
  tracks: FakeTrack[],
  constraints: { audio?: Record<string, unknown> }[],
  refusal?: Error,
): void => {
  Object.defineProperty(navigator, 'mediaDevices', {
    configurable: true,
    value: {
      getUserMedia: async (asked: { audio?: Record<string, unknown> }) => {
        constraints.push(asked);
        if (refusal) {
          throw refusal;
        }
        return { getTracks: () => tracks };
      },
    },
  });

  Object.defineProperty(globalThis, 'AudioContext', {
    configurable: true,
    value: FakeAudioContext,
  });
  Object.defineProperty(globalThis, 'AudioWorkletNode', {
    configurable: true,
    value: FakeAudioWorkletNode,
  });

  URL.createObjectURL = () => 'blob:zavorth-pcm-tap';
  URL.revokeObjectURL = () => undefined;
};

describe('floatToPcm16', () => {
  it('writes the samples as signed 16-bit little-endian', () => {
    const bytes = floatToPcm16(new Float32Array([0, 1, -1]));
    const view = new DataView(bytes.buffer);

    expect(bytes).toHaveLength(6);
    expect(view.getInt16(0, true)).toBe(0);
    expect(view.getInt16(2, true)).toBe(32_767);
    expect(view.getInt16(4, true)).toBe(-32_768);
  });

  it('clamps what the microphone could not produce', () => {
    const bytes = floatToPcm16(new Float32Array([4, -4]));
    const view = new DataView(bytes.buffer);

    expect(view.getInt16(0, true)).toBe(32_767);
    expect(view.getInt16(2, true)).toBe(-32_768);
  });

  it('says nothing when there is no sample', () => {
    expect(floatToPcm16(new Float32Array(0))).toHaveLength(0);
  });
});

describe('voice capture', () => {
  afterEach(() => {
    Reflect.deleteProperty(navigator, 'mediaDevices');
    Reflect.deleteProperty(globalThis, 'AudioContext');
    Reflect.deleteProperty(globalThis, 'AudioWorkletNode');
    FakeAudioWorkletNode.instances = [];
    FakeAudioWorkletNode.last = null;
    FakeAudioContext.instances = [];
  });

  it('asks for a mono stream at the rate the runtime reads', async () => {
    const tracks: FakeTrack[] = [];
    const constraints: { audio?: Record<string, unknown> }[] = [];
    installBrowserFakes(tracks, constraints);

    const capture = createVoiceCapture({ onFrame: () => undefined });
    await capture.start();

    expect(constraints[0]?.audio).toMatchObject({
      channelCount: 1,
      sampleRate: VOICE_CAPTURE_SAMPLE_RATE,
    });
    expect(FakeAudioContext.instances[0]?.sampleRate).toBe(VOICE_CAPTURE_SAMPLE_RATE);

    capture.stop();
  });

  it('taps the samples into PCM frames', async () => {
    const tracks: FakeTrack[] = [];
    const constraints: { audio?: Record<string, unknown> }[] = [];
    installBrowserFakes(tracks, constraints);

    const frames: Uint8Array[] = [];
    const capture = createVoiceCapture({ onFrame: (bytes) => frames.push(bytes) });
    await capture.start();

    const node = FakeAudioWorkletNode.last;
    expect(node).not.toBeNull();
    node?.port.onmessage?.({ data: new Float32Array([0.5, -0.5]) } as MessageEvent);

    expect(frames).toHaveLength(1);
    expect(frames[0]).toHaveLength(4);

    capture.stop();
  });

  it('releases the microphone when the capture stops', async () => {
    const stopped: boolean[] = [];
    const tracks: FakeTrack[] = [{ stop: () => stopped.push(true) }];
    const constraints: { audio?: Record<string, unknown> }[] = [];
    installBrowserFakes(tracks, constraints);

    const capture = createVoiceCapture({ onFrame: () => undefined });
    await capture.start();
    expect(capture.active).toBe(true);

    capture.stop();

    expect(capture.active).toBe(false);
    expect(stopped).toEqual([true]);
  });

  it('tells the caller the operator did not allow the microphone', async () => {
    const tracks: FakeTrack[] = [];
    const constraints: { audio?: Record<string, unknown> }[] = [];
    installBrowserFakes(tracks, constraints, new Error('Permission denied'));

    const capture = createVoiceCapture({ onFrame: () => undefined });

    await expect(capture.start()).rejects.toThrow('Permission denied');
    expect(capture.active).toBe(false);
  });

  it('says so when the browser cannot open a microphone at all', async () => {
    Reflect.deleteProperty(navigator, 'mediaDevices');

    const capture = createVoiceCapture({ onFrame: () => undefined });

    await expect(capture.start()).rejects.toThrow('This browser cannot open a microphone.');
  });
});
