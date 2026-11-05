/**
 * Doctor of the memory plane — the evidence adapter.
 *
 * The doctor asks two questions about a fact: where the project of a scope
 * lives, and what the text is bound to inside that project. The first answer
 * belongs to the gateway (through the scope resolver); the second belongs to
 * the evidence service that reads the project graph. This adapter is the one
 * place where both meet the doctor.
 */

import type { MemoryDoctorEvidencePort } from '../../application/doctor/MemoryDoctorPorts.js';
import type { MemoryScopeResolver } from '../../application/scope/MemoryScopeResolver.js';
import type { MemoryEvidenceService } from '../workspace/MemoryEvidenceService.js';

export class MemoryDoctorEvidenceAdapter implements MemoryDoctorEvidencePort {
  constructor(
    private readonly resolver: MemoryScopeResolver,
    private readonly evidence: MemoryEvidenceService,
  ) {}

  /** Where the project of the scope lives. */
  public async projectRootFor(input: { scopeId: string }): Promise<string | null> {
    return this.resolver.projectRootForScope(input.scopeId);
  }

  /** The entities the text is bound to, inside the project. */
  public async boundEntitiesFor(input: {
    scopeId: string;
    projectRoot: string | null;
    text: string;
  }): Promise<readonly { id: string; kind: 'structural' | 'graph' }[]> {
    return this.evidence.boundEntitiesFor(input);
  }
}
