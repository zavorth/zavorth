import type {
  IImageSearchAdapter,
  IVideoSearchAdapter,
} from '../../../contracts/search/ImageSearchAdapterContract.js';

/**
 * Provider-agnostic runtime registry for pluggable image and video search adapters.
 * Allows any search backend, plugin, or custom user provider to register, reorder,
 * or replace media discovery adapters without modifying SearchQueryService.
 */
export class MediaSearchRegistry {
  private readonly imageAdapters = new Map<string, IImageSearchAdapter>();
  private readonly videoAdapters = new Map<string, IVideoSearchAdapter>();

  public registerImageAdapter(adapter: IImageSearchAdapter): void {
    this.imageAdapters.set(adapter.adapterId, adapter);
  }

  public unregisterImageAdapter(adapterId: string): boolean {
    return this.imageAdapters.delete(adapterId);
  }

  public listImageAdapters(): ReadonlyArray<IImageSearchAdapter> {
    return Array.from(this.imageAdapters.values());
  }

  public registerVideoAdapter(adapter: IVideoSearchAdapter): void {
    this.videoAdapters.set(adapter.adapterId, adapter);
  }

  public unregisterVideoAdapter(adapterId: string): boolean {
    return this.videoAdapters.delete(adapterId);
  }

  public listVideoAdapters(): ReadonlyArray<IVideoSearchAdapter> {
    return Array.from(this.videoAdapters.values());
  }

  public clear(): void {
    this.imageAdapters.clear();
    this.videoAdapters.clear();
  }
}

export const defaultMediaSearchRegistry = new MediaSearchRegistry();
