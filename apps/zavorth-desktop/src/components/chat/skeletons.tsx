import type { CSSProperties, ReactElement } from 'react'
import { Skeleton } from '@/components/ui/skeleton'

export interface TreeSkeletonRow {
  indent: number
  width: string
}

const TREE_ROW_DEFINITIONS: TreeSkeletonRow[] = [
  { indent: 0, width: '55%' },
  { indent: 1, width: '72%' },
  { indent: 1, width: '46%' },
  { indent: 0, width: '60%' },
  { indent: 1, width: '52%' },
  { indent: 2, width: '40%' },
  { indent: 0, width: '64%' }
]

export function TreeSkeleton(): ReactElement {
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2 px-3 py-2.5" data-slot="tree-skeleton">
      {TREE_ROW_DEFINITIONS.map((row, index) => (
        <div
          className="flex items-center gap-2"
          key={`${index}-${row.width}`}
          style={{ paddingLeft: `${row.indent * 12}px` }}
        >
          <Skeleton className="size-3.5 shrink-0 rounded-md bg-white/10" />
          <Skeleton className="h-3 rounded-md bg-white/10" style={{ width: row.width }} />
        </div>
      ))}
    </div>
  )
}

const DIFF_ROW_WIDTHS: string[] = [
  '72%',
  '40%',
  '88%',
  '55%',
  '64%',
  '30%',
  '80%',
  '48%',
  '60%',
  '36%',
  '70%'
]

export function DiffSkeleton({ style }: { style?: CSSProperties }): ReactElement {
  return (
    <div className="flex flex-col gap-1.5 px-3 py-2" data-slot="diff-skeleton" style={style}>
      {DIFF_ROW_WIDTHS.map((width, index) => (
        <Skeleton
          className="h-3 rounded-md bg-white/10"
          key={`${index}-${width}`}
          style={{ width }}
        />
      ))}
    </div>
  )
}
