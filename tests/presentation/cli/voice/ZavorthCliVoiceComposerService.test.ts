import { describe, it, expect, beforeEach, afterEach, jest } from '@jest/globals';
import { ZavorthCliVoiceComposerService } from '../../../../src/presentation/cli/voice/ZavorthCliVoiceComposerService.js';
import type { LocalVoiceDictation } from '../../../../src/domain/channels/voice/LocalVoiceDictation.js';

describe('ZavorthCliVoiceComposerService', () => {
  let mockDictation: jest.Mocked<LocalVoiceDictation>;
  let service: ZavorthCliVoiceComposerService;

  beforeEach(() => {
    mockDictation = {
      startContinuousMicrophoneRecord: jest.fn().mockImplementation(async (callback: (text: string) => void) => {
        callback('hello from voice dictation');
      }),
      stopRecording: jest.fn(),
      transcribeBuffer: jest.fn(),
    } as unknown as jest.Mocked<LocalVoiceDictation>;

    service = new ZavorthCliVoiceComposerService({
      dictation: mockDictation,
    });
  });

  afterEach(() => {
    service.cancel();
  });

  it('initializes in idle state with zero volume', () => {
    expect(service.getStatus()).toBe('idle');
    expect(service.isRecording()).toBe(false);
    expect(service.getCurrentVolume()).toBe(0);
  });

  it('renders green ANSI reactive waveform spectrum', () => {
    const waveformLow = service.renderAnsiWaveform(0.1);
    const waveformHigh = service.renderAnsiWaveform(0.9);

    expect(waveformLow).toContain('\u001b[38;2;34;197;94m');
    expect(waveformHigh).toContain('\u001b[38;2;34;197;94m');
    expect(waveformHigh).toContain('█');
  });

  it('transitions to recording on startRecording and notifies subscribers', async () => {
    const states: string[] = [];
    service.subscribe((state) => {
      states.push(state.status);
    });

    await service.startRecording();
    expect(service.getStatus()).toBe('recording');
    expect(service.isRecording()).toBe(true);

    const committed = await service.stopAndCommit();
    expect(committed).toBe('hello from voice dictation');
    expect(service.getStatus()).toBe('idle');
    expect(mockDictation.stopRecording).toHaveBeenCalled();
  });

  it('cancels recording safely without committing text', async () => {
    await service.startRecording();
    expect(service.isRecording()).toBe(true);

    service.cancel();
    expect(service.getStatus()).toBe('idle');
    expect(mockDictation.stopRecording).toHaveBeenCalled();
  });
});
