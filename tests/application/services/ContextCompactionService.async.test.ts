import { ContextCompactionService, ContextCompactionMessage } from '../../../src/application/services/ContextCompactionService.js';
import type { ILlmProvider, LlmResponse } from '../../../src/domain/providers/domain/ports/ILanguageModelProvider.ts';

describe('ContextCompactionService async semantic compaction', () => {
  it('summarizes bulky old tool results using the provider', async () => {
    const service = new ContextCompactionService();

    const mockProvider: ILlmProvider = {
      name: 'mock',
      chat: jest.fn().mockResolvedValue({
        content: 'File was successfully updated with correct imports.',
        toolCalls: [],
        finishReason: 'stop'
      } as LlmResponse)
    };

    const messages: ContextCompactionMessage[] = [
      { role: 'user', content: 'hello' },
      { role: 'assistant', content: 'updating file...', toolCalls: [{ id: 'call_1', name: 'write_file', arguments: {} }] },
      {
        role: 'tool',
        toolName: 'write_file',
        toolCallId: 'call_1',
        content: 'SUCCESS: file written successfully with 500 lines of details that are very long and bulky. '.repeat(20)
      },
      { role: 'user', content: 'thanks' }
    ];

    // bulky tool result is at index 2 (older than 1 recent turn)
    const result = await service.compactSemanticAsync(messages, mockProvider, 1);

    expect(result.clearedToolOutputs).toBe(1);
    expect(mockProvider.chat).toHaveBeenCalled();
    expect(result.messages[2].content).toContain('[Old tool result summarized (write_file) - File was successfully updated with correct imports.]');
  });

  it('falls back cleanly to static clearance when provider fails', async () => {
    const service = new ContextCompactionService();

    const mockProvider: ILlmProvider = {
      name: 'mock',
      chat: jest.fn().mockRejectedValue(new Error('API Error'))
    };

    const messages: ContextCompactionMessage[] = [
      { role: 'user', content: 'hello' },
      { role: 'assistant', content: 'updating file...', toolCalls: [{ id: 'call_1', name: 'write_file', arguments: {} }] },
      {
        role: 'tool',
        toolName: 'write_file',
        toolCallId: 'call_1',
        content: 'SUCCESS: file written successfully with 500 lines of details that are very long and bulky. '.repeat(20)
      },
      { role: 'user', content: 'thanks' }
    ];

    const result = await service.compactSemanticAsync(messages, mockProvider, 1);

    expect(result.clearedToolOutputs).toBe(1);
    expect(result.messages[2].content).toContain('[Old tool result cleared (write_file) - status=ok; context preserved by receipt.]');
  });

  it('applies TTL-aware deterministic head/tail pruning and skips LLM summarization when budget is met', async () => {
    const service = new ContextCompactionService();
    const mockProvider: ILlmProvider = {
      name: 'mock',
      chat: jest.fn(),
    };

    const headMarker = 'HEAD_MARKER_SECTION '.repeat(90);
    const middleNoise = 'MIDDLE_LOG_LINE_NOISE '.repeat(260);
    const tailMarker = 'TAIL_MARKER_SECTION '.repeat(90);
    const hugeToolPayload = `${headMarker}${middleNoise}${tailMarker}`;

    const messages: ContextCompactionMessage[] = [
      { role: 'user', content: 'Analyze build and skill' },
      {
        role: 'assistant',
        content: 'Reading logs and skill instructions',
        toolCalls: [
          { id: 'c_skill', name: 'skill', arguments: {} },
          { id: 'c_log', name: 'read_file', arguments: {} },
        ],
      },
      {
        role: 'tool',
        toolName: 'skill',
        toolCallId: 'c_skill',
        content: `SKILL_PROTECTED_CONTENT ${'important guideline '.repeat(260)}`,
      },
      {
        role: 'tool',
        toolName: 'read_file',
        toolCallId: 'c_log',
        content: hugeToolPayload,
      },
      { role: 'user', content: 'next step' },
    ];

    // Warm cache (< 5m TTL): ttl-aware policy does not mutate cached prefix artifacts.
    const warmPrune = service.pruneDeterministic({
      messages,
      now: new Date('2026-11-18T12:03:00.000Z'),
      lastActivityAt: new Date('2026-11-18T12:00:00.000Z'),
      cachePolicy: 'ttl-aware',
      config: { recentVerbatimTurns: 1 },
    });
    expect(warmPrune.cacheCold).toBe(false);
    expect(warmPrune.trimmedArtifacts).toHaveLength(0);

    // Cold cache (>= 5m TTL): trims bulky read_file preserving head/tail while keeping protected skill intact.
    const coldPrune = service.pruneDeterministic({
      messages,
      now: new Date('2026-11-18T12:06:00.000Z'),
      lastActivityAt: new Date('2026-11-18T12:00:00.000Z'),
      cachePolicy: 'ttl-aware',
      config: { recentVerbatimTurns: 1 },
    });
    expect(coldPrune.cacheCold).toBe(true);
    expect(coldPrune.messages[2].content).toContain('SKILL_PROTECTED_CONTENT');
    expect(coldPrune.messages[3].content).toContain('HEAD_MARKER_SECTION');
    expect(coldPrune.messages[3].content).toContain('TAIL_MARKER_SECTION');
    expect(coldPrune.messages[3].content).toContain('deterministically trimmed');

    // Pre-summarization pass meets targetTokenBudget deterministically with zero LLM calls.
    const asyncResult = await service.compactSemanticAsync(messages, mockProvider, 1, undefined, {
      targetTokenBudget: 4000,
    });
    expect(mockProvider.chat).not.toHaveBeenCalled();
    expect(asyncResult.clearedToolOutputs).toBe(1);
    expect(asyncResult.messages[3].content).toContain('deterministically trimmed');
  });

  it('captures pending checklists and discarded failure paths instead of returning empty stubs', () => {
    const service = new ContextCompactionService();
    const decision = service.compact({
      now: new Date('2026-11-18T12:00:00.000Z'),
      usableContextTokens: 60,
      reservedTokenBuffer: 20,
      recentVerbatimTurns: 1,
      messages: [
        { role: 'user', content: 'Fix failing migration\n- [ ] Verify rollback script before merge' },
        {
          role: 'assistant',
          content: 'Attempted approach ~~drop legacy column directly~~',
          status: 'pending',
          toolCalls: [{ id: 'tc_pending', name: 'run_migration', arguments: {} }],
        },
        {
          role: 'tool',
          toolName: 'run_migration',
          toolCallId: 'tc_done',
          content: 'status=failed exit_code=2 migration aborted cleanly',
          status: 'error',
        },
        { role: 'user', content: 'Continue safely' },
      ],
    });

    expect(decision.mode).toBe('incremental-anchored-compaction');
    expect(decision.anchorSummary?.pendingChecklist.join('\n')).toContain('Verify rollback script before merge');
    expect(decision.anchorSummary?.discardedPaths.join('\n')).toContain('exit_code=2');
    expect(decision.anchorSummary?.discardedPaths.join('\n')).toContain('drop legacy column directly');
  });
});
