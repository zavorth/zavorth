import { describe, it, expect, afterEach } from '@jest/globals';
import { CliPtyTestHarness } from './CliPtyTestHarness.js';
import { handleZavorthChatChannelCommand } from '../../../src/presentation/cli/chat/ZavorthChatChannelCommand.js';

describe('CLI PTY Lane (Chat & Diagnostic SurfaceResponse)', () => {
  let harness: CliPtyTestHarness | null = null;

  afterEach(() => {
    if (harness) {
      harness.teardown();
      harness = null;
    }
  });

  it('executes a chat turn through the fake backend without raw ANSI flakiness', async () => {
    harness = new CliPtyTestHarness();
    const sessionId = 'pty_test_session_1';

    const result = await harness.sendTurn(sessionId, 'ping');
    expect(result.cleanText).toContain('pong from mock engine');
    expect(result.surfaceResponse).not.toBeNull();
    expect(result.surfaceResponse?.title).toBe('Pty Mock Ping');
    expect(result.surfaceResponse?.tone).toBe('success');
  });

  it('runs zavorth chat in single-turn mode through command entrypoint', async () => {
    harness = new CliPtyTestHarness();
    const writer = harness.getWriter();

    const executionResult = await handleZavorthChatChannelCommand({
      rawInput: 'chat ping',
      commandName: 'chat',
      args: ['ping'],
      flags: {
        command: 'chat',
        repl: false,
        json: false,
        live: false,
        userId: 'test-user',
        platform: 'telegram',
        chatId: 'test-chat',
        sessionId: 'pty_chat_2',
        workspaceHint: null,
        commandText: null,
        headless: false,
        approvalMode: null,
      },
      writer,
      resolveRuntime: async () => ({} as never),
    });

    expect(executionResult.ok).toBe(true);
    expect(executionResult.handled).toBe(true);
    const cleanOutput = harness.getCleanOutput();
    expect(cleanOutput).toContain('pong from mock engine');
  });

  it('runs zavorth chat in json output mode with structured payload', async () => {
    harness = new CliPtyTestHarness();
    const writer = harness.getWriter();

    const executionResult = await handleZavorthChatChannelCommand({
      rawInput: 'chat "hello structured" --json',
      commandName: 'chat',
      args: ['hello', 'structured'],
      flags: {
        command: 'chat',
        repl: false,
        json: true,
        live: false,
        userId: 'test-user',
        platform: 'telegram',
        chatId: 'test-chat',
        sessionId: 'pty_chat_json_3',
        workspaceHint: null,
        commandText: null,
        headless: false,
        approvalMode: null,
      },
      writer,
      resolveRuntime: async () => ({} as never),
    });

    expect(executionResult.ok).toBe(true);
    const cleanOutput = harness.getCleanOutput();
    const parsed = JSON.parse(cleanOutput);
    expect(parsed.sessionId).toBe('pty_chat_json_3');
    expect(parsed.status).toBe('success');
    expect(parsed.handled).toBe(true);
    expect(parsed.text).toContain('Echo: hello structured');
    expect(parsed.surfaceResponse).not.toBeNull();
  });
});
