import type { ReactElement } from 'react';
import { Skeleton } from './Skeleton';

export type PanelSkeletonDomain = 'chat' | 'board' | 'files' | 'terminal';

export interface PanelLoadingSkeletonProps {
  /** Surface domain whose layout proportions should be mirrored while loading. */
  readonly domain: PanelSkeletonDomain;
  readonly className?: string;
}

/**
 * Domain-aware loading skeleton that mirrors chat, board, file-tree, or terminal
 * layouts without stealing focus from active composer or search inputs.
 */
export function PanelLoadingSkeleton({
  domain,
  className = '',
}: PanelLoadingSkeletonProps): ReactElement {
  return (
    <div
      role="status"
      aria-busy="true"
      data-testid={`panel-skeleton-${domain}`}
      className={`pointer-events-none select-none flex flex-col gap-3 p-4 ${className}`}
    >
      {domain === 'chat' && (
        <>
          <div className="self-end w-2/5 max-w-[260px]">
            <Skeleton variant="rect" style={{ height: '40px', borderRadius: '14px' }} />
          </div>
          <div className="w-4/5 max-w-[520px] space-y-2">
            <Skeleton variant="text" lines={3} />
          </div>
          <div className="w-3/5 max-w-[420px] space-y-2">
            <Skeleton variant="text" lines={2} />
          </div>
        </>
      )}

      {domain === 'board' && (
        <div className="grid grid-cols-3 gap-3">
          {[0, 1, 2].map((col) => (
            <div key={col} className="space-y-2.5 rounded-xl border border-zv-line-subtle p-3">
              <Skeleton variant="text" lines={1} />
              <Skeleton variant="rect" style={{ height: '64px', borderRadius: '10px' }} />
              <Skeleton variant="rect" style={{ height: '52px', borderRadius: '10px' }} />
            </div>
          ))}
        </div>
      )}

      {domain === 'files' && (
        <div className="space-y-2">
          {[0, 1, 2, 3, 4, 5].map((row) => (
            <div
              key={row}
              className="flex items-center gap-2"
              style={{ paddingLeft: `${(row % 3) * 14}px` }}
            >
              <Skeleton variant="circle" style={{ width: '14px', height: '14px', flexShrink: 0 }} />
              <Skeleton variant="text" lines={1} style={{ width: `${55 + (row % 3) * 12}%` }} />
            </div>
          ))}
        </div>
      )}

      {domain === 'terminal' && (
        <div className="rounded-xl border border-zv-line-subtle bg-zv-code p-3 space-y-2 font-mono">
          <Skeleton variant="text" lines={1} style={{ width: '42%' }} />
          <Skeleton variant="text" lines={4} />
        </div>
      )}
    </div>
  );
}
