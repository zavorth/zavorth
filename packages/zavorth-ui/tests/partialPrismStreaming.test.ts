import { describe, expect, it } from 'vitest';
import { tryParsePartialPrismFence } from '../src/features/chat/RichMessageBody';

describe('tryParsePartialPrismFence', () => {
  it('parses incomplete streaming prism JSON progressively once template is present', () => {
    const partial = `{
      "template": "data-table",
      "title": "Latency Report",
      "report": {
        "rows": [
          { "route": "/api/chat", "ms": 42 },
          { "route": "/api/steps", "ms": 18`;

    const spec = tryParsePartialPrismFence('prism', partial);
    expect(spec).not.toBeNull();
    expect(spec?.template).toBe('data-table');
    expect(spec?.title).toBe('Latency Report');
    const rows = (spec?.report as { rows?: Array<{ route: string; ms: number }> })?.rows;
    expect(rows).toHaveLength(2);
    expect(rows?.[1]?.route).toBe('/api/steps');
    expect(rows?.[1]?.ms).toBe(18);
  });

  it('returns null before template field is available or for bespoke widgetCode', () => {
    expect(tryParsePartialPrismFence('prism', '{ "ti')).toBeNull();
    expect(
      tryParsePartialPrismFence('prism', '{ "template": "html5-micro", "widgetCode": "<div>abc'),
    ).toBeNull();
  });
});
