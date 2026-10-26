import { describe, expect, it } from '@jest/globals';
import { EchoExecutionLoop } from '../../../../src/domain/execution/application/EchoExecutionLoop.js';

type AnyAsPartial = {
  /** Wraps a structural mock that satisfies a subset of a service contract. */
  <T>(input: unknown): T;
};
const asPartial = ((input: unknown) => input) as AnyAsPartial;


describe('ZavorthGlobalLanguageSync - EchoExecutionLoop', () => {
  it('appends language directive in system prompt when lang option is specified', () => {
    const loop = new EchoExecutionLoop({
      orchestrator: asPartial({}),
      llmRuntime: asPartial({}),
      permissions: asPartial({}),
      pendingExecutions: asPartial({}),
      executionBoundary: asPartial({}),
      decorateToolCall: (tc) => tc,
      buildLlmRunOptions: () => (asPartial({})),
    });

    const messages = (asPartial(loop)).buildInitialMessages('hello', 'ja-JP');
    expect(messages).toHaveLength(2);
    expect(messages[0].role).toBe('system');
    expect(messages[0].content).toContain("Obligatorily, you must respond in the language code 'ja-jp'.");
    expect(messages[1].role).toBe('user');
    expect(messages[1].content).toBe('hello');
  });

  it('does not append language directive when lang option is undefined or auto', () => {
    const loop = new EchoExecutionLoop({
      orchestrator: asPartial({}),
      llmRuntime: asPartial({}),
      permissions: asPartial({}),
      pendingExecutions: asPartial({}),
      executionBoundary: asPartial({}),
      decorateToolCall: (tc) => tc,
      buildLlmRunOptions: () => (asPartial({})),
    });

    const messagesAuto = (asPartial(loop)).buildInitialMessages('hello', 'auto');
    expect(messagesAuto[0].content).not.toContain('Obligatorily, you must respond in the language code');

    const messagesUndefined = (asPartial(loop)).buildInitialMessages('hello', undefined);
    expect(messagesUndefined[0].content).not.toContain('Obligatorily, you must respond in the language code');
  });
});
