export async function mapPool<TInput, TOutput>(
  collection: readonly TInput[],
  maxConcurrency: number,
  mapper: (item: TInput) => Promise<TOutput>
): Promise<TOutput[]> {
  const aggregatedResults = new Array<TOutput>(collection.length)
  let cursor = 0

  const executeWorkerSlot = async (): Promise<void> => {
    while (cursor < collection.length) {
      const activeIndex = cursor++
      aggregatedResults[activeIndex] = await mapper(collection[activeIndex])
    }
  }

  const effectiveWorkerCount = Math.min(
    Math.max(1, maxConcurrency),
    collection.length
  )

  const activeWorkerPromises = Array.from(
    { length: effectiveWorkerCount },
    () => executeWorkerSlot()
  )

  await Promise.all(activeWorkerPromises)

  return aggregatedResults
}
