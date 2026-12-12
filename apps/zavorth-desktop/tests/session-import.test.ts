// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { parseExternalChatExport } from '@/presentation/zones/session-import/SessionHistoryImporter';

/**
 * Session-import characterization (ADR-058 Fase 2): pins the external-chat
 * export parsers the legacy session-import surface relied on, so the matrix
 * row legacy:session-import carries behavioral evidence, not just a path.
 */
describe('parseExternalChatExport (legacy parity characterization)', () => {
  it('parses a ChatGPT mapping export into normalized turns', () => {
    const raw = JSON.stringify([
      {
        id: 'conv-1',
        title: 'Planning trip',
        create_time: 1700000000,
        mapping: {
          a: {
            message: {
              author: { role: 'user' },
              content: { parts: ['Where should we go?'] },
              create_time: 1700000000,
            },
          },
          b: {
            message: {
              author: { role: 'assistant' },
              content: { parts: ['Lisbon in spring.', 'Book flights early.'] },
              create_time: 1700000060,
            },
          },
          c: { message: null },
        },
      },
    ]);

    const sessions = parseExternalChatExport(raw);
    expect(sessions).toHaveLength(1);
    expect(sessions[0]?.source).toBe('chatgpt');
    expect(sessions[0]?.title).toBe('Planning trip');
    expect(sessions[0]?.turns).toHaveLength(2);
    expect(sessions[0]?.turns[0]).toMatchObject({ role: 'user', content: 'Where should we go?' });
    expect(sessions[0]?.turns[1]?.content).toContain('Lisbon in spring.');
  });

  it('parses a Claude chat_messages export', () => {
    const raw = JSON.stringify([
      {
        uuid: 'claude-1',
        name: 'Budget review',
        created_at: '2024-01-15T10:00:00.000Z',
        chat_messages: [
          { sender: 'human', text: 'Review this budget', created_at: '2024-01-15T10:00:00.000Z' },
          {
            sender: 'assistant',
            content: [{ type: 'text', text: 'Here is the review.' }],
            created_at: '2024-01-15T10:01:00.000Z',
          },
        ],
      },
    ]);

    const sessions = parseExternalChatExport(raw);
    expect(sessions).toHaveLength(1);
    expect(sessions[0]?.source).toBe('claude');
    expect(sessions[0]?.id).toBe('claude-1');
    expect(sessions[0]?.turns.map((turn) => turn.role)).toEqual(['user', 'assistant']);
    expect(sessions[0]?.turns[1]?.content).toBe('Here is the review.');
  });

  it('parses Codex JSONL and skips malformed lines', () => {
    const raw = [
      JSON.stringify({ title: 'Refactor parser', role: 'user', content: 'Please refactor this.' }),
      'not-json{',
      JSON.stringify({ role: 'assistant', text: 'Done — see the diff.' }),
    ].join('\n');

    const sessions = parseExternalChatExport(raw);
    expect(sessions).toHaveLength(1);
    expect(sessions[0]?.source).toBe('codex');
    expect(sessions[0]?.title).toBe('Refactor parser');
    expect(sessions[0]?.turns).toHaveLength(2);
  });

  it('returns no sessions for empty or unrecognizable input', () => {
    expect(parseExternalChatExport('')).toEqual([]);
    expect(parseExternalChatExport('   ')).toEqual([]);
    expect(parseExternalChatExport('{"unrelated":true}')).toEqual([]);
  });
});
