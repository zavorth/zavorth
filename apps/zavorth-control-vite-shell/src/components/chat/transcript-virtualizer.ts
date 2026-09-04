export interface TranscriptWindow {
  readonly startIndex: number;
  readonly endIndex: number;
  readonly total: number;
}

export interface TranscriptWindowOptions {
  readonly overscan?: number;
}

/**
 * Transcript windowing math (concept: lit-virtual transcript host).
 * Computes which message indices must stay mounted for a given scroll
 * position; everything outside can collapse into a placeholder.
 */
export function computeTranscriptWindow(
  scrollTop: number,
  viewportHeight: number,
  averageRowHeight: number,
  total: number,
  options: TranscriptWindowOptions = {},
): TranscriptWindow {
  if (total <= 0) return { startIndex: 0, endIndex: 0, total: 0 };
  const rowHeight = averageRowHeight > 0 ? averageRowHeight : 48;
  const overscan = options.overscan ?? 10;
  const firstVisible = Math.max(0, Math.floor(scrollTop / rowHeight));
  const visibleCount = Math.max(1, Math.ceil(viewportHeight / rowHeight));
  const startIndex = Math.max(0, firstVisible - overscan);
  const endIndex = Math.min(total, firstVisible + visibleCount + overscan);
  return { startIndex, endIndex, total };
}

export function shouldTrimFeed(childCount: number, maxNodes: number): number {
  if (maxNodes <= 0 || childCount <= maxNodes) return 0;
  return childCount - maxNodes;
}

export interface FeedTrimmerOptions {
  readonly maxNodes?: number;
  readonly placeholderText?: (hidden: number) => string;
}

const DEFAULT_MAX_NODES = 800;

/**
 * Caps feed DOM growth: oldest nodes beyond maxNodes collapse into a
 * single placeholder that keeps an honest count. New appends (appendEcho)
 * keep working; scroll position is preserved by compensating removed height.
 */
export function attachFeedTrimmer(feed: HTMLElement, options: FeedTrimmerOptions = {}): () => void {
  const maxNodes = options.maxNodes ?? DEFAULT_MAX_NODES;
  const label = options.placeholderText ?? ((hidden: number): string => `${hidden} earlier messages`);
  let trimming = false;

  const trim = (): void => {
    if (trimming) return;
    trimming = true;
    try {
      const children = Array.from(feed.children).filter((child) => !child.hasAttribute('data-zv-feed-placeholder'));
      const excess = shouldTrimFeed(children.length, maxNodes);
      if (excess <= 0) return;
      let removedHeight = 0;
      let hidden = Number(feed.querySelector('[data-zv-feed-placeholder]')?.getAttribute('data-zv-feed-hidden') ?? 0);
      if (!Number.isFinite(hidden)) hidden = 0;
      for (let index = 0; index < excess; index += 1) {
        const child = children[index];
        if (!(child instanceof HTMLElement)) continue;
        removedHeight += child.offsetHeight;
        child.remove();
      }
      hidden += excess;
      let placeholder = feed.querySelector('[data-zv-feed-placeholder]');
      if (!placeholder) {
        placeholder = document.createElement('div');
        placeholder.setAttribute('data-zv-feed-placeholder', '');
        placeholder.className = 'zv-feed-placeholder';
        feed.prepend(placeholder);
      }
      placeholder.setAttribute('data-zv-feed-hidden', String(hidden));
      placeholder.textContent = label(hidden);
      if (removedHeight > 0) {
        try {
          feed.scrollTop = Math.max(0, feed.scrollTop - removedHeight);
        } catch {
          return;
        }
      }
    } finally {
      trimming = false;
    }
  };

  const observer = new MutationObserver(() => trim());
  try {
    observer.observe(feed, { childList: true });
  } catch {
    observer.disconnect();
    return (): void => undefined;
  }
  trim();
  return (): void => observer.disconnect();
}
