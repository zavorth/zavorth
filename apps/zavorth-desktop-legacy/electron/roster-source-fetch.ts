export interface RosterSourceOutcome<T> {
  readonly body: T
  readonly installId: string | undefined
}

export class RosterSourceDataAggregator {
  public static async aggregate<T>(
    profilesProvider: () => Promise<T>,
    installIdProvider: () => Promise<string | undefined>
  ): Promise<RosterSourceOutcome<T>> {
    const [body, installId] = await Promise.all([profilesProvider(), installIdProvider()])
    return { body, installId }
  }
}

export async function fetchRosterSourceData<T>(
  fetchProfiles: () => Promise<T>,
  fetchInstallId: () => Promise<string | undefined>
): Promise<RosterSourceOutcome<T>> {
  return RosterSourceDataAggregator.aggregate(fetchProfiles, fetchInstallId)
}
