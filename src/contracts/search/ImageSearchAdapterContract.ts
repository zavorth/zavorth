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
