import { ServiceRegistry } from '../../../../bootstrap/ServiceRegistry.js';
import { ServiceTokens } from '../../../../bootstrap/ServiceTokens.js';
import { defaultProofLedgerJsonlPath, ProofLedgerService } from './ProofLedgerService.js';

/**
 * The ONE runtime-process proof ledger. Consumers used to construct their own
 * service instances — every one of them a private in-memory cache over the
 * same JSONL file, so no instance ever saw another's appends. The container
 * token is the spine: first resolver wins, everyone reads and appends through
 * the same instance, and the file stays the single durable truth.
 */
export function resolveProofLedgerOnce(): ProofLedgerService {
  const existing = ServiceRegistry.has(ServiceTokens.ProofLedger)
    ? ServiceRegistry.get(ServiceTokens.ProofLedger)
    : null;

  if (existing) {
    return existing;
  }

  const ledger = new ProofLedgerService({
    jsonlPath: defaultProofLedgerJsonlPath(),
  });

  ServiceRegistry.register(ServiceTokens.ProofLedger, ledger);

  return ledger;
}
