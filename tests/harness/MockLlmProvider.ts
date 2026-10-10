/**
 * MockLlmProvider — deterministic offline LLM provider for tests.
 *
 * Implements the canonical `ILlmProvider` interface with declarative
 * fixtures matched against the last user message (substring or RegExp),
 * available tool names, and optional model id. Every call is journaled
 * for assertions. Zero network, zero cost, millisecond latency.
 */

import type {
  ChatMessage,
  ILlmProvider,
  LlmResponse,
  LlmStreamEvent,
  ProviderChatOptions,
  ToolDefinition,
} from '../../src/domain/providers/domain/ports/ILanguageModelProvider.js';

export interface LlmFixtureMatch {
  /** Substring or RegExp tested against the LAST user message content. */
  message?: string | RegExp;
  /** Every listed tool name must be present in the available tools. */
  toolNames?: string[];
  /** Matches `options.modelName` when declared. */
  modelId?: string;
}

export interface LlmFixtureResponse {
  content?: string | null;
  toolCalls?: Array<{ id: string; name: string; arguments: Record<string, unknown> }>;
  finishReason?: string;
  tokens?: { input: number; output: number; cacheRead?: number; cacheWrite?: number };
  /** When present, the provider throws an Error carrying this code. */
  error?: { code: number; message: string };
}

export interface LlmFixture {
  match: LlmFixtureMatch;
  response: LlmFixtureResponse;
  /** Consume and remove this fixture after the first successful match. */
  once?: boolean;
}

export interface MockLlmJournalEntry {
  messages: ChatMessage[];
  tools: ToolDefinition[] | undefined;
  response: LlmResponse;
}

export class MockLlmProvider implements ILlmProvider {
  readonly name = 'mock-llm';

  private fixtures: LlmFixture[] = [];

  /** Append-only journal of every chat() invocation, for assertions. */
  readonly journal: MockLlmJournalEntry[] = [];

  addFixture(fixture: LlmFixture): this {
    this.fixtures.push(fixture);
    return this;
  }

  addFixtures(fixtures: readonly LlmFixture[]): this {
    for (const fixture of fixtures) {
      this.fixtures.push(fixture);
    }
    return this;
  }

  /** Drop all fixtures and journal entries (fresh state per test). */
  reset(): void {
    this.fixtures.length = 0;
    this.journal.length = 0;
  }

  get requestCount(): number {
    return this.journal.length;
  }

  async chat(
    messages: ChatMessage[],
    tools?: ToolDefinition[],
    options?: ProviderChatOptions,
  ): Promise<LlmResponse> {
    const fixtureIndex = this.fixtures.findIndex((fixture) =>
      this.matches(fixture, messages, tools, options),
    );
    if (fixtureIndex === -1) {
      const lastUser = this.lastUserText(messages);
      throw new Error(
        `MockLlmProvider: no fixture matched for last user message "${lastUser}"` +
          (options?.modelName ? ` (modelName: ${options.modelName})` : ''),
      );
    }

    const fixture = this.fixtures[fixtureIndex];
    if (fixture.once) {
      this.fixtures.splice(fixtureIndex, 1);
    }

    if (fixture.response.error) {
      const error = new Error(fixture.response.error.message) as Error & { code?: number };
      error.code = fixture.response.error.code;
      throw error;
    }

    const toolCalls = (fixture.response.toolCalls ?? []).map((call) => ({ ...call }));
    const response: LlmResponse = {
      content: fixture.response.content ?? null,
      toolCalls,
      finishReason: fixture.response.finishReason ?? (toolCalls.length > 0 ? 'tool_calls' : 'stop'),
      tokens: fixture.response.tokens ?? { input: 0, output: 0 },
    };

    this.journal.push({ messages: [...messages], tools, response });
    return response;
  }

  /**
   * Deterministic streaming: replays the matched fixture content as
   * start -> delta(s) -> tool_call_delta(s) -> done, with no randomness.
   */
  async *streamChat(
    messages: ChatMessage[],
    tools?: ToolDefinition[],
    options?: ProviderChatOptions,
  ): AsyncGenerator<LlmStreamEvent, void, undefined> {
    const response = await this.chat(messages, tools, options);
    yield { type: 'start' } satisfies LlmStreamEvent;

    if (response.content) {
      yield { type: 'delta', delta: response.content, accumulated: response.content } satisfies LlmStreamEvent;
    }
    for (const call of response.toolCalls) {
      yield {
        type: 'tool_call_delta',
        toolCallDelta: {
          index: 0,
          id: call.id,
          name: call.name,
          arguments: JSON.stringify(call.arguments),
        },
      } satisfies LlmStreamEvent;
    }

    yield { type: 'done', response, done: true } satisfies LlmStreamEvent;
  }

  private matches(
    fixture: LlmFixture,
    messages: ChatMessage[],
    tools: ToolDefinition[] | undefined,
    options: ProviderChatOptions | undefined,
  ): boolean {
    if (fixture.match.modelId !== undefined && fixture.match.modelId !== options?.modelName) {
      return false;
    }
    if (fixture.match.toolNames !== undefined) {
      const available = (tools ?? []).map((tool) => tool.name);
      const allPresent = fixture.match.toolNames.every((name) => available.includes(name));
      if (!allPresent) return false;
    }
    if (fixture.match.message !== undefined) {
      const text = this.lastUserText(messages);
      if (typeof fixture.match.message === 'string') {
        if (!text.includes(fixture.match.message)) return false;
      } else if (!fixture.match.message.test(text)) {
        return false;
      }
    }
    return true;
  }

  private lastUserText(messages: ChatMessage[]): string {
    for (let index = messages.length - 1; index >= 0; index -= 1) {
      const message = messages[index];
      if (message.role !== 'user') continue;
      return typeof message.content === 'string' ? message.content : '';
    }
    return '';
  }
}
