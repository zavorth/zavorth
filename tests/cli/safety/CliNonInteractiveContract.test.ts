import { describe, it, expect } from '@jest/globals';
import { handleZavorthChatChannelCommand } from '../../../src/presentation/cli/chat/ZavorthChatChannelCommand.js';
import type { CliWriter } from '../../../src/presentation/cli/ZavorthCliContract.js';

describe('CLI Non-Interactive Contract (--no-tty forcing --json)', () => {
  it('forces JSON output and terminates cleanly when --no-tty flag is active without args', async () => {
    let capturedText = '';
    const mockWriter: CliWriter = {
      line: (text: string) => {
        capturedText += text;
      },
      error: () => {},
    };

    const result = await handleZavorthChatChannelCommand({
      rawInput: 'chat --no-tty',
      commandName: 'chat',
      args: [],
      flags: {
        command: 'chat',
        repl: false,
        json: false, // Explicitly false, should be overridden by no-tty
        live: false,
        userId: 'script-runner',
        platform: 'telegram',
        chatId: 'script-chat',
        sessionId: 'script_session_1',
        workspaceHint: null,
        commandText: null,
        headless: false,
        approvalMode: null,
        ...({ 'no-tty': true }),
      },
      writer: mockWriter,
      resolveRuntime: async () => ({} as never),
    });

    expect(result.ok).toBe(true);
    expect(result.handled).toBe(true);

    // Must produce parseable JSON
    const parsed = JSON.parse(capturedText);
    expect(parsed.sessionId).toBe('script_session_1');
    expect(parsed.status).toBe('ready');
  });

  it('serializes prompt turn directly into JSON when --no-tty is provided with a prompt', async () => {
    let capturedText = '';
    const mockWriter: CliWriter = {
      line: (text: string) => {
        capturedText += text;
      },
      error: () => {},
    };

    const result = await handleZavorthChatChannelCommand({
      rawInput: 'chat "run health check" --no-tty',
      commandName: 'chat',
      args: ['run', 'health', 'check'],
      flags: {
        command: 'chat',
        repl: false,
        json: false,
        live: false,
        userId: 'script-runner',
        platform: 'telegram',
        chatId: 'script-chat',
        sessionId: 'script_session_2',
        workspaceHint: null,
        commandText: null,
        headless: false,
        approvalMode: null,
        ...({ 'no-tty': true }),
      },
      writer: mockWriter,
      resolveRuntime: async () => ({} as never),
    });

    expect(result.handled).toBe(true);
    const parsed = JSON.parse(capturedText);
    expect(parsed.sessionId).toBe('script_session_2');
    expect(typeof parsed.status).toBe('string');
  });
});
