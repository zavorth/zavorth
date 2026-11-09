export function sortByProfileOrder<T>(
  items: readonly T[],
  order: readonly string[],
  resolveName: (item: T) => string
): T[] {
  const rankMap = new Map<string, number>(order.map((entry, index) => [entry, index]))

  return [...items].sort((a, b) => {
    const rankA = rankMap.get(resolveName(a))
    const rankB = rankMap.get(resolveName(b))

    if (rankA !== undefined && rankB !== undefined) {
      return rankA - rankB
    }

    if (rankA !== undefined) {
      return -1
    }
    if (rankB !== undefined) {
      return 1
    }

    return resolveName(a).localeCompare(resolveName(b))
  })
}
