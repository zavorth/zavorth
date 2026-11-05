/**
 * Memory scope composition — where the runtime learns how a memory is scoped.
 *
 * The provider resolves the scope of the operations that run outside a
 * conversation (a channel command, a tool call, a background job): the active
 * project of the profile, or the personal scope when there is none. The write
 * resolver decides, from the evidence of the write, whether the fact belongs
 * to that project or to the personal profile.
 *
 * The project facts of the gateway are asked through a port. Until the
 * gateway client is wired, the provider answers with the personal scope,
 * which is the scope that cannot leak into another project.
 */

import { Database } from '../shared/infrastructure/storage/Database.js';
import {
  MemoryScopeProvider,
  configureMemoryScopeProvider,
} from '../domain/memory/application/scope/MemoryScopeProvider.js';
import { MemoryScopeResolver } from '../domain/memory/application/scope/MemoryScopeResolver.js';
import { MemoryWriteScopeResolver } from '../domain/memory/application/scope/MemoryWriteScopeResolver.js';
import { resolveProfileId } from '../domain/memory/application/scope/SessionAnchorService.js';
import { MemoryEvidenceService } from '../domain/memory/infrastructure/workspace/MemoryEvidenceService.js';

export const configureRuntimeMemoryScope = (): void => {
  configureMemoryScopeProvider(
    new MemoryScopeProvider(
      new MemoryScopeResolver(),
      resolveProfileId(process.env.ZAVORTH_PROFILE),
      new MemoryWriteScopeResolver(
        new MemoryEvidenceService(() => Database.getInstance()),
      ),
    ),
  );
};
