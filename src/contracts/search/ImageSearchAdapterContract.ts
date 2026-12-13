/**
 * Pluggable image search adapter contract.
 * Keeps web media discovery decoupled from any single search provider.
 */

export interface ImageSearchRequest {
  readonly query: string;
  readonly limit?: number;
  readonly minWidth?: number;
  readonly timeoutMs?: number;
}

export interface ImageSearchResultItem {
  readonly imageUrl: string;
  readonly sourceUrl: string;
  readonly sourceHost: string;
  readonly title?: string;
  readonly faviconUrl?: string | null;
  readonly width?: number;
  readonly height?: number;
  readonly mimeType?: string;
  readonly providerId: string;
}

export interface IImageSearchAdapter {
  readonly adapterId: string;
  searchImages(request: ImageSearchRequest): Promise<readonly ImageSearchResultItem[]>;
}

export interface VideoSearchRequest {
  readonly query: string;
  readonly limit?: number;
  readonly timeoutMs?: number;
}

export interface VideoSearchResultItem {
  readonly videoUrl: string;
  readonly title: string;
  readonly sourceHost: string;
  readonly thumbnailUrl?: string | null;
  readonly duration?: string | null;
  readonly providerId: string;
}

export interface IVideoSearchAdapter {
  readonly adapterId: string;
  searchVideos(request: VideoSearchRequest): Promise<readonly VideoSearchResultItem[]>;
}
