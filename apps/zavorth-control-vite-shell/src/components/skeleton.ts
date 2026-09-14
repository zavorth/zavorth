export function renderSkeletonBlock(className = ''): string {
  return `<span class="zv-skeleton ${className}" aria-hidden="true"></span>`;
}

export function renderMemorySkeleton(): string {
  return `
    <div class="zv-skeleton-stack" role="status" aria-label="Loading memory facts">
      <span class="zv-skeleton-stack__label">${renderSkeletonBlock('zv-skeleton--short')}</span>
      ${Array.from({ length: 4 }, () => `
        <div class="zv-skeleton-card">
          ${renderSkeletonBlock('zv-skeleton--key')}
          ${renderSkeletonBlock('zv-skeleton--line')}
          ${renderSkeletonBlock('zv-skeleton--line zv-skeleton--line-short')}
        </div>
      `).join('')}
    </div>
  `;
}

export function renderSessionsSkeleton(): string {
  return `
    <div class="zv-skeleton-stack" role="status" aria-label="Loading sessions">
      ${Array.from({ length: 3 }, () => `
        <div class="zv-skeleton-card zv-skeleton-card--session">
          ${renderSkeletonBlock('zv-skeleton--session-title')}
          ${renderSkeletonBlock('zv-skeleton--session-meta')}
        </div>
      `).join('')}
    </div>
  `;
}
