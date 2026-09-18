/**
 * Tests for electron/pool-eviction.ts — LRU cap accounting for the desktop
 * backend pool. The cap exists to bound SPAWNED local backends (real child
 * processes); process-less descriptor entries (remote/cloud registry sources,
 * per-profile remote overrides) must not count against it, or a roster
 * refresh across N registered remote connections evicts a real local backend
 * that was merely idle past the keepalive window.
 */
export {};
