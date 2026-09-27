/**
 * Channel keys whose lifecycle is owned by an external supervisor (the AI
 * gateway sidecar) and must not go through the generic per-adapter stop
 * loop during process shutdown — the supervisor already tore them down.
 * Living inside the channels boundary keeps the bootstrap free of vendor
 * literals (rule 18) and gives the shutdown loop a data-driven list.
 */
export const EXTERNALLY_MANAGED_CHANNEL_KEYS: ReadonlySet<string> = new Set([
  'telegram',
]);
