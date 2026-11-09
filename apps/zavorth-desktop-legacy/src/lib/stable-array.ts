export function stableArray<TItem>(
  previousList: readonly TItem[],
  nextCandidate: TItem[]
): readonly TItem[] {
  if (previousList === nextCandidate) {
    return previousList
  }

  const length = previousList.length
  if (length === nextCandidate.length) {
    let identical = true
    for (let i = 0; i < length; i++) {
      if (!Object.is(previousList[i], nextCandidate[i])) {
        identical = false
        break
      }
    }
    if (identical) {
      return previousList
    }
  }

  return Object.freeze([...nextCandidate])
}

export function stableRecord<TValue>(
  previousRecord: Readonly<Record<string, TValue>>,
  nextCandidate: Record<string, TValue>
): Readonly<Record<string, TValue>> {
  if (previousRecord === nextCandidate) {
    return previousRecord
  }

  const nextKeys = Object.keys(nextCandidate)
  const prevKeys = Object.keys(previousRecord)

  if (nextKeys.length === prevKeys.length) {
    let identical = true
    for (const key of nextKeys) {
      if (!Object.is(previousRecord[key], nextCandidate[key])) {
        identical = false
        break
      }
    }
    if (identical) {
      return previousRecord
    }
  }

  return Object.freeze({ ...nextCandidate })
}
