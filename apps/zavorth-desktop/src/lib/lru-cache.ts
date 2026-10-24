/**
 * Zavorth Bounded LRU Cache.
 * Deterministic least-recently-used cache preventing unbounded memory growth.
 */

export class LruCache<K, V> {
  private readonly store = new Map<K, V>()
  private readonly capacity: number

  constructor(maxCapacity: number) {
    if (maxCapacity <= 0) {
      throw new Error(`Capacity must be greater than zero, got ${maxCapacity}`)
    }
    this.capacity = maxCapacity
  }

  get size(): number {
    return this.store.size
  }

  has(key: K): boolean {
    return this.store.has(key)
  }

  get(key: K): V | undefined {
    const value = this.store.get(key)
    if (value === undefined) {
      return undefined
    }

    // Refresh recency by re-inserting to the end of the insertion-ordered Map
    this.store.delete(key)
    this.store.set(key, value)
    return value
  }

  set(key: K, value: V): void {
    if (this.store.has(key)) {
      this.store.delete(key)
    } else if (this.store.size >= this.capacity) {
      const oldestKey = this.store.keys().next().value
      if (oldestKey !== undefined) {
        this.store.delete(oldestKey)
      }
    }
    this.store.set(key, value)
  }

  delete(key: K): boolean {
    return this.store.delete(key)
  }

  clear(): void {
    this.store.clear()
  }

  keys(): IterableIterator<K> {
    return this.store.keys()
  }

  values(): IterableIterator<V> {
    return this.store.values()
  }
}
