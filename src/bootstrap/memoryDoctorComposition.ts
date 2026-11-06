/**
 * Memory doctor composition — where the runtime learns how to audit memory.
 *
 * The doctor is assembled here from the same adapters the runtime already
 * uses: the table of the memory service, the receipt catalog of the provenance
 * bridge, the evidence service of the project graph and the vector vault
 * through the MCP runtime. The doctor itself knows none of them: it asks
 * through ports, and the composition is where the ports meet the world.
 *
 * A fact that cannot be reached is not a fact that does not exist. The vault
 * is only inspected through the trusted path of the runtime, and a runtime
 * that is not up leaves the vault check skipped instead of healthy.
 */

import { Database } from '../shared/infrastructure/storage/Database.js';
import { MemoryScopeDoctorService } from '../domain/memory/application/doctor/MemoryScopeDoctorService.js';
import { memoryScopeProvider } from '../domain/memory/application/scope/MemoryScopeProvider.js';
import { MNEMOS_MCP_SERVER_ID } from '../domain/memory/application/scope/MnemosScopeArgumentEnricher.js';
import { MemoryDoctorEvidenceAdapter } from '../domain/memory/infrastructure/doctor/MemoryDoctorEvidenceAdapter.js';
import { MemoryDoctorSqliteAdapter } from '../domain/memory/infrastructure/doctor/MemoryDoctorSqliteAdapter.js';
import { MemoryReceiptCatalog } from '../domain/memory/infrastructure/doctor/MemoryReceiptCatalog.js';
import { MnemosScopeCatalog } from '../domain/memory/infrastructure/doctor/MnemosScopeCatalog.js';
import { MemoryEvidenceService } from '../domain/memory/infrastructure/workspace/MemoryEvidenceService.js';
import { getPluginOsMcpRuntime } from '../domain/ecosystem/application/PluginOsMcpRuntimeAccess.js';

/** The tool of the vector vault that reports the state of every scope. */
const VAULT_STATUS_TOOL = 'vault_status';

/** The doctor of the memory plane, assembled from the runtime adapters. */
export const memoryDoctor = (): MemoryScopeDoctorService =>
  new MemoryScopeDoctorService(
    new MemoryDoctorSqliteAdapter(),
    new MemoryReceiptCatalog(),
    new MemoryDoctorEvidenceAdapter(
      memoryScopeProvider().scopeResolver,
      new MemoryEvidenceService(() => Database.getInstance()),
    ),
    new MnemosScopeCatalog(readVaultStatus),
  );

/**
 * The state of the vector vault, as the vault itself reports it.
 *
 * The call is trusted: the runtime enrichment would narrow the answer to the
 * scopes of the current session, and the doctor asks about every scope.
 */
const readVaultStatus = async (): Promise<unknown> => {
  const runtime = getPluginOsMcpRuntime();
  if (!runtime?.invokeTrusted) {
    throw new Error('the MCP runtime is not wired; the vector vault cannot be inspected');
  }
  const answer = await runtime.invokeTrusted({
    serverId: MNEMOS_MCP_SERVER_ID,
    tool: VAULT_STATUS_TOOL,
    args: {},
  });
  if (!answer.ok) {
    throw new Error(answer.message || 'the vector vault did not answer the status request');
  }
  return answer.result;
};
