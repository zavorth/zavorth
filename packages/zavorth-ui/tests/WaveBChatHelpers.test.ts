import { describe, expect, it } from 'vitest';
import {
  buildVisualizeTablePrompt,
  serializeTableToMarkdown,
} from '../src/features/chat/embeds/richEmbedParsers';

describe('Wave B table helpers', () => {
  it('serializes headers and rows into a valid GFM Markdown table escaping pipes', () => {
    const md = serializeTableToMarkdown(
      ['Planet', 'Diameter | km'],
      [
        ['Jupiter', '139,820'],
        ['Saturn', '116,460'],
      ],
    );
    expect(md).toBe(
      [
        '| Planet | Diameter \\| km |',
        '| --- | --- |',
        '| Jupiter | 139,820 |',
        '| Saturn | 116,460 |',
      ].join('\n'),
    );
  });

  it('builds a clean chart visualization prompt containing the table data', () => {
    const prompt = buildVisualizeTablePrompt({
      title: 'Solar System',
      headers: ['Planet', 'Diameter'],
      rows: [['Jupiter', '139820']],
    });
    expect(prompt).toContain('(Solar System)');
    expect(prompt).toContain('| Planet | Diameter |');
    expect(prompt).toContain('| Jupiter | 139820 |');
  });
});
