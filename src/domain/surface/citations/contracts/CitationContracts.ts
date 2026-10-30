/**
 * Universal Citation contracts for cross-channel provenance and source presentation.
 * Adheres to Clean Architecture, strict typing, and zero vendor lock-in.
 */

export interface CitationSource {
  readonly id: string;
  readonly url: string;
  readonly title: string;
  readonly domain?: string;
  readonly snippet?: string;
  readonly brandKey?: string;
  readonly faviconUrl?: string;
}

export type CitationPresentationMode =
  | 'rich_pills'
  | 'markdown_links'
  | 'footnote_text'
  | 'button_rows';

export interface FormattedCitationResult {
  readonly text: string;
  readonly sources: readonly CitationSource[];
  readonly presentationMode: CitationPresentationMode;
  readonly sourceButtons?: ReadonlyArray<{
    readonly label: string;
    readonly url: string;
  }>;
}
