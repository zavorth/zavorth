export function sortByProfileOrder<TElement>(
  elements: readonly TElement[],
  specifiedSequence: readonly string[],
  nameExtractor: (item: TElement) => string
): TElement[] {
  const precedenceLookup = new Map<string, number>(
    specifiedSequence.map((entry, index) => [entry, index])
  )

  return [...elements].sort((first, second) => {
    const firstName = nameExtractor(first)
    const secondName = nameExtractor(second)
    const firstRank = precedenceLookup.get(firstName)
    const secondRank = precedenceLookup.get(secondName)

    if (firstRank != null && secondRank != null) {
      return firstRank - secondRank
    }

    if (firstRank != null) {
      return -1
    }

    if (secondRank != null) {
      return 1
    }

    return firstName.localeCompare(secondName)
  })
}
