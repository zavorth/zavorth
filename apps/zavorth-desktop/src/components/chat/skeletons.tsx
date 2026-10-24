import type { CSSProperties } from 'react'

import { Skeleton } from '@/components/ui/skeleton'

const SKELETON_TREE_ROWS: { indent: number; width: string }[] = [
  { indent: 0, width: '55%' },
  { indent: 1, width: '72%' },
  { indent: 1, width: '46%' },
  { indent: 0, width: '60%' },
  { indent: 1, width: '52%' },
  { indent: 2, width: '40%' },
  { indent: 0, width: '64%' }
]

export function TreeSkeleton() {
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2 px-3 py-2.5" data-slot="tree-skeleton">
      {SKELETON_TREE_ROWS.map((row, index) => (
        <div
          className="flex items-center gap-2"
          key={`${index}-${row.width}`}
          style={{ paddingLeft: `${row.indent * 12}px` }}
        >
          <Skeleton className="size-3.5 shrink-0 rounded-[3px]" />
          <Skeleton className="h-3" style={{ width: row.width }} />
        </div>
      ))}
    </div>
  )
}

const SKELETON_DIFF_ROWS: string[] = ['72%', '40%', '88%', '55%', '64%', '30%', '80%', '48%', '60%', '36%', '70%']

export function DiffSkeleton({ style }: { style?: CSSProperties }) {
  return (
    <div className="flex flex-col gap-1.5 px-3 py-2" data-slot="diff-skeleton" style={style}>
      {SKELETON_DIFF_ROWS.map((width, index) => (
        <Skeleton className="h-3" key={`${index}-${width}`} style={{ width }} />
      ))}
    </div>
  )
}
