/**
 * useDebouncedCodeSync — React adapter over the headless `CodeSyncGate`.
 *
 * Exposes the same scheduling contract inside components; the concrete
 * debounce semantics live in the pure core (CodeSyncGate.ts) which is
 * unit-tested with fake timers. On unmount the latest sink is flushed once
 * so no edits are lost silently.
 */

import { useEffect, useMemo, useRef } from 'react';
import { CodeSyncGate } from './CodeSyncGate.js';
import type { CodeSyncGateOptions } from './CodeSyncGate.js';

export type UseDebouncedCodeSyncResult = Pick<
  CodeSyncGate,
  'schedule' | 'flush' | 'cancel' | 'isPending'
>;

export function useDebouncedCodeSync(
  sink: (code: string) => void,
  options?: CodeSyncGateOptions,
): UseDebouncedCodeSyncResult {
  const delayMs = options?.delayMs ?? 300;
  const sinkRef = useRef(sink);

  // Always call the latest sink without resetting a pending timer.
  useEffect(() => {
    sinkRef.current = sink;
  }, [sink]);

  const gate = useMemo(
    () => new CodeSyncGate((code) => sinkRef.current(code), { delayMs }),
    [delayMs],
  );

  // Safety: flush once on unmount so the most recent edit is persisted.
  useEffect(() => () => gate.flush(), [gate]);

  return gate;
}
