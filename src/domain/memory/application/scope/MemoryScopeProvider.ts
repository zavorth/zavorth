/**
 * Memory scope provider — the scope of operations that have no session anchor.
 *
 * A channel command, a tool call or a background job runs outside a
 * conversation, so it has no anchor. It still needs a scope: the one of the
 * active project of the profile, or the personal one. The provider answers
 * that without asking the user anything, and it degrades to the personal
 * scope when the gateway cannot be reached.
 */

import { MemoryScope, canonicalScopeId } from '../../domain/scope/MemoryScope.js';
import { profileScopeId } from '../../domain/scope/MemoryScopeLadder.js';
import { MemoryScopeResolver } from './MemoryScopeResolver.js';
import { MemoryWriteScopeResolver } from './MemoryWriteScopeResolver.js';
import { resolveProfileId } from './SessionAnchorService.js';

export class MemoryScopeProvider {
  constructor(
    private readonly resolver: MemoryScopeResolver,
    private readonly runtimeProfileId: string,
    private readonly writeResolver: MemoryWriteScopeResolver | null = null,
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

  /**
   * The scope a write belongs to.
   *
   * The scope is decided from the evidence of the write, not from a guess:
   * a fact bound to the project stays with the project, a fact the operator
   * reuses across projects reaches the personal profile. Without evidence the
   * write stays in the anchor, the scope that cannot leak into another
   * project.
   */
  public async writeScopeIdFor(input: {
    userId: string;
    key: string;
    value?: string;
    category?: string;
  }): Promise<string> {
    const scope = await this.scope();
    const anchorScopeId = this.resolver.writeScopeId(scope);

    if (!this.writeResolver || scope.level === 'profile') {
      return anchorScopeId;
    }

    const decision = await this.writeResolver.resolve({
      userId: input.userId,
      key: input.key,
      value: input.value ?? '',
      category: input.category ?? 'general',
      anchorScopeId,
      profileScopeId: profileScopeId(scope.identity.profileId),
      projectRoot: scope.rootPath,
    });

    return decision.scopeId;
  }

  /** The canonical id of a scope of this runtime. */
  public scopeIdOf(scope: MemoryScope): string {
    return canonicalScopeId(scope);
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
