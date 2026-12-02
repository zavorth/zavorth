import { describe, it, expect, jest, beforeEach } from '@jest/globals';
import { EventEmitter } from 'node:events';
import { OpenAICompatibleAdapter } from '../../../../../src/domain/providers/infrastructure/adapters/OpenAICompatibleAdapter.js';
import { AnthropicAdapter } from '../../../../../src/domain/providers/infrastructure/adapters/AnthropicAdapter.js';
import { GeminiAdapter } from '../../../../../src/domain/providers/infrastructure/adapters/GeminiAdapter.js';
import { OllamaAdapter } from '../../../../../src/domain/providers/infrastructure/adapters/OllamaAdapter.js';
import { StdioAdapter, parseStdioResponse } from '../../../../../src/domain/providers/infrastructure/adapters/StdioAdapter.js';
import { CanonicalToolExtractionPipeline } from '../../../../../src/domain/providers/infrastructure/llm/emulation/CanonicalToolExtractionPipeline.js';
import type { AdapterConfig } from '../../../../../src/domain/providers/infrastructure/protocols/ProtocolAdapter.js';
import type { ToolDefinition } from '../../../../../src/domain/providers/domain/ports/ILanguageModelProvider.js';

jest.mock('../../../../../src/domain/security/SanitizedProviderFetch.js', () => ({
  sanitizedProviderFetch: jest.fn(),
}));

jest.mock('node:child_process', () => ({
  spawn: jest.fn(),
}));

import { sanitizedProviderFetch } from '../../../../../src/domain/security/SanitizedProviderFetch.js';
import { spawn } from 'node:child_process';

const mockFetch = sanitizedProviderFetch as unknown as jest.Mock;
const mockSpawn = spawn as unknown as jest.Mock;

const tools: ToolDefinition[] = [
  { name: 'read_file', description: 'Read a file', parameters: { type: 'object', properties: {} } },
];

const canonicalCall = { id: 'call_read', name: 'read_file', arguments: { path: 'package.json' } };

function adapterConfig(): AdapterConfig {
  return {
    providerId: 'test-provider',
    protocol: 'test_protocol',
    baseUrl: 'https://api.test',
    apiKey: 'test-key',
    defaultModel: 'test-model',
  };
}

function jsonResponse(payload: unknown): Response {
  return {
    ok: true,
    status: 200,
    json: async () => payload,
    text: async () => JSON.stringify(payload),
    headers: { get: () => null },
  } as unknown as Response;
}

function streamResponse(lines: string[]): Response {
  const encoder = new TextEncoder();
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const line of lines) {
        controller.enqueue(encoder.encode(line));
      }
      controller.close();
    },
  });
  return {
    ok: true,
    status: 200,
    body,
    json: async () => ({}),
    text: async () => '',
    headers: { get: () => null },
  } as unknown as Response;
}

function sseLines(events: unknown[]): string[] {
  return events.map((event) => `data: ${JSON.stringify(event)}\n`);
}

function ndjsonLines(events: unknown[]): string[] {
  return events.map((event) => `${JSON.stringify(event)}\n`);
}

async function collect<T>(events: AsyncIterable<T>): Promise<T[]> {
  const out: T[] = [];
  for await (const event of events) {
    out.push(event);
  }
  return out;
}

interface FakeStdout extends EventEmitter {
  [Symbol.asyncIterator](): AsyncIterableIterator<Buffer>;
}

function installFakeChild(stdoutText: string): void {
  const child = new EventEmitter() as EventEmitter & {
    stdout: FakeStdout;
    stderr: EventEmitter;
    stdin: { write: jest.Mock; end: jest.Mock };
    kill: jest.Mock;
  };
  const stdout = new EventEmitter() as unknown as FakeStdout;
  stdout[Symbol.asyncIterator] = async function* iterateStdout() {
    yield Buffer.from(stdoutText, 'utf-8');
  };
  child.stdout = stdout;
  child.stderr = new EventEmitter();
  child.stdin = { write: jest.fn(), end: jest.fn() };
  child.kill = jest.fn();
  setImmediate(() => {
    stdout.emit('data', Buffer.from(stdoutText, 'utf-8'));
    child.emit('close', 0);
  });
  mockSpawn.mockReturnValueOnce(child);
}

describe('Native tool-call parse delivery (F10)', () => {
  beforeEach(() => {
    mockFetch.mockReset();
    mockSpawn.mockReset();
  });

  describe('chat responses', () => {
    it('OpenAI-compatible adapter parses native tool_calls with JSON string arguments', async () => {
      mockFetch.mockResolvedValue(jsonResponse({
        choices: [{
          message: {
            content: '',
            tool_calls: [{
              id: 'call_read',
              type: 'function',
              function: { name: 'read_file', arguments: '{"path":"package.json"}' },
            }],
          },
          finish_reason: 'tool_calls',
        }],
      }));
      const adapter = new OpenAICompatibleAdapter();

      const response = await adapter.chat(adapterConfig(), [{ role: 'user', content: 'hi' }], tools);

      expect(response.toolCalls).toEqual([canonicalCall]);
      expect(response.finishReason).toBe('tool_calls');
    });

    it('OpenAI-compatible adapter keeps unparseable arguments as raw text instead of dropping the call', async () => {
      mockFetch.mockResolvedValue(jsonResponse({
        choices: [{
          message: {
            content: '',
            tool_calls: [{
              id: 'call_broken',
              type: 'function',
              function: { name: 'read_file', arguments: '{"path":' },
            }],
          },
          finish_reason: 'tool_calls',
        }],
      }));
      const adapter = new OpenAICompatibleAdapter();

      const response = await adapter.chat(adapterConfig(), [{ role: 'user', content: 'hi' }], tools);

      expect(response.toolCalls).toEqual([
        { id: 'call_broken', name: 'read_file', arguments: { raw: '{"path":' } },
      ]);
    });

    it('Anthropic adapter parses tool_use blocks into canonical calls and joins text blocks', async () => {
      mockFetch.mockResolvedValue(jsonResponse({
        content: [
          { type: 'text', text: 'Reading the manifest.' },
          { type: 'tool_use', id: 'toolu_read', name: 'read_file', input: { path: 'package.json' } },
        ],
        stop_reason: 'tool_use',
        usage: { input_tokens: 21, output_tokens: 9 },
      }));
      const adapter = new AnthropicAdapter();

      const response = await adapter.chat(adapterConfig(), [{ role: 'user', content: 'hi' }], tools);

      expect(response.content).toBe('Reading the manifest.');
      expect(response.toolCalls).toEqual([{ id: 'toolu_read', name: 'read_file', arguments: { path: 'package.json' } }]);
      expect(response.finishReason).toBe('tool_use');
      expect(response.tokens).toEqual({ input: 21, output: 9 });
    });

    it('Anthropic adapter surfaces the synthesized structured-output tool payload', async () => {
      mockFetch.mockResolvedValue(jsonResponse({
        content: [
          { type: 'tool_use', id: 'toolu_result', name: 'result', input: { answer: 42 } },
        ],
        stop_reason: 'tool_use',
      }));
      const adapter = new AnthropicAdapter();

      const response = await adapter.chat(adapterConfig(), [{ role: 'user', content: 'hi' }], tools, {
        constrainedDecoding: { enabled: true, jsonSchema: { type: 'object' }, schemaName: 'result' },
      });

      expect(response.toolCalls).toEqual([{ id: 'toolu_result', name: 'result', arguments: { answer: 42 } }]);
    });

    it('OpenAI-compatible constrained route keeps native tool calls on the parse path', async () => {
      mockFetch.mockResolvedValue(jsonResponse({
        choices: [{
          message: {
            content: '',
            tool_calls: [{
              id: 'call_read',
              type: 'function',
              function: { name: 'read_file', arguments: '{"path":"package.json"}' },
            }],
          },
          finish_reason: 'tool_calls',
        }],
      }));
      const adapter = new OpenAICompatibleAdapter();

      const response = await adapter.chat(adapterConfig(), [{ role: 'user', content: 'hi' }], tools, {
        constrainedDecoding: { enabled: true, forcedToolName: 'read_file' },
      });

      const requestBody = JSON.parse(
        String((mockFetch.mock.calls[0] as [string, { body?: unknown }])[1]?.body),
      ) as Record<string, unknown>;
      expect(requestBody.tool_choice).toEqual({ type: 'function', function: { name: 'read_file' } });
      expect(response.toolCalls).toEqual([canonicalCall]);
    });

    it('Gemini adapter parses functionCall parts with object args', async () => {
      mockFetch.mockResolvedValue(jsonResponse({
        candidates: [{
          content: {
            parts: [
              { text: 'Checking the manifest. ' },
              { functionCall: { name: 'read_file', args: { path: 'package.json' } } },
            ],
          },
          finishReason: 'STOP',
        }],
      }));
      const adapter = new GeminiAdapter();

      const response = await adapter.chat(adapterConfig(), [{ role: 'user', content: 'hi' }], tools);

      expect(response.toolCalls).toEqual([{ id: 'call_0', name: 'read_file', arguments: { path: 'package.json' } }]);
      expect(response.content).toBe('Checking the manifest. ');
    });

    it('Ollama adapter parses message.tool_calls with object arguments', async () => {
      mockFetch.mockResolvedValue(jsonResponse({
        message: {
          content: '',
          tool_calls: [{ function: { name: 'read_file', arguments: { path: 'package.json' } } }],
        },
        done: true,
        prompt_eval_count: 9,
        eval_count: 4,
      }));
      const adapter = new OllamaAdapter();

      const response = await adapter.chat(adapterConfig(), [{ role: 'user', content: 'hi' }], tools);

      expect(response.toolCalls).toEqual([{ id: 'call_0', name: 'read_file', arguments: { path: 'package.json' } }]);
    });

    it('Stdio adapter parses OpenAI-style tool_calls from the bridge stdout payload', async () => {
      installFakeChild(JSON.stringify({
        choices: [{
          message: {
            content: 'ok',
            tool_calls: [{
              id: 'call_read',
              type: 'function',
              function: { name: 'read_file', arguments: '{"path":"package.json"}' },
            }],
          },
          finish_reason: 'tool_calls',
        }],
      }));
      const adapter = new StdioAdapter();

      const response = await adapter.chat(adapterConfig(), [{ role: 'user', content: 'hi' }], tools);

      expect(response.toolCalls).toEqual([canonicalCall]);
    });

    it('parseStdioResponse reads top-level and message-shaped tool_calls without breaking plain text', () => {
      expect(parseStdioResponse(JSON.stringify({ message: { content: 'hi', tool_calls: [{ function: { name: 'read_file', arguments: {} } }] } })).toolCalls)
        .toEqual([{ id: 'call_0', name: 'read_file', arguments: {} }]);
      expect(parseStdioResponse('just text').toolCalls).toEqual([]);
      expect(parseStdioResponse('').toolCalls).toEqual([]);
    });
  });

  describe('stream responses', () => {
    it('OpenAI-compatible stream reassembles fragmented tool_calls into the done response', async () => {
      mockFetch.mockResolvedValue(streamResponse(sseLines([
        { choices: [{ delta: { tool_calls: [{ index: 0, id: 'call_read', function: { name: 'read_file', arguments: '' } }] }, finish_reason: null }] },
        { choices: [{ delta: { tool_calls: [{ index: 0, function: { arguments: '{"path":' } }] }, finish_reason: null }] },
        { choices: [{ delta: { tool_calls: [{ index: 0, function: { arguments: '"package.json"}' } }] }, finish_reason: 'tool_calls' }] },
        '[DONE]',
      ])));
      const adapter = new OpenAICompatibleAdapter();

      const events = await collect(adapter.streamChat(adapterConfig(), [{ role: 'user', content: 'hi' }], tools));

      expect(events.some((event) => event.type === 'tool_call_delta')).toBe(true);
      const done = events[events.length - 1];
      expect(done.response?.toolCalls).toEqual([canonicalCall]);
      expect(done.response?.finishReason).toBe('tool_calls');
    });

    it('Anthropic stream assembles tool_use blocks from SSE deltas and reports stop_reason/tokens', async () => {
      mockFetch.mockResolvedValue(streamResponse(sseLines([
        { type: 'message_start', message: { usage: { input_tokens: 12 } } },
        { type: 'content_block_start', index: 1, content_block: { type: 'tool_use', id: 'toolu_read', name: 'read_file' } },
        { type: 'content_block_delta', delta: { type: 'input_json_delta', partial_json: '{"path":' } },
        { type: 'content_block_delta', delta: { type: 'input_json_delta', partial_json: '"package.json"}' } },
        { type: 'message_delta', delta: { stop_reason: 'tool_use' }, usage: { output_tokens: 5 } },
      ])));
      const adapter = new AnthropicAdapter();

      const events = await collect(adapter.streamChat(adapterConfig(), [{ role: 'user', content: 'hi' }], tools));

      expect(events.some((event) => event.type === 'tool_call_delta')).toBe(true);
      const done = events[events.length - 1];
      expect(done.response?.toolCalls).toEqual([{ id: 'toolu_read', name: 'read_file', arguments: { path: 'package.json' } }]);
      expect(done.response?.finishReason).toBe('tool_use');
      expect(done.response?.tokens).toEqual({ input: 12, output: 5 });
    });

    it('Ollama stream collects message.tool_calls from chunks into the done response', async () => {
      mockFetch.mockResolvedValue(streamResponse(ndjsonLines([
        { message: { role: 'assistant', content: '' }, done: false },
        { message: { role: 'assistant', content: '', tool_calls: [{ function: { name: 'read_file', arguments: { path: 'package.json' } } }] }, done: false },
        { message: { role: 'assistant', content: '' }, done: true, prompt_eval_count: 9, eval_count: 4 },
      ])));
      const adapter = new OllamaAdapter();

      const events = await collect(adapter.streamChat(adapterConfig(), [{ role: 'user', content: 'hi' }], tools));

      expect(events.some((event) => event.type === 'tool_call_delta')).toBe(true);
      const done = events[events.length - 1];
      expect(done.response?.toolCalls).toEqual([{ id: 'call_0', name: 'read_file', arguments: { path: 'package.json' } }]);
      expect(done.response?.tokens).toEqual({ input: 9, output: 4 });
    });

    it('Gemini stream surfaces functionCall parts through the delegated done response', async () => {
      mockFetch.mockResolvedValue(jsonResponse({
        candidates: [{
          content: { parts: [{ functionCall: { name: 'read_file', args: { path: 'package.json' } } }] },
          finishReason: 'STOP',
        }],
      }));
      const adapter = new GeminiAdapter();

      const events = await collect(adapter.streamChat(adapterConfig(), [{ role: 'user', content: 'hi' }], tools));

      const done = events[events.length - 1];
      expect(done.response?.toolCalls).toEqual([{ id: 'call_0', name: 'read_file', arguments: { path: 'package.json' } }]);
    });

    it('Stdio stream parses the accumulated stdout payload for tool_calls', async () => {
      installFakeChild(JSON.stringify({
        choices: [{
          message: {
            content: '',
            tool_calls: [{ id: 'call_read', type: 'function', function: { name: 'read_file', arguments: '{"path":"package.json"}' } }],
          },
          finish_reason: 'tool_calls',
        }],
      }));
      const adapter = new StdioAdapter();

      const events = await collect(adapter.streamChat(adapterConfig(), [{ role: 'user', content: 'hi' }], tools));

      const done = events[events.length - 1];
      expect(done.response?.toolCalls).toEqual([canonicalCall]);
    });
  });

  describe('native vs emulated golden', () => {
    it('the native parse and the emulated extraction pipeline agree on the canonical call', async () => {
      mockFetch.mockResolvedValue(jsonResponse({
        choices: [{
          message: {
            content: '',
            tool_calls: [{
              id: 'call_read',
              type: 'function',
              function: { name: 'read_file', arguments: '{"path":"package.json"}' },
            }],
          },
          finish_reason: 'tool_calls',
        }],
      }));
      const adapter = new OpenAICompatibleAdapter();
      const native = await adapter.chat(adapterConfig(), [{ role: 'user', content: 'hi' }], tools);

      const pipeline = new CanonicalToolExtractionPipeline();
      const emulated = pipeline.extract(
        '<tool_call><name>read_file</name><parameters>{"path":"package.json"}</parameters></tool_call>',
        { offeredTools: ['read_file'] },
      );

      expect(emulated.hasToolCalls).toBe(true);
      expect(native.toolCalls).toHaveLength(1);
      expect(native.toolCalls[0]?.name).toBe(emulated.toolCalls[0]?.name);
      expect(native.toolCalls[0]?.arguments).toEqual(emulated.toolCalls[0]?.parameters);
    });
  });
});
