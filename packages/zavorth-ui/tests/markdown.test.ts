import { describe, expect, it } from 'vitest';
import {
  collectMarkdownLinkDefinitions,
  containsUnescapedPipe,
  matchLeadingMarkdownReferenceLink,
  matchLeadingMarkdownShortcutReference,
  parseMarkdownDestination,
  parseMarkdownTable,
  splitMarkdownTableRow,
} from '../src/features/chat/markdown';

describe('Markdown parser primitives', () => {
  describe('parseMarkdownDestination', () => {
    it('parses a plain destination', () => {
      expect(parseMarkdownDestination('https://example.com/docs')).toEqual({
        url: 'https://example.com/docs',
      });
    });

    it('parses a double-quoted title', () => {
      expect(parseMarkdownDestination('https://example.com/docs "Documentation"')).toEqual({
        url: 'https://example.com/docs',
        title: 'Documentation',
      });
    });

    it('parses an angle-bracketed destination containing spaces', () => {
      expect(parseMarkdownDestination("<https://example.com/a b> 'Title'")).toEqual({
        url: 'https://example.com/a b',
        title: 'Title',
      });
    });

    it('rejects a malformed title instead of treating it as part of the URL', () => {
      expect(parseMarkdownDestination('https://example.com/docs not-a-title')).toBeNull();
    });
  });

  describe('splitMarkdownTableRow', () => {
    it('splits a row with leading and trailing pipes', () => {
      expect(splitMarkdownTableRow('| a | b |')).toEqual(['a', 'b']);
    });

    it('splits a row without leading or trailing pipes', () => {
      expect(splitMarkdownTableRow('a | b')).toEqual(['a', 'b']);
    });

    it('keeps an escaped pipe inside one cell', () => {
      expect(splitMarkdownTableRow('| a \\| b | c |')).toEqual(['a | b', 'c']);
    });

    it('keeps a pipe inside an inline code span', () => {
      expect(splitMarkdownTableRow('| `a | b` | c |')).toEqual(['`a | b`', 'c']);
    });

    it('keeps a trailing escaped pipe as cell content', () => {
      expect(splitMarkdownTableRow('| a | b \\|')).toEqual(['a', 'b |']);
    });
  });

  describe('containsUnescapedPipe', () => {
    it('ignores escaped pipes and pipes inside code spans', () => {
      expect(containsUnescapedPipe('a \\| b')).toBe(false);
      expect(containsUnescapedPipe('`a | b`')).toBe(false);
      expect(containsUnescapedPipe('a | b')).toBe(true);
    });
  });

  describe('parseMarkdownTable', () => {
    it('parses a table without leading pipes and consumes the alignment row', () => {
      const table = parseMarkdownTable(
        ['Name | Score', ':--- | ---:', 'Ada | 10', 'Grace | 9', '', 'After'],
        0,
      );

      expect(table).not.toBeNull();
      expect(table?.header).toEqual(['Name', 'Score']);
      expect(table?.alignments).toEqual(['left', 'right']);
      expect(table?.rows).toEqual([
        ['Ada', '10'],
        ['Grace', '9'],
      ]);
      expect(table?.endIndex).toBe(4);
    });

    it('parses a table with escaped pipes and pads short rows', () => {
      const table = parseMarkdownTable(
        ['| Pattern | Meaning |', '| --- | --- |', '| a \\| b | either |', '| only-one |'],
        0,
      );

      expect(table?.rows).toEqual([
        ['a | b', 'either'],
        ['only-one', ''],
      ]);
    });

    it('rejects a delimiter row with a different column count', () => {
      expect(parseMarkdownTable(['a | b', '--- | --- | ---'], 0)).toBeNull();
    });

    it('rejects a delimiter row with an invalid cell', () => {
      expect(parseMarkdownTable(['a | b', '--- | nope'], 0)).toBeNull();
    });
  });

  describe('reference definitions', () => {
    it('collects definitions and ignores fenced code blocks', () => {
      const definitions = collectMarkdownLinkDefinitions([
        '[docs]: https://example.com/docs "Docs"',
        '```md',
        '[inside]: https://example.com/inside',
        '```',
        '[guide]: <https://example.com/guide>',
      ]);

      expect(definitions.get('docs')).toEqual({
        url: 'https://example.com/docs',
        title: 'Docs',
      });
      expect(definitions.get('guide')).toEqual({ url: 'https://example.com/guide' });
      expect(definitions.has('inside')).toBe(false);
    });

    it('matches full and shortcut reference links', () => {
      expect(matchLeadingMarkdownReferenceLink('[docs][guide]')).toEqual({
        label: 'docs',
        reference: 'guide',
        rawLength: '[docs][guide]'.length,
      });
      expect(matchLeadingMarkdownShortcutReference('[docs]')).toEqual({
        label: 'docs',
        reference: 'docs',
        rawLength: '[docs]'.length,
      });
      expect(matchLeadingMarkdownShortcutReference('[docs](https://example.com)')).toBeNull();
    });
  });
});
