export interface PoolEvictionEntry {
    lastActiveAt?: null | number;
    process?: unknown;
}
/**
 * Pick which pool keys the LRU cap should evict so that at most `keep`
 * SPAWNED backends remain. Only entries with a live child process count
 * toward the cap or are eligible for cap eviction, and — as before — only
 * entries idle beyond `freshMs` may be evicted (an actively kept-alive pool
 * may exceed the soft cap rather than kill a running session).
 */
export declare function selectPoolEvictions<K>(entries: Iterable<[K, PoolEvictionEntry]>, keep: number, now: number, freshMs: number): K[];
