import {
  decomposePartialWidgetMarkup,
  extractPartialStringField,
} from '../../../../../src/domain/execution/infrastructure/agent/ProgressiveToolCallParser.js';

describe('ProgressiveToolCallParser', () => {
  describe('extractPartialStringField', () => {
    it('reads a complete top-level string field', () => {
      const parsed = extractPartialStringField('{"title":"Panel","size":"compact"}', 'title');

      expect(parsed).toEqual({ value: 'Panel', closed: true });
    });

    it('reads a partially arrived string field', () => {
      const parsed = extractPartialStringField('{"title":"Almost don', 'title');

      expect(parsed).toEqual({ value: 'Almost don', closed: false });
    });

    it('unescapes quotes, newlines, and tabs inside the value', () => {
      const parsed = extractPartialStringField(
        '{"title":"line 1\\nline \\"2\\"\\tdone"}',
        'title',
      );

      expect(parsed?.value).toBe('line 1\nline "2"\tdone');
      expect(parsed?.closed).toBe(true);
    });

    it('does not confuse a nested key with the top-level field', () => {
      const parsed = extractPartialStringField('{"report":{"title":"Nope"},"title":"Right"}', 'title');

      expect(parsed?.value).toBe('Right');
    });

    it('returns null when the field has not started or is not a string', () => {
      expect(extractPartialStringField('{"size":"compact"}', 'title')).toBeNull();
      expect(extractPartialStringField('{"title":42}', 'title')).toBeNull();
      expect(extractPartialStringField('', 'title')).toBeNull();
      expect(extractPartialStringField('{"title":"x"}', '')).toBeNull();
    });

    it('never throws on malformed input', () => {
      expect(() => extractPartialStringField('{"title": "unterminated', 'title')).not.toThrow();
      expect(() => extractPartialStringField('{{{', 'title')).not.toThrow();
      expect(() => extractPartialStringField('{"ti', 'title')).not.toThrow();
    });
  });

  describe('decomposePartialWidgetMarkup', () => {
    it('splits closed style and script blocks', () => {
      const channels = decomposePartialWidgetMarkup(
        '<style>.a{color:red}</style><div>Hi</div><script>go();</script>',
      );

      expect(channels.css).toBe('.a{color:red}');
      expect(channels.html).toBe('<div>Hi</div>');
      expect(channels.jsExpressions).toBe('go();');
    });

    it('keeps an unterminated style block as the CSS read so far', () => {
      const channels = decomposePartialWidgetMarkup('<style>.a{color:red}');

      expect(channels.css).toBe('.a{color:red}');
      expect(channels.html).toBe('');
    });

    it('keeps an unterminated script as the expressions read so far', () => {
      const channels = decomposePartialWidgetMarkup('<div>Hi</div><script>go()');

      expect(channels.html).toBe('<div>Hi</div>');
      expect(channels.jsExpressions).toBe('go()');
    });

    it('handles plain markup with no blocks', () => {
      const channels = decomposePartialWidgetMarkup('<div>Hi</div>');

      expect(channels).toEqual({ css: '', html: '<div>Hi</div>', jsExpressions: '' });
    });

    it('handles an empty buffer', () => {
      expect(decomposePartialWidgetMarkup('')).toEqual({ css: '', html: '', jsExpressions: '' });
    });
  });
});
