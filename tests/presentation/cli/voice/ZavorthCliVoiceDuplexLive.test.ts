import { describe, it, expect, beforeEach, jest } from '@jest/globals';
import { runZavorthCliVoiceDuplexLive } from '../../../../src/presentation/cli/voice/ZavorthCliVoiceDuplexLive.js';
import type { CliWriter } from '../../../../src/presentation/cli/ZavorthCliContract.js';
import type { VoiceRealtimeDuplexSessionService, VoiceDuplexSessionSnapshot } from '../../../../src/domain/channels/voice/VoiceRealtimeDuplexSession.js';
import type { LocalVoiceTTS } from '../../../../src/domain/channels/voice/LocalVoiceTTS.js';
import type { ZavorthCliVoiceComposerService } from '../../../../src/presentation/cli/voice/ZavorthCliVoiceComposerService.js';

describe('runZavorthCliVoiceDuplexLive', () => {
  let writerLines: string[];
  let writer: CliWriter;
  let mockDuplexService: jest.Mocked<VoiceRealtimeDuplexSessionService>;
  let mockTts: jest.Mocked<LocalVoiceTTS>;
  let mockComposer: jest.Mocked<ZavorthCliVoiceComposerService>;

  beforeEach(() => {
    writerLines = [];
    writer = {
      line: jest.fn((str?: string) => {
        if (str !== undefined) writerLines.push(str);
      }),
      write: jest.fn((str: string) => {
        writerLines.push(str);
      }),
      clear: jest.fn(),
      table: jest.fn(),
    };

    mockDuplexService = {
      start: jest.fn().mockReturnValue({
        sessionId: 'test-duplex-session-123',
        phase: 'listening',
        surface: 'cli-live',
        turnCount: 0,
        ttsEnabled: true,
      } as unknown as VoiceDuplexSessionSnapshot),
      bargeIn: jest.fn(),
      end: jest.fn(),
    } as unknown as jest.Mocked<VoiceRealtimeDuplexSessionService>;

    mockTts = {
      speak: jest.fn().mockResolvedValue(undefined as never),
      stop: jest.fn(),
      isSpeaking: jest.fn().mockReturnValue(false),
      isAvailable: jest.fn().mockReturnValue(true),
    } as unknown as jest.Mocked<LocalVoiceTTS>;

    mockComposer = {
      cancel: jest.fn(),
      renderAnsiWaveform: jest.fn().mockReturnValue('|||||||'),
    } as unknown as jest.Mocked<ZavorthCliVoiceComposerService>;
  });

  it('initializes duplex session with cli-live surface and starts listening', async () => {
    // In automated non-TTY environment, runZavorthCliVoiceDuplexLive initializes and exits cleanly
    const promise = runZavorthCliVoiceDuplexLive({
      writer,
      duplexService: mockDuplexService,
      tts: mockTts,
      composerService: mockComposer,
    });

    // In a test environment without TTY stdin loop, verify it initializes properly
    expect(mockDuplexService.start).toHaveBeenCalledWith(
      expect.objectContaining({
        surface: 'cli-live',
      }),
    );
    expect(writerLines.join('\n')).toContain('ZAVORTH LIVE CONVERSATIONAL MODE');
  });
});
