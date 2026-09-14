export type VirtualWindow = {
  start: number;
  end: number;
  offsetBefore: number;
  offsetAfter: number;
};

export type VirtualListOptions = {
  itemHeight: number;
  viewportHeight: number;
  overscan?: number;
};

export function computeVirtualWindow(
  total: number,
  scrollTop: number,
  options: VirtualListOptions,
): VirtualWindow {
  if (total <= 0) return { start: 0, end: 0, offsetBefore: 0, offsetAfter: 0 };

  const itemHeight = options.itemHeight > 0 ? options.itemHeight : 120;
  const overscan = Math.max(0, options.overscan ?? 4);
  const firstVisible = Math.max(0, Math.floor(Math.max(0, scrollTop) / itemHeight));
  const visibleCount = Math.max(1, Math.ceil(Math.max(1, options.viewportHeight) / itemHeight));
  const start = Math.max(0, firstVisible - overscan);
  const end = Math.min(total, firstVisible + visibleCount + overscan);

  return {
    start,
    end,
    offsetBefore: start * itemHeight,
    offsetAfter: Math.max(0, total - end) * itemHeight,
  };
}
