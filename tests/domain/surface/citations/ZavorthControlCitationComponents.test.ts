import {
  parseCitationAttrs,
  resolveCitationData,
} from '../../../../src/ai-gateway/app/(zavorthControl)/control/zavorth-control/components/ZavorthControlCitationPill.js';
import {
  extractClusterSources,
} from '../../../../src/ai-gateway/app/(zavorthControl)/control/zavorth-control/components/ZavorthControlSourcesCluster.js';

describe('ZavorthControl Citation Components logic', () => {
  it('parses citation directive attributes correctly', () => {
    const raw = 'id="c1" url="https://developer.mozilla.org/en-US" title="MDN Web Docs" brand="mdn"';
    const attrs = parseCitationAttrs(raw);
    expect(attrs.id).toBe('c1');
    expect(attrs.url).toBe('https://developer.mozilla.org/en-US');
    expect(attrs.title).toBe('MDN Web Docs');
    expect(attrs.brand).toBe('mdn');
  });

  it('resolves citation data with high-res Google S2 favicon fallback', () => {
    const raw = 'url="https://google.com/contacts" title="Google Contacts"';
    const data = resolveCitationData(raw);
    expect(data).not.toBeNull();
    expect(data?.domain).toBe('google.com');
    expect(data?.title).toBe('Google Contacts');
    expect(data?.faviconUrl).toContain('google.com');
  });

  it('extracts cluster sources from complex text without duplicates', () => {
    const text = `
      Check the Google Contacts app ::citation{url="https://google.com/contacts" title="Google Contacts"}
      and also consult the same doc ::citation{url="https://google.com/contacts" title="Google Contacts"}
      along with GitHub ::citation{url="https://github.com" title="GitHub"}.
    `;
    const sources = extractClusterSources(text);
    expect(sources).toHaveLength(2);
    expect(sources[0].url).toBe('https://google.com/contacts');
    expect(sources[1].url).toBe('https://github.com');
  });

  it('handles empty or non-citation text gracefully', () => {
    expect(extractClusterSources('')).toEqual([]);
    expect(extractClusterSources('Normal conversational text without citations.')).toEqual([]);
  });
});
