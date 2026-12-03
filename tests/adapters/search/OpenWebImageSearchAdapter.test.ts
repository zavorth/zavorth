import { describe, expect, it } from '@jest/globals';
import { OpenWebImageSearchAdapter } from '../../../src/domain/providers/infrastructure/adapters/OpenWebImageSearchAdapter.js';
import { findCatalogProvider } from '../../../src/domain/providers/catalog/UniversalProviderCatalog.js';

describe('OpenWebImageSearchAdapter', () => {
  it('accepts high-res raster images and filters SVGs, icons, small images, and stock watermarks', async () => {
    const mockFetch = async () => ({
      ok: true,
      json: async () => ({
        query: {
          pages: {
            '1': {
              index: 1,
              title: 'File:Google_Pixel_9_Pro_GrapheneOS.jpg',
              imageinfo: [
                {
                  url: 'https://upload.wikimedia.org/wikipedia/commons/pixel9.jpg',
                  thumburl: 'https://upload.wikimedia.org/wikipedia/commons/thumb/pixel9.jpg/960px-pixel9.jpg',
                  descriptionurl: 'https://commons.wikimedia.org/wiki/File:Google_Pixel_9_Pro_GrapheneOS.jpg',
                  thumbwidth: 960,
                  thumbheight: 640,
                  mime: 'image/jpeg',
                },
              ],
            },
            '2': {
              index: 2,
              title: 'File:GrapheneOS_logo.svg',
              imageinfo: [
                {
                  url: 'https://upload.wikimedia.org/wikipedia/commons/logo.svg',
                  descriptionurl: 'https://commons.wikimedia.org/wiki/File:GrapheneOS_logo.svg',
                  width: 512,
                  height: 512,
                  mime: 'image/svg+xml',
                },
              ],
            },
            '3': {
              index: 3,
              title: 'File:Tiny_thumbnail.png',
              imageinfo: [
                {
                  url: 'https://upload.wikimedia.org/wikipedia/commons/tiny.png',
                  descriptionurl: 'https://commons.wikimedia.org/wiki/File:Tiny_thumbnail.png',
                  width: 120,
                  height: 90,
                  mime: 'image/png',
                },
              ],
            },
            '4': {
              index: 4,
              title: 'File:Settings_icon_badge.png',
              imageinfo: [
                {
                  url: 'https://upload.wikimedia.org/wikipedia/commons/icon.png',
                  descriptionurl: 'https://commons.wikimedia.org/wiki/File:Settings_icon_badge.png',
                  width: 400,
                  height: 400,
                  mime: 'image/png',
                },
              ],
            },
            '5': {
              index: 5,
              title: 'File:Android_Security_Screen.webp',
              imageinfo: [
                {
                  url: 'https://upload.wikimedia.org/wikipedia/commons/screen.webp',
                  descriptionurl: 'https://commons.wikimedia.org/wiki/File:Android_Security_Screen.webp',
                  width: 800,
                  height: 600,
                  mime: 'image/webp',
                },
              ],
            },
          },
        },
      }),
    });

    const adapter = new OpenWebImageSearchAdapter({ fetchFn: mockFetch });
    const results = await adapter.searchImages({ query: 'GrapheneOS Pixel', limit: 4 });

    expect(results).toHaveLength(2);
    expect(results[0]).toMatchObject({
      imageUrl: 'https://upload.wikimedia.org/wikipedia/commons/thumb/pixel9.jpg/960px-pixel9.jpg',
      sourceUrl: 'https://commons.wikimedia.org/wiki/File:Google_Pixel_9_Pro_GrapheneOS.jpg',
      sourceHost: 'commons.wikimedia.org',
      title: 'Google Pixel 9 Pro GrapheneOS',
      mimeType: 'image/jpeg',
      providerId: 'open_web_wikimedia',
    });
    expect(results[1].title).toBe('Android Security Screen');
  });

  it('degrades gracefully to an empty array when network fails', async () => {
    const adapter = new OpenWebImageSearchAdapter({
      fetchFn: async () => {
        throw new Error('Network unreachable');
      },
    });
    const results = await adapter.searchImages({ query: 'NVIDIA NIM' });
    expect(results).toEqual([]);
  });

  it('registers optional web/image search providers in the official provider catalog', () => {
    for (const id of ['brave_search', 'tavily', 'exa', 'serper', 'searxng']) {
      const entry = findCatalogProvider(id);
      expect(entry).not.toBeNull();
      expect(entry?.category).toBe('search_rag');
    }
  });
});
