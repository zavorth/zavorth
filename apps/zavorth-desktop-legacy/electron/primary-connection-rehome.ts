export interface PrimaryConnectionRehomeOptions {
  clearLocalBootstrapFailure: () => void
  mode: string
  notifyConnectionApplied: () => void
  resumeFirstRunRemote: () => boolean
  teardownPrimaryBackend: (options: { soft: boolean }) => Promise<void>
}

export interface RehomePrimaryResult {
  resumedFirstRunRemote: boolean
}

export class PrimaryConnectionRehomingCoordinator {
  public static async executeRehome(
    options: PrimaryConnectionRehomeOptions
  ): Promise<RehomePrimaryResult> {
    const {
      clearLocalBootstrapFailure,
      mode,
      notifyConnectionApplied,
      resumeFirstRunRemote,
      teardownPrimaryBackend
    } = options

    let didResumeFirstRunRemote = false

    if (mode === 'remote') {
      didResumeFirstRunRemote = resumeFirstRunRemote()
      clearLocalBootstrapFailure()
    }

    if (didResumeFirstRunRemote) {
      return { resumedFirstRunRemote: true }
    }

    await teardownPrimaryBackend({ soft: true })
    notifyConnectionApplied()

    return { resumedFirstRunRemote: false }
  }
}

export async function rehomePrimaryConnection(
  options: PrimaryConnectionRehomeOptions
): Promise<RehomePrimaryResult> {
  return PrimaryConnectionRehomingCoordinator.executeRehome(options)
}
