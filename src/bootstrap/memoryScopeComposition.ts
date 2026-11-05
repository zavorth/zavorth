/**
 * Memory scope composition — where the runtime learns how a memory is scoped.
 *
 * The provider resolves the scope of the operations that run outside a
 * conversation (a channel command, a tool call, a background job): the active
 * project of the profile, or the personal scope when there is none. The write
 * resolver decides, from the evidence of the write, whether the fact belongs
 * to that project or to the personal profile.
 *
 * There is one resolver for the whole runtime. The provider, the anchor of a
 * session and the doctor all ask the same instance, so a scope is decided
 * once and every surface sees the same answer.
 *
 * The project facts of the gateway are asked through a port. A runtime with no
 * gateway configured answers with what it knows: the repository the session
 * works in, and the personal profile, which is the scope that cannot leak
 * into another project.
 */

import { Database } from '../shared/infrastructure/storage/Database.js';
import {
  MemoryScopeProvider,
  configureMemoryScopeProvider,
} from '../domain/memory/application/scope/MemoryScopeProvider.js';
import { MemoryScopeResolver } from '../domain/memory/application/scope/MemoryScopeResolver.js';
import { MemoryWriteScopeResolver } from '../domain/memory/application/scope/MemoryWriteScopeResolver.js';
import {
  SessionAnchorService,
  resolveProfileId,
} from '../domain/memory/application/scope/SessionAnchorService.js';
import { MemoryEvidenceService } from '../domain/memory/infrastructure/workspace/MemoryEvidenceService.js';
import { RepositorySignatureReader } from '../domain/memory/infrastructure/workspace/RepositorySignatureReader.js';

/** The scope of the running runtime: one resolver, one anchor service. */
export type RuntimeMemoryScope = {
  readonly resolver: MemoryScopeResolver;
  readonly anchorService: SessionAnchorService;
};

let runtimeScope: RuntimeMemoryScope | null = null;

const createRuntimeMemoryScope = (): RuntimeMemoryScope => {
  const resolver = new MemoryScopeResolver();
  const anchorService = new SessionAnchorService(resolver, new RepositorySignatureReader());

  return { resolver, anchorService };
};

/**
 * The scope of the running runtime.
 *
 * The runtime configures it during bootstrap; a runtime that did not (a test,
 * a tool) gets the same instance built on demand, so there is never a second
 * resolver answering a different question.
 */
export const runtimeMemoryScope = (): RuntimeMemoryScope => {
  if (!runtimeScope) {
    runtimeScope = createRuntimeMemoryScope();
  }
  return runtimeScope;
};

export const configureRuntimeMemoryScope = (): void => {
  const scope = runtimeMemoryScope();
  configureMemoryScopeProvider(
    new MemoryScopeProvider(
      scope.resolver,
      resolveProfileId(process.env.ZAVORTH_PROFILE),
      new MemoryWriteScopeResolver(
        new MemoryEvidenceService(() => Database.getInstance()),
      ),
    ),
  );
};
