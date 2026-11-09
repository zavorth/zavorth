import { waitForTeardown } from './local-backend-lifecycle'

export interface SshClosableTransport {
  close: () => Promise<unknown>
}

export interface SshTeardownTracker {
  hasPending(): boolean
  track(ssh: SshClosableTransport, teardown: () => Promise<void>): Promise<void>
  finish(
    bootstraps: Promise<unknown>[],
    forceCleanup: () => Promise<unknown>,
    graceMs?: number,
    forceMs?: number
  ): Promise<void>
}

export class SshTeardownSessionTracker implements SshTeardownTracker {
  private readonly pendingOperations = new Map<Promise<void>, SshClosableTransport>()

  public hasPending(): boolean {
    return this.pendingOperations.size > 0
  }

  public track(ssh: SshClosableTransport, teardown: () => Promise<void>): Promise<void> {
    const teardownExecution = Promise.resolve().then(teardown)
    this.pendingOperations.set(teardownExecution, ssh)

    const cleanupOperation = (): void => {
      this.pendingOperations.delete(teardownExecution)
    }

    void teardownExecution.then(cleanupOperation, cleanupOperation)

    return teardownExecution
  }

  public async finish(
    bootstraps: Promise<unknown>[],
    forceCleanup: () => Promise<unknown>,
    graceMs = 6000,
    forceMs = 1000
  ): Promise<void> {
    const activeTeardowns = Array.from(this.pendingOperations.keys())
    await waitForTeardown([...activeTeardowns, ...bootstraps], graceMs)

    const distinctTransports = Array.from(new Set(this.pendingOperations.values()))
    const forcefulActions = [
      Promise.resolve().then(forceCleanup),
      ...distinctTransports.map(transport => Promise.resolve().then(() => transport.close()))
    ]

    await waitForTeardown(forcefulActions, forceMs)
  }
}

export function createSshTeardownTracker(): SshTeardownTracker {
  return new SshTeardownSessionTracker()
}
