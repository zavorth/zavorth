#!/usr/bin/env node

/**
 * Zavorth 24/7 Sovereign Resident Daemon Process (F16.4).
 * Standalone background entrypoint spawned by `zavorth daemon start` or `zavorth deploy resident`.
 */

import { ZavorthResidentDaemon } from '../src/services/resident/ZavorthResidentDaemon.js';

const daemon = new ZavorthResidentDaemon();

daemon.start().then(() => {
  console.log(`[ZavorthResidentDaemon] Standalone daemon running (PID ${process.pid})`);
}).catch((error) => {
  console.error('[ZavorthResidentDaemon] Fatal error starting resident daemon:', error);
  process.exit(1);
});
