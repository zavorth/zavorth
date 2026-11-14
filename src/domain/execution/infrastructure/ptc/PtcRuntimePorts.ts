/**
 * Runtime ports for the `ptc.run` command.
 *
 * The command catalog cannot import the tool runtime (composition owns it),
 * so the booted runtime binds the governed executor here and the
 * composition root binds the audit event log. Both bindings are partial and
 * idempotent; resolving without an executor fails loudly.
 */

import type { PtcToolExecutor } from './PtcInterpreter.js';
import type { SessionEventLogService } from '../sessions/SessionEventLogService.js';

export interface PtcRuntimePorts {
  readonly executor: PtcToolExecutor;
  readonly eventLog?: SessionEventLogService;
}

let boundPorts: Partial<PtcRuntimePorts> = {};

export function bindPtcRuntimePorts(partial: Partial<PtcRuntimePorts>): void {
  boundPorts = { ...boundPorts, ...partial };
}

export function resolvePtcRuntimePorts(): PtcRuntimePorts {
  if (!boundPorts.executor) {
    throw new Error('PTC runtime ports are not bound; ptc.run requires a booted tool runtime.');
  }
  return boundPorts as PtcRuntimePorts;
}
