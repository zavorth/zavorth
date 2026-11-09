export async function mapPool<TInput, TOutput>(
  items: readonly TInput[],
  concurrencyLimit: number,
  mapper: (item: TInput, index: number) => Promise<TOutput>
): Promise<TOutput[]> {
  const totalCount = items.length
  if (totalCount === 0) {
    return []
  }

  const results = new Array<TOutput>(totalCount)
  const maxWorkers = Math.max(1, Math.min(Math.floor(concurrencyLimit), totalCount))
  let cursor = 0

  async function executeWorker(): Promise<void> {
    while (cursor < totalCount) {
      const currentIndex = cursor
      cursor += 1
      results[currentIndex] = await mapper(items[currentIndex], currentIndex)
    }
  }

  const workers = Array.from({ length: maxWorkers }, () => executeWorker())
  await Promise.all(workers)

  return results
}
