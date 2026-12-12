import { MediaSearchRegistry } from '../../../src/domain/ecosystem/application/MediaSearchRegistry.js';
import { SearchQueryService } from '../../../src/domain/ecosystem/application/SearchQueryService.js';
import type { ISearchQueryAdapter } from '../../../src/contracts/core/SearchQueryContract.js';
import type { IImageSearchAdapter, IVideoSearchAdapter } from '../../../src/contracts/search/ImageSearchAdapterContract.js';

describe('MediaSearchRegistry and provider-agnostic SearchQueryService', () => {
  it('supports plugging and replacing custom image and video adapters at runtime', async () => {
    const registry = new MediaSearchRegistry();
    const customImageAdapter: IImageSearchAdapter = {
      adapterId: 'custom-provider-images',
      async searchImages() {
        return [
          {
            imageUrl: 'https://cdn.example.com/diagram.png',
            sourceUrl: 'https://example.com/article',
            sourceHost: 'example.com',
            title: 'Custom Diagram',
            providerId: 'custom-provider-images',
          },
        ];
      },
    };
    const customVideoAdapter: IVideoSearchAdapter = {
      adapterId: 'custom-provider-videos',
      async searchVideos() {
        return [
          {
            videoUrl: 'https://video.example.com/watch?v=123',
            title: 'Custom Walkthrough',
            sourceHost: 'video.example.com',
            providerId: 'custom-provider-videos',
          },
        ];
      },
    };

    registry.registerImageAdapter(customImageAdapter);
    registry.registerVideoAdapter(customVideoAdapter);

    const mockSearchAdapter: ISearchQueryAdapter = {
      adapterId: 'custom-web-provider',
      supportedModes: ['quick', 'deep'],
      async search(req) {
        return {
          providerId: 'custom-web-provider',
          items: [
            {
              title: 'Example Article',
              url: 'https://example.com/article',
              description: 'Overview of custom provider integration.',
              originalRank: 1,
              sourceQuery: req.query,
            },
          ],
        };
      },
    };

    const service = new SearchQueryService({
      adapters: [mockSearchAdapter],
      mediaRegistry: registry,
      extractPages: false,
    });

    const result = await service.search({ query: 'custom architecture', mode: 'quick', extractPages: false });
    expect(result.ok).toBe(true);
    expect(result.media?.[0]?.imageUrl).toBe('https://cdn.example.com/diagram.png');
    expect(result.videos?.[0]?.videoUrl).toBe('https://video.example.com/watch?v=123');

    registry.unregisterImageAdapter('custom-provider-images');
    expect(registry.listImageAdapters()).toHaveLength(0);
  });

  it('preserves native media and videos returned directly by any connected search provider', async () => {
    const registry = new MediaSearchRegistry();
    const providerWithNativeMedia: ISearchQueryAdapter = {
      adapterId: 'native-media-provider',
      supportedModes: ['quick'],
      async search(req) {
        return {
          providerId: 'native-media-provider',
          items: [
            {
              title: 'Provider Result',
              url: 'https://docs.example.org/spec',
              description: 'Specification details.',
              originalRank: 1,
              sourceQuery: req.query,
            },
          ],
          media: [
            {
              imageUrl: 'https://docs.example.org/spec.webp',
              sourceUrl: 'https://docs.example.org/spec',
              sourceHost: 'docs.example.org',
              title: 'Spec Visual',
            },
          ],
          videos: [
            {
              videoUrl: 'https://docs.example.org/demo.mp4',
              title: 'Spec Demo',
              sourceHost: 'docs.example.org',
            },
          ],
        };
      },
    };

    const service = new SearchQueryService({
      adapters: [providerWithNativeMedia],
      mediaRegistry: registry,
      extractPages: false,
    });

    const result = await service.search({ query: 'spec', mode: 'quick', extractPages: false });
    expect(result.ok).toBe(true);
    expect(result.media).toHaveLength(1);
    expect(result.media?.[0]?.imageUrl).toBe('https://docs.example.org/spec.webp');
    expect(result.videos).toHaveLength(1);
    expect(result.videos?.[0]?.videoUrl).toBe('https://docs.example.org/demo.mp4');
  });
});
