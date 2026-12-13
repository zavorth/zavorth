import type { ProjectRecord } from '../../src/core/contracts/IpcContracts.js';

/**
 * The ids a previous demo seed wrote into the operator's project file.
 *
 * `handleAddProject` generates `proj-<timestamp>` ids, so these two cannot name
 * a project the operator added. They are removed on read; a record that merely
 * shares their directory is kept.
 */
const FABRICATED_PROJECT_IDS: ReadonlySet<string> = new Set(['quantbrasil', 'app-mobile']);

export function dropFabricatedProjectRecords(
  records: readonly ProjectRecord[],
): ProjectRecord[] {
  return records.filter((record) => !FABRICATED_PROJECT_IDS.has(record.id));
}
