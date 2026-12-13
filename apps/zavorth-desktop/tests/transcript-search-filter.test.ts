import { describe, expect, it } from 'vitest';
import {
  filterTranscriptMessages,
  matchesTranscriptFilter,
  type SearchableTranscriptMessage,
} from '../src/core/session/transcriptSearchFilter';

const SAMPLE_MESSAGES: readonly SearchableTranscriptMessage[] = [
  { id: 'm1', content: 'Hello, how does WebSocket work?' },
  {
    id: 'm2',
    content: 'Here is an example:\n```html\n<button>Click</button>\n```',
  },
  {
    id: 'm3',
    content: 'See docs ::citation{url="https://developer.mozilla.org" title="MDN"}',
  },
  {
    id: 'm4',
    content: 'Interactive table below',
    widgetIds: ['widget-1'],
  },
  {
    id: 'm5',
    content: '```zv-table\n{"headers":["A"],"rows":[["1"]]}\n```',
  },
];

describe('transcriptSearchFilter', () => {
  it('returns empty when query is empty and filter is all', () => {
    expect(filterTranscriptMessages(SAMPLE_MESSAGES, '', 'all')).toEqual([]);
  });

  it('filters messages by code, widgets, and sources independently of text query', () => {
    expect(filterTranscriptMessages(SAMPLE_MESSAGES, '', 'code')).toEqual(['m2', 'm5']);
    expect(filterTranscriptMessages(SAMPLE_MESSAGES, '', 'widgets')).toEqual(['m4', 'm5']);
    expect(filterTranscriptMessages(SAMPLE_MESSAGES, '', 'sources')).toEqual(['m3']);
  });

  it('combines text query and structural content filter accurately', () => {
    expect(filterTranscriptMessages(SAMPLE_MESSAGES, 'button', 'code')).toEqual(['m2']);
    expect(filterTranscriptMessages(SAMPLE_MESSAGES, 'mozilla', 'sources')).toEqual(['m3']);
    expect(filterTranscriptMessages(SAMPLE_MESSAGES, 'button', 'sources')).toEqual([]);
  });

  it('matches all messages when filter is all', () => {
    expect(matchesTranscriptFilter(SAMPLE_MESSAGES[0]!, 'all')).toBe(true);
  });
});
