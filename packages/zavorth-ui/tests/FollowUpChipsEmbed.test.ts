import { describe, expect, it } from 'vitest';
import { parseFollowUpSuggestionsPayload } from '../src/features/chat/embeds/FollowUpChipsEmbed';

describe('parseFollowUpSuggestionsPayload', () => {
  it('parses a plain JSON string array into follow-up items', () => {
    const spec = parseFollowUpSuggestionsPayload(
      JSON.stringify(['Compare in a table', 'Generate a short quiz']),
    );
    expect(spec).not.toBeNull();
    expect(spec?.items).toHaveLength(2);
    expect(spec?.items[0]).toEqual({
      id: 'followup-1',
      label: 'Compare in a table',
      prompt: 'Compare in a table',
    });
    expect(spec?.items[1]).toEqual({
      id: 'followup-2',
      label: 'Generate a short quiz',
      prompt: 'Generate a short quiz',
    });
  });

  it('parses structured objects with distinct label and prompt', () => {
    const spec = parseFollowUpSuggestionsPayload(
      JSON.stringify({
        items: [
          { label: 'Deep dive', prompt: 'Explain the architectural tradeoffs in detail' },
          { label: 'Visual chart', prompt: 'Plot these metrics as a PrismUI chart' },
        ],
      }),
    );
    expect(spec?.items).toEqual([
      {
        id: 'followup-1',
        label: 'Deep dive',
        prompt: 'Explain the architectural tradeoffs in detail',
      },
      {
        id: 'followup-2',
        label: 'Visual chart',
        prompt: 'Plot these metrics as a PrismUI chart',
      },
    ]);
  });

  it('supports suggestions key, deduplicates case-insensitively, and caps at 5 items', () => {
    const spec = parseFollowUpSuggestionsPayload(
      JSON.stringify({
        suggestions: [
          'First',
          'first',
          'Second',
          'Third',
          'Fourth',
          'Fifth',
          'Sixth (overflow)',
        ],
      }),
    );
    expect(spec?.items.map((item) => item.label)).toEqual([
      'First',
      'Second',
      'Third',
      'Fourth',
      'Fifth',
    ]);
  });

  it('returns null for malformed JSON, empty arrays, or non-string garbage', () => {
    expect(parseFollowUpSuggestionsPayload('not json')).toBeNull();
    expect(parseFollowUpSuggestionsPayload('[]')).toBeNull();
    expect(parseFollowUpSuggestionsPayload('{"items": ["   ", 123, null]}')).toBeNull();
  });
});
