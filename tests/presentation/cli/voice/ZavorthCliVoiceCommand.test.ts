import { describe, it, expect, beforeEach, jest } from '@jest/globals';
import { handleZavorthCliVoiceCommand } from '../../../../src/presentation/cli/ZavorthCliVoiceCommand.js';
import type { CliWriter, ZavorthCliRuntime, ZavorthCliFlags } from '../../../../src/presentation/cli/ZavorthCliContract.js';
import { getLocalVoiceTTS } from '../../../../src/domain/channels/voice/LocalVoiceTTS.js';

describe('handleZavorthCliVoiceCommand', () => {
  let writerLines: string[];
  let writer: CliWriter;
  let mockRuntime: ZavorthCliRuntime;
  const flags: ZavorthCliFlags = {
    flags: {},
    unknown: [],
    profile: null,
    sessionId: 'test-session',
    json: false,
    repl: false,
    subagentsLimit: null,
  };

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
    mockRuntime = {} as unknown as ZavorthCliRuntime;
  });

  it('returns null for non-voice commands', async () => {
    const result = await handleZavorthCliVoiceCommand({
      runtime: mockRuntime,
      effectiveFlags: flags,
      commandName: 'compile',
      args: '',
      writer,
    });
    expect(result).toBeNull();
  });

  it('returns status report on "voice status"', async () => {
    const result = await handleZavorthCliVoiceCommand({
      runtime: mockRuntime,
      effectiveFlags: flags,
      commandName: 'voice',
      args: 'status',
      writer,
    });
    expect(result).not.toBeNull();
    expect(result?.ok).toBe(true);
    expect(writerLines.join('\n')).toContain('Voice Pipeline Status');
  });

  it('halts speech on "voice stop"', async () => {
    const tts = getLocalVoiceTTS();
    const stopSpy = jest.spyOn(tts, 'stop');

    const result = await handleZavorthCliVoiceCommand({
      runtime: mockRuntime,
      effectiveFlags: flags,
      commandName: 'voice',
      args: 'stop',
      writer,
    });

    expect(result?.ok).toBe(true);
    expect(stopSpy).toHaveBeenCalled();
    expect(writerLines.join('\n')).toContain('playback stopped');
  });

  it('handles "voice read" missing text with clean usage error', async () => {
    const result = await handleZavorthCliVoiceCommand({
      runtime: mockRuntime,
      effectiveFlags: flags,
      commandName: 'voice',
      args: 'read',
      writer,
    });

    expect(result?.ok).toBe(false);
    expect(result?.error).toBe('No text provided.');
    expect(writerLines.join('\n')).toContain('Usage: zavorth voice read <text>');
  });
});
