/**
 * Doctor of the memory plane — the evidence adapter.
 *
 * The doctor asks three questions about a fact: where the project of a scope
 * lives, what the text is bound to inside that project, and which projects
 * the profile has at all. The first two answers belong to the gateway
 * (through the scope resolver) and to the evidence service that reads the
 * project graph. This adapter is the one place where both meet the doctor.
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

  /**
   * The projects of the profile, as the authority over projects reports them.
   *
   * The failure of the authority travels as it is: the doctor skips the
   * question of ownership instead of answering it with a guess.
   */
  public async projectsForProfile(
    profileId: string,
  ): Promise<readonly { projectId: string; rootPath: string | null }[]> {
    return this.resolver.projectsForProfile(profileId);
  }
}
