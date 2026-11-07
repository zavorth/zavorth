import { describe, it, expect } from '@jest/globals';

import {
  VoiceDictationSurfaceAdapter,
  type VoiceDictationSurfaceEvent,
} from '../../../../../../../src/domain/channels/infrastructure/adapters/voice/dictation/VoiceDictationSurfaceAdapter.js';

const recorder = (): { events: VoiceDictationSurfaceEvent[]; sink: { emit: (event: VoiceDictationSurfaceEvent) => void } } => {
  const events: VoiceDictationSurfaceEvent[] = [];
  return { events, sink: { emit: (event) => { events.push(event); } } };
};

describe('VoiceDictationSurfaceAdapter (the port bound to whatever draws)', () => {
  it('tells the host that the capture began', async () => {
    const { events, sink } = recorder();
    const adapter = new VoiceDictationSurfaceAdapter({ sink });

    await adapter.showListening();

    expect(events).toEqual([{ phase: 'listening' }]);
  });

  it('reports the level of the frame that is being captured', async () => {
    const { events, sink } = recorder();
    const adapter = new VoiceDictationSurfaceAdapter({ sink });

    await adapter.showWaveform(0.42);

    expect(events).toEqual([{ phase: 'waveform', energy: 0.42 }]);
  });

  it('shows the transcript and the result', async () => {
    const { events, sink } = recorder();
    const adapter = new VoiceDictationSurfaceAdapter({ sink });

    await adapter.showTranscript('olá mundo');
    await adapter.showResult('Transcript pasted into the focused field.');

    expect(events).toEqual([
      { phase: 'transcript', text: 'olá mundo' },
      { phase: 'result', summary: 'Transcript pasted into the focused field.' },
    ]);
  });

  it('does not take the dictation down when the drawing fails', async () => {
    const adapter = new VoiceDictationSurfaceAdapter({
      sink: {
        emit: () => {
          throw new Error('the island window is gone');
        },
      },
    });

    await expect(adapter.showListening()).resolves.toBeUndefined();
    expect(adapter.failed).toBe(1);
  });
});
