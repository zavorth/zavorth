/**
 * MockLlmProvider unit tests — validates the offline test harness itself:
 * deterministic matching, once-consumption, error propagation, journaling,
 * YAML fixture loading, and streaming replay. Zero network, zero cost.
 */

import { beforeEach, describe, expect, it } from '@jest/globals';
import path from 'node:path';
import { MockLlmProvider, type LlmFixture } from '../MockLlmProvider.js';
import { loadLlmFixturesFromFile } from '../FixtureLoader.js';
import { createZavorthHarness } from '../index.js';

function userMessage(text: string): { role: 'user'; content: string } {
  return { role: 'user', content: text };
}

function assistantMessage(text: string): { role: 'assistant'; content: string } {
  return { role: 'assistant', content: text };
}

describe('MockLlmProvider', () => {
  let provider: MockLlmProvider;

  beforeEach(() => {
    provider = new MockLlmProvider();
  });

  describe('declarative matching', () => {
    it('returns fixture content for a substring match on the last user message', async () => {
      provider.addFixture({
        match: { message: 'execute script' },
        response: { content: 'Script executed.' },
      });

      const response = await provider.chat([
        userMessage('please execute script now'),
      ]);

      expect(response.content).toBe('Script executed.');
      expect(response.finishReason).toBe('stop');
      expect(response.toolCalls).toEqual([]);
    });

    it('matches on the LAST user message, not earlier ones', async () => {
      provider.addFixture({
        match: { message: 'follow up' },
        response: { content: 'followed up.' },
      });

      const response = await provider.chat([
        userMessage('first message'),
        assistantMessage('done'),
        userMessage('now follow up'),
      ]);

      expect(response.content).toBe('followed up.');
    });

    it('matches by RegExp against the last user message', async () => {
      provider.addFixture({
        match: { message: /^deploy (staging|prod)$/i },
        response: { content: 'deploying.' },
      });

      const response = await provider.chat([userMessage('Deploy PROD')]);
      expect(response.content).toBe('deploying.');
    });

    it('only matches when every declared tool name is available', async () => {
      provider.addFixture({
        match: { message: 'run it', toolNames: ['shell_exec', 'fs_write'] },
        response: { content: 'running with both tools.' },
      });

      const onlyShell = {
        name: 'shell_exec',
        description: 'shell',
        parameters: { type: 'object' as const, properties: {}, required: [] },
      };
      const shellAndWrite = [
        onlyShell,
        {
          name: 'fs_write',
          description: 'write',
          parameters: { type: 'object' as const, properties: {}, required: [] },
        },
      ];

      await expect(provider.chat([userMessage('run it')], [onlyShell]))
        .rejects.toThrow('no fixture matched');

      const response = await provider.chat([userMessage('run it')], shellAndWrite);
      expect(response.content).toBe('running with both tools.');
    });

    it('first matching fixture wins (declarative priority)', async () => {
      provider.addFixture({
        match: { message: 'deploy' },
        response: { content: 'first.' },
      });
      provider.addFixture({
        match: { message: 'deploy' },
        response: { content: 'second.' },
      });

      const response = await provider.chat([userMessage('deploy')]);
      expect(response.content).toBe('first.');
    });

    it('matches options.modelName when declared', async () => {
      provider.addFixture({
        match: { modelId: 'local-llama' },
        response: { content: 'from llama.' },
      });

      await expect(provider.chat([userMessage('hi')], undefined, { modelName: 'gpt-4o' }))
        .rejects.toThrow('no fixture matched');

      const response = await provider.chat([userMessage('hi')], undefined, { modelName: 'local-llama' });
      expect(response.content).toBe('from llama.');
    });
  });

  describe('fixture lifecycle', () => {
    it('consumes an `once` fixture after the first match', async () => {
      provider.addFixture({
        match: { message: 'tick' },
        response: { content: 'first tick.' },
        once: true,
      });
      provider.addFixture({
        match: { message: 'tick' },
        response: { content: 'fallback tick.' },
      });

      const first = await provider.chat([userMessage('tick')]);
      const second = await provider.chat([userMessage('tick')]);

      expect(first.content).toBe('first tick.');
      expect(second.content).toBe('fallback tick.');
      expect(provider.requestCount).toBe(2);
    });

    it('propagates fixture errors with the declared code', async () => {
      provider.addFixture({
        match: { message: 'boom' },
        response: { error: { code: 429, message: 'rate limited' } },
      });

      await expect(provider.chat([userMessage('boom')]))
        .rejects.toMatchObject({ code: 429, message: 'rate limited' });
    });

    it('throws a descriptive error when no fixture matches', async () => {
      provider.addFixture({
        match: { message: 'known prompt' },
        response: { content: 'ok' },
      });

      await expect(provider.chat([userMessage('tell me a joke')]))
        .rejects.toThrow('no fixture matched for last user message "tell me a joke"');
    });

    it('reset clears fixtures and journal', async () => {
      provider.addFixture({
        match: { message: 'hi' },
        response: { content: 'hello.' },
      });
      await provider.chat([userMessage('hi')]);
      provider.reset();

      expect(provider.requestCount).toBe(0);
      await expect(provider.chat([userMessage('hi')]))
        .rejects.toThrow('no fixture matched');
    });
  });

  describe('journal', () => {
    it('records messages, tools and response for every chat call', async () => {
      const tools = [{
        name: 'shell_exec',
        description: 'shell',
        parameters: { type: 'object' as const, properties: {}, required: [] },
      }];
      provider.addFixture({
        match: { message: 'run' },
        response: {
          content: null,
          toolCalls: [{ id: 'tc_1', name: 'shell_exec', arguments: { command: 'ls' } }],
          finishReason: 'tool_calls',
          tokens: { input: 10, output: 5 },
        },
      });

      await provider.chat([userMessage('run')], tools);

      expect(provider.journal).toHaveLength(1);
      const entry = provider.journal[0];
      expect(entry.messages).toEqual([userMessage('run')]);
      expect(entry.tools).toEqual(tools);
      expect(entry.response.toolCalls[0]).toEqual({
        id: 'tc_1',
        name: 'shell_exec',
        arguments: { command: 'ls' },
      });
      expect(entry.response.finishReason).toBe('tool_calls');
      expect(entry.response.tokens).toEqual({ input: 10, output: 5 });
    });
  });

  describe('streamChat', () => {
    it('replays content deterministically as start → delta → done', async () => {
      provider.addFixture({
        match: { message: 'stream me' },
        response: { content: 'streamed content.' },
      });

      const events: Array<{ type: string; delta?: string }> = [];
      for await (const event of provider.streamChat([userMessage('stream me')])) {
        events.push({ type: event.type, delta: event.delta });
      }

      expect(events[0]).toEqual({ type: 'start' });
      expect(events[1]).toEqual({ type: 'delta', delta: 'streamed content.' });
      expect(events[events.length - 1]?.type).toBe('done');
    });

    it('emits tool_call_delta events for tool call fixtures', async () => {
      provider.addFixture({
        match: { message: 'call a tool' },
        response: {
          content: null,
          toolCalls: [{ id: 'tc_s1', name: 'search', arguments: { query: 'test' } }],
        },
      });

      const toolEvents: Array<Record<string, unknown>> = [];
      for await (const event of provider.streamChat([userMessage('call a tool')])) {
        if (event.type === 'tool_call_delta' && event.toolCallDelta) {
          toolEvents.push({ name: event.toolCallDelta.name, arguments: event.toolCallDelta.arguments });
        }
      }

      expect(toolEvents).toEqual([{ name: 'search', arguments: '{"query":"test"}' }]);
    });
  });
});

describe('FixtureLoader', () => {
  const fixturePath = path.resolve(
    __dirname,
    '..',
    'fixtures',
    'ace-1.3-goal-approval.yaml',
  );

  it('loads the golden YAML fixture with typed tool calls', () => {
    const fixtures = loadLlmFixturesFromFile(fixturePath);

    expect(fixtures).toHaveLength(2);
    expect(fixtures[0]?.match.message).toBe('execute script');
    expect(fixtures[0]?.match.toolNames).toEqual(['shell_exec']);
    expect(fixtures[0]?.once).toBe(true);
    expect(fixtures[0]?.response.toolCalls?.[0]?.arguments).toEqual({ command: 'rm -rf /tmp/old' });
    expect(fixtures[1]?.response.content).toBe('Script executed successfully.');
  });

  it('loaded fixtures drive the provider end-to-end', async () => {
    const fixtures: LlmFixture[] = loadLlmFixturesFromFile(fixturePath);
    const provider = new MockLlmProvider().addFixtures(fixtures);

    const first = await provider.chat([userMessage('please execute script now')], [
      {
        name: 'shell_exec',
        description: 'shell',
        parameters: { type: 'object' as const, properties: {}, required: [] },
      },
    ]);
    expect(first.toolCalls[0]?.name).toBe('shell_exec');
    expect(first.toolCalls[0]?.arguments).toEqual({ command: 'rm -rf /tmp/old' });

    const second = await provider.chat([userMessage('approved, continue')]);
    expect(second.content).toBe('Script executed successfully.');
  });
});

describe('createZavorthHarness', () => {
  it('creates a harness with fixtures loaded from a YAML file', () => {
    const fixturePath = path.resolve(__dirname, '..', 'fixtures', 'ace-1.3-goal-approval.yaml');
    const harness = createZavorthHarness({ fixtureFiles: [fixturePath] });

    expect(harness.llm.requestCount).toBe(0);
    expect(harness.llm.name).toBe('mock-llm');
  });

  it('reset restores the initial fixture set after journal consumption', async () => {
    const fixturePath = path.resolve(__dirname, '..', 'fixtures', 'ace-1.3-goal-approval.yaml');
    const harness = createZavorthHarness({ fixtureFiles: [fixturePath] });

    const tools = [{
      name: 'shell_exec',
      description: 'shell',
      parameters: { type: 'object' as const, properties: {}, required: [] },
    }];
    const first = await harness.llm.chat([userMessage('execute script now')], tools);
    expect(first.toolCalls[0]?.name).toBe('shell_exec');
    expect(harness.llm.requestCount).toBe(1);

    harness.reset();
    expect(harness.llm.requestCount).toBe(0);

    const restored = await harness.llm.chat([userMessage('please execute script now')], tools);
    expect(restored.toolCalls[0]?.name).toBe('shell_exec');
    expect(harness.llm.requestCount).toBe(1);
  });
});
