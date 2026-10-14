import fs from 'node:fs';
import path from 'node:path';
import { logger } from '../../../../logger.js';
import type {
  SystemLifecycleBus,
  SystemLifecycleEventKey,
  SystemLifecycleEvents,
} from './SystemLifecycleBus.js';
import { SYSTEM_LIFECYCLE_EVENT_KEYS } from './SystemLifecycleBus.js';

export type LifecycleJournalEntry = {
  readonly recordedAt: string;
  readonly event: SystemLifecycleEventKey;
  readonly payload: SystemLifecycleEvents[SystemLifecycleEventKey];
};

export type SystemLifecycleJournalHandle = {
  readonly filePath: string;
  readonly dispose: () => void;
};

export function attachSystemLifecycleJournal(
  bus: SystemLifecycleBus,
  options: { readonly directory: string },
): SystemLifecycleJournalHandle {
  const filePath = path.join(options.directory, 'system-lifecycle.jsonl');

  const append = (event: SystemLifecycleEventKey, payload: SystemLifecycleEvents[SystemLifecycleEventKey]): void => {
    const entry: LifecycleJournalEntry = {
      recordedAt: new Date().toISOString(),
      event,
      payload,
    };
    try {
      fs.mkdirSync(options.directory, { recursive: true });
      fs.appendFileSync(filePath, `${JSON.stringify(entry)}\n`, 'utf8');
    } catch (error: unknown) {
      logger.warn('[SystemLifecycleJournal] Failed to persist lifecycle event:', error);
    }
  };

  const disposers = SYSTEM_LIFECYCLE_EVENT_KEYS.map((event) => bus.on(event, (payload) => append(event, payload)));

  return {
    filePath,
    dispose: () => {
      for (const dispose of disposers) {
        dispose();
      }
    },
  };
}
