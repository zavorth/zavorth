const mockDdgSearch = jest.fn();

jest.mock('duck-duck-scrape', () => ({
  __esModule: true,
  search: mockDdgSearch,
  SafeSearchType: {
    MODERATE: 'MODERATE',
  },
}));

import { DuckDuckGoSearchAdapter } from '../../../src/domain/providers/infrastructure/adapters/DuckDuckGoSearchAdapter.js';
import type { SearchQueryRequest } from '../../../src/contracts/core/SearchQueryContract.js';
import type { SemanticIntent } from '../../../src/contracts/search/SemanticIntentContract.js';

const baseIntent: SemanticIntent = {
  topic: 'general',
  freshness: 'realtime',
  scope: 'global',
  sourceAuthority: 'any',
  language: 'en',
  confidence: 1,
};

function makeRequest(query = 'iPhone 16 Pro Max specifications Apple'): SearchQueryRequest {
  return { query, mode: 'deep', limit: 5 };
}

function encodeBingUParam(targetUrl: string): string {
  const b64 = Buffer.from(targetUrl, 'utf8')
    .toString('base64')
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replaceAll('=', '');
  return `a1${b64}`;
}

describe('DuckDuckGoSearchAdapter fallback parsing & HTML entity decoding', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('decodes HTML entities in Bing redirect hrefs and unwraps u=a1 targets', async () => {
    mockDdgSearch.mockRejectedValue(new Error('network error'));

    const targetUrl = 'https://support.apple.com/en-us/121032';
    const bingHrefWithHtmlAmp = `https://www.bing.com/ck/a?!&amp;p=12345&amp;u=${encodeBingUParam(targetUrl)}&amp;ntb=1`;

    const bingHtml = `
      <ol id="b_results">
        <li class="b_algo">
          <h2><a href="${bingHrefWithHtmlAmp}">iPhone 16 Pro Max &amp; Specs &#39;Apple&#39;</a></h2>
          <p>Official &quot;ProMotion&quot; specs &lt;OLED&gt;&nbsp;display</p>
        </li>
      </ol>
    `;

    const httpFetch = jest.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('html.duckduckgo.com')) {
        return new Response('<html></html>', { status: 200 });
      }
      return new Response(bingHtml, { status: 200 });
    }) as unknown as typeof fetch;

    const adapter = new DuckDuckGoSearchAdapter({ httpFetch });
    const output = await adapter.search(makeRequest(), baseIntent);

    expect(output.providerId).toBe('bing-fallback');
    expect(output.items).toHaveLength(1);
    expect(output.items[0]).toMatchObject({
      title: `iPhone 16 Pro Max & Specs 'Apple'`,
      url: targetUrl,
      description: 'Official "ProMotion" specs <OLED> display',
    });
  });

  it('parses html.duckduckgo.com fallback and unwraps uddg redirect URLs before calling Bing', async () => {
    mockDdgSearch.mockRejectedValue(new Error('ddg json blocked'));

    const targetUrl = 'https://www.apple.com/iphone/compare/?modelList=iphone-16-pro-max';
    const ddgHtml = `
      <div class="result">
        <a class="result__a" href="//duckduckgo.com/l/?uddg=${encodeURIComponent(targetUrl)}&amp;rut=abc">Compare iPhone Models &amp; Specs</a>
        <a class="result__snippet">Compare technical specs &quot;side by side&quot;.</a>
      </div>
    `;

    const httpFetch = jest.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      expect(url).toContain('html.duckduckgo.com');
      return new Response(ddgHtml, { status: 200 });
    }) as unknown as typeof fetch;

    const adapter = new DuckDuckGoSearchAdapter({ httpFetch });
    const output = await adapter.search(makeRequest(), baseIntent);

    expect(httpFetch).toHaveBeenCalledTimes(1);
    expect(output.providerId).toBe('bing-fallback');
    expect(output.items[0]).toMatchObject({
      title: 'Compare iPhone Models & Specs',
      url: targetUrl,
      description: 'Compare technical specs "side by side".',
    });
  });
});
