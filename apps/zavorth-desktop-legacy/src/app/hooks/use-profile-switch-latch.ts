import { useState } from 'react'

export interface QueryStamps {
  dataUpdatedAt: number
  errorUpdatedAt?: number
}

export function useProfileSwitchLatch({
  dataUpdatedAt,
  errorUpdatedAt
}: QueryStamps): {
  arm: () => void
  pending: boolean
} {
  const [staleStamps, setStaleStamps] = useState<null | QueryStamps>(null)

  return {
    arm: () => {
      setStaleStamps({ dataUpdatedAt, errorUpdatedAt })
    },
    pending:
      staleStamps !== null &&
      dataUpdatedAt === staleStamps.dataUpdatedAt &&
      errorUpdatedAt === staleStamps.errorUpdatedAt
  }
}
