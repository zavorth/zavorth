export interface BoundedCache<K, V> {
  readonly size: number
  get(key: K): V | undefined
  has(key: K): boolean
  set(key: K, value: V): void
  delete(key: K): boolean
  keys(): IterableIterator<K>
  clear(): void
}

export class LruCache<K, V> implements BoundedCache<K, V> {
  private readonly store = new Map<K, V>()
  private readonly capacity: number

  constructor(maxCapacity: number) {
    if (maxCapacity < 1) {
      throw new RangeError('LRU cache capacity must be at least 1')
    }
    this.capacity = Math.floor(maxCapacity)
  }

  get size(): number {
    return this.store.size
  }

  get(key: K): V | undefined {
    const existing = this.store.get(key)
    if (existing === undefined) {
      return undefined
    }

    this.promote(key, existing)
    return existing
  }

  has(key: K): boolean {
    return this.store.has(key)
  }

  peek(key: K): V | undefined {
    return this.store.get(key)
  }

  set(key: K, value: V): void {
    if (this.store.has(key)) {
      this.promote(key, value)
      return
    }

    if (this.store.size >= this.capacity) {
      this.evictLeastRecent()
    }

    this.store.set(key, value)
  }

  delete(key: K): boolean {
    return this.store.delete(key)
  }

  keys(): IterableIterator<K> {
    return this.store.keys()
  }

  values(): IterableIterator<V> {
    return this.store.values()
  }

  entries(): IterableIterator<[K, V]> {
    return this.store.entries()
  }

  clear(): void {
    this.store.clear()
  }

  private promote(key: K, value: V): void {
    this.store.delete(key)
    this.store.set(key, value)
  }

  private evictLeastRecent(): void {
    const oldestKey = this.store.keys().next().value
    if (oldestKey !== undefined) {
      this.store.delete(oldestKey)
    }
  }
}
