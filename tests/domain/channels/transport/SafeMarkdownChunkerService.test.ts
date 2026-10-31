import { describe, expect, it } from '@jest/globals';
import { SafeMarkdownChunkerService } from '../../../../src/domain/channels/application/transport/SafeMarkdownChunkerService.js';

describe('SafeMarkdownChunkerService', () => {
  const chunker = SafeMarkdownChunkerService.getInstance();

  it('returns a single chunk when content is within maxChunkLength', () => {
    const text = 'Short message that fits in a single chunk.';
    const chunks = chunker.chunkMarkdown(text, 100);

    expect(chunks).toHaveLength(1);
    expect(chunks[0].text).toBe(text);
    expect(chunks[0].chunkIndex).toBe(0);
    expect(chunks[0].totalChunks).toBe(1);
    expect(chunks[0].isFinal).toBe(true);
  });

  it('splits long paragraph text at paragraph or line boundaries', () => {
    const paragraph1 = 'First paragraph with some text.';
    const paragraph2 = 'Second paragraph with more content to force a split.';
    const text = `${paragraph1}\n\n${paragraph2}`;

    const chunks = chunker.chunkMarkdown(text, 40);
    expect(chunks.length).toBeGreaterThanOrEqual(2);
    expect(chunks[0].text).toContain('First paragraph');
    expect(chunks[1].text).toContain('Second paragraph');
    expect(chunks[0].chunkIndex).toBe(0);
    expect(chunks[1].chunkIndex).toBe(1);
    expect(chunks[chunks.length - 1].isFinal).toBe(true);
  });

  it('safely closes and re-opens code blocks across chunk splits', () => {
    const code = '```typescript\nfunction hello() {\n  console.log("world");\n  const x = 123;\n  return x;\n}\n```';
    const text = `Explanation before code.\n\n${code}\n\nConclusion after code.`;

    // Max length tight enough to split inside the code block
    const chunks = chunker.chunkMarkdown(text, 55);

    expect(chunks.length).toBeGreaterThanOrEqual(2);

    for (let i = 0; i < chunks.length - 1; i++) {
      const chunkText = chunks[i].text;
      const opens = (chunkText.match(/```/g) || []).length;
      // All chunks must have balanced code fences (even number of ```)
      expect(opens % 2).toBe(0);
    }

    // The chunk that continues the code block must reopen with the language tag
    const middleChunkWithCode = chunks.find((c, idx) => idx > 0 && c.text.includes('console.log'));
    if (middleChunkWithCode) {
      expect(middleChunkWithCode.text.startsWith('```typescript')).toBe(true);
    }
  });

  it('handles empty or whitespace-only strings gracefully', () => {
    const chunks = chunker.chunkMarkdown('', 100);
    expect(chunks).toHaveLength(1);
    expect(chunks[0].text).toBe('');
    expect(chunks[0].isFinal).toBe(true);
  });

  it('splits extreme single-line text without whitespace cleanly at max length', () => {
    const extremeWord = 'a'.repeat(250);
    const chunks = chunker.chunkMarkdown(extremeWord, 100);

    expect(chunks.length).toBe(3);
    expect(chunks.map((c) => c.text).join('')).toBe(extremeWord);
  });
});
