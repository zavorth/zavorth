/**
 * Memory scope provider — the scope of operations that have no session anchor.
 *
 * A channel command, a tool call or a background job runs outside a
 * conversation, so it has no anchor. It still needs a scope: the one of the
 * active project of the profile, or the personal one. The provider answers
 * that without asking the user anything, and it degrades to the personal
 * scope when the gateway cannot be reached.
 */

import { MemoryScope } from '../../domain/scope/MemoryScope.js';
import { MemoryScopeResolver } from './MemoryScopeResolver.js';
import { resolveProfileId } from './SessionAnchorService.js';

export class MemoryScopeProvider {
  constructor(
    private readonly resolver: MemoryScopeResolver,
    private readonly runtimeProfileId: string,
  ) {}

  /** The profile this runtime serves. */
  public get profileId(): string {
    return this.runtimeProfileId;
  }

  /** The scope of an operation with no session anchor. */
  public async scope(): Promise<MemoryScope> {
    return this.resolver.scopeForProfile(this.runtimeProfileId);
  }

  /** The scopes a read may touch, most specific first. */
  public async recallScopeIds(): Promise<string[]> {
    return this.resolver.recallScopeIds(await this.scope());
  }

  /** The scope a write belongs to. */
  public async writeScopeId(): Promise<string> {
    return this.resolver.writeScopeId(await this.scope());
  }
}

let configuredProvider: MemoryScopeProvider | null = null;

/**
 * Wires the provider used by the operations that run outside a session.
 * Called once by the composition root.
 */
export const configureMemoryScopeProvider = (provider: MemoryScopeProvider): void => {
  configuredProvider = provider;
};

/**
 * The provider of the runtime. Before the composition root wires it, it
 * answers with the personal scope of the runtime profile, which is always
 * valid and never shared with another project.
 */
export const memoryScopeProvider = (): MemoryScopeProvider => {
  if (configuredProvider) {
    return configuredProvider;
  }
  return new MemoryScopeProvider(
    new MemoryScopeResolver(),
    resolveProfileId(process.env.ZAVORTH_PROFILE),
  );
};
