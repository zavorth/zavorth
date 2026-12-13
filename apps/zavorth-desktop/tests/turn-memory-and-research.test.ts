import { describe, expect, it } from 'vitest';
import {
  applyDeepResearchPrefix,
  extractTurnMemories,
} from '../src/core/session/turnMemoryExtractor';

describe('turnMemoryExtractor', () => {
  it('extracts explicit recalledMemories and deduplicates with memory tool calls', () => {
    const memories = extractTurnMemories({
      recalledMemories: [
        { id: 'mem-1', summary: 'User prefers EN-first codebases', source: 'MEMORY.md' },
      ],
      toolCalls: [
        {
          id: 'tc-1',
          toolName: 'memory_recall',
          args: { query: 'Zavorth beta priorities' },
          status: 'success',
        },
        {
          id: 'tc-2',
          toolName: 'workspace_read',
          args: { path: 'README.md' },
          status: 'success',
        },
      ],
    });

    expect(memories).toHaveLength(2);
    expect(memories[0]?.summary).toBe('User prefers EN-first codebases');
    expect(memories[1]?.summary).toBe('Zavorth beta priorities');
  });

  it('prefixes outgoing prompts with /deepresearch only when active and not already a slash command', () => {
    expect(applyDeepResearchPrefix('Compare WebRTC vs WebTransport', true)).toBe(
      '/deepresearch Compare WebRTC vs WebTransport',
    );
    expect(applyDeepResearchPrefix('/model planner', true)).toBe('/model planner');
    expect(applyDeepResearchPrefix('Hello', false)).toBe('Hello');
  });
});
