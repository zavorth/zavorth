import { useState } from 'react'

export interface QueryStamps {
  readonly dataUpdatedAt: number
  readonly errorUpdatedAt?: number
}

export function useProfileSwitchLatch({ dataUpdatedAt, errorUpdatedAt }: QueryStamps): {
  readonly arm: () => void
  readonly pending: boolean
} {
  const [latchedStamps, setLatchedStamps] = useState<null | QueryStamps>(null)

  return {
    arm: () => setLatchedStamps({ dataUpdatedAt, errorUpdatedAt }),
    pending:
      latchedStamps !== null &&
      dataUpdatedAt === latchedStamps.dataUpdatedAt &&
      errorUpdatedAt === latchedStamps.errorUpdatedAt
  }
}
