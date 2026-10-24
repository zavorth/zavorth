export const stableArray = <T>(
  previousList: readonly T[],
  candidateList: T[]
): readonly T[] => {
  if (
    previousList.length === candidateList.length &&
    previousList.every((val, idx) => val === candidateList[idx])
  ) {
    return previousList
  }

  return Object.freeze(candidateList)
}

export const stableRecord = <T>(
  previousMap: Readonly<Record<string, T>>,
  candidateMap: Record<string, T>
): Readonly<Record<string, T>> => {
  const candidateKeys = Object.keys(candidateMap)
  const previousKeys = Object.keys(previousMap)

  if (
    candidateKeys.length === previousKeys.length &&
    candidateKeys.every(key => previousMap[key] === candidateMap[key])
  ) {
    return previousMap
  }

  return Object.freeze(candidateMap)
}
