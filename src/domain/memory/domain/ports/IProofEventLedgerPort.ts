/**
 * Consumer-owned port for the proof event ledger.
 *
 * The memory privacy tier builds forget-proof events; the governance-owned
 * ledger (or a test double) appends them. The input shape mirrors the
 * ProofEventAppendInput contract of the proof ledger service, and the real
 * ProofLedgerService satisfies this interface structurally.
 */
import type { ProofEvent } from '../../../../contracts/proof/ProofLedgerContract.js';

export type ProofEventAppendInput = Omit<ProofEvent, 'id' | 'createdAt'> & {
  id?: string;
  createdAt?: string;
};

export interface IProofEventLedgerPort {
  append(event: ProofEventAppendInput): ProofEvent;
}
