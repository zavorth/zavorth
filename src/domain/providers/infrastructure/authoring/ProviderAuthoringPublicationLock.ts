/**
 * Per-provider publication lock.
 *
 * Publishing an authored provider is a multi-step filesystem operation:
 * archive the current version, promote the candidate, reload the registry. Two
 * publications of the same provider running at once interleave those steps and
 * leave the rollback archive incoherent - the operator then cannot roll back to
 * the version they approved.
 *
 * The lock is per provider, not global: authoring two different providers at
 * the same time stays fully parallel. It is in-process because a publication is
 * a local filesystem operation; the cross-process and crash safety come from
 * the atomic promotion in the service (staging directory plus rename).
 */

export class ProviderAuthoringPublicationLock {
  private static readonly chains = new Map<string, Promise<unknown>>();

  /**
   * Runs an operation with exclusive access to one provider.
   *
   * A failed operation never poisons the chain: the next publication for the
   * same provider still runs.
   */
  public static async runExclusive<T>(providerId: string, operation: () => Promise<T>): Promise<T> {
    const key = providerId.trim().toLowerCase();
    const previous = ProviderAuthoringPublicationLock.chains.get(key) ?? Promise.resolve();
    // `then(operation, operation)` runs the operation whether the previous one
    // resolved or rejected.
    const result = previous.then(operation, operation);
    const settled = result.then(() => undefined, () => undefined);
    ProviderAuthoringPublicationLock.chains.set(key, settled);

    try {
      return await result;
    } finally {
      if (ProviderAuthoringPublicationLock.chains.get(key) === settled) {
        ProviderAuthoringPublicationLock.chains.delete(key);
      }
    }
  }
}
