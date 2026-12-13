import { describe, expect, it } from 'vitest';
import {
  parseSlideDeckDocument,
  updateSlideDeckElementJson,
} from '../src/core/studio/slideDeckParser';

describe('slideDeckParser', () => {
  it('parses a valid slide deck JSON document', () => {
    const raw = JSON.stringify({
      title: 'Zavorth Architecture',
      slides: [
        {
          id: 'slide-1',
          title: 'Overview',
          elements: [
            { id: 'el-1', kind: 'heading', text: 'Chat-First Agent' },
            { id: 'el-2', kind: 'bullets', text: 'Highlights', items: ['Agnostic', 'Local-first'] },
          ],
        },
      ],
    });
    const deck = parseSlideDeckDocument(raw);
    expect(deck).not.toBeNull();
    expect(deck?.title).toBe('Zavorth Architecture');
    expect(deck?.slides).toHaveLength(1);
    expect(deck?.slides[0]?.elements[0]?.text).toBe('Chat-First Agent');
  });

  it('returns null for ordinary non-slide JSON objects', () => {
    expect(parseSlideDeckDocument('{"name":"zavorth","version":"1.0.0"}')).toBeNull();
    expect(parseSlideDeckDocument('not json')).toBeNull();
  });

  it('updates a target slide element cleanly and serializes back to JSON', () => {
    const deck = parseSlideDeckDocument(
      JSON.stringify({
        title: 'Demo',
        slides: [
          {
            id: 's1',
            title: 'Intro',
            elements: [{ id: 'e1', kind: 'heading', text: 'Old Heading' }],
          },
        ],
      }),
    )!;
    const updatedRaw = updateSlideDeckElementJson(deck, 's1', 'e1', 'New Heading');
    const reparsed = parseSlideDeckDocument(updatedRaw);
    expect(reparsed?.slides[0]?.elements[0]?.text).toBe('New Heading');
  });
});
