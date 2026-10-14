import fs from 'node:fs';
import { logger } from '../../../../logger.js';
import {
  SYSTEM_LIFECYCLE_EVENT_KEYS,
  getSystemLifecycleBus,
  type SystemLifecycleBus,
} from './SystemLifecycleBus.js';
import type { LifecycleActivityEvent } from '../../../../contracts/desktop-bridge/DesktopLifecycleActivityContract.js';

export function readRecentLifecycleJournalEvents(
  journalPath: string,
  limit = 25,
): LifecycleActivityEvent[] {
  try {
    if (!fs.existsSync(journalPath)) {
      return [];
    }
    const raw = fs.readFileSync(journalPath, 'utf8').trim();
    if (!raw) {
      return [];
    }

    const lines = raw.split('\n');
    const events: LifecycleActivityEvent[] = [];
    for (let index = lines.length - 1; index >= 0 && events.length < Math.max(1, limit); index -= 1) {
      try {
        const parsed: unknown = JSON.parse(lines[index]);
        if (typeof parsed !== 'object' || parsed === null) {
          continue;
        }
        const entry = parsed as Record<string, unknown>;
        if (typeof entry.event !== 'string' || typeof entry.recordedAt !== 'string') {
          continue;
        }
        events.push({ event: entry.event, payload: entry.payload ?? null, occurredAt: entry.recordedAt });
      } catch {
        continue;
      }
    }
    return events.reverse();
  } catch (error: unknown) {
    logger.warn('[SystemLifecycleStreamService] Failed to read lifecycle journal:', error);
    return [];
  }
}

export function attachSystemLifecycleStream(
  onEvent: (event: LifecycleActivityEvent) => void,
  lifecycleBus: SystemLifecycleBus = getSystemLifecycleBus(),
): () => void {
  const disposers = SYSTEM_LIFECYCLE_EVENT_KEYS.map((event) =>
    lifecycleBus.on(event, (payload) =>
      onEvent({ event, payload, occurredAt: new Date().toISOString() }),
    ),
  );

  return () => {
    for (const dispose of disposers) {
      dispose();
    }
  };
}
