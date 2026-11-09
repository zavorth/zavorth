import { getApiRequestConnection, getApiRequestProfile, type ProfileScope } from '@/zavorth'
import { translateNow } from '@/i18n'

import { confirm } from './confirm'
import { $connectionsRegistry } from './connection-registry-state'
import { HubInstallBlockedError, installHubSkill, notifyHubActionFailed } from './hub-actions'
import { notify } from './notifications'

export class SkillDeepLinkInstaller {
  public static extractSkillName(sourceIdentifier: string): string {
    const parts = sourceIdentifier.split('/').filter(Boolean)
    return parts.at(-1) || sourceIdentifier
  }

  public static formatDestinationLabel(connectionIdentifier: string | null, profileName: string | null): string {
    const registrySnapshot = $connectionsRegistry.get()
    const activeConnection = registrySnapshot?.connections.find(conn => conn.id === connectionIdentifier)

    const connectionTitle = !connectionIdentifier || connectionIdentifier === 'local'
      ? translateNow('catalog.thisComputer')
      : activeConnection?.label || connectionIdentifier

    return `${connectionTitle} · ${profileName || 'default'}`
  }

  public static verifyDestinationConsistency(initialConnection: string | null, initialProfile: string | null): void {
    if (initialConnection !== getApiRequestConnection() || initialProfile !== getApiRequestProfile()) {
      throw new Error(translateNow('catalog.destinationChanged'))
    }
  }

  public static async executeInstallationFlow(sourceIdentifier: string): Promise<void> {
    const currentConnection = getApiRequestConnection()
    const currentProfile = getApiRequestProfile()
    const executionScope: ProfileScope = { connectionId: currentConnection, profile: currentProfile }
    const skillName = this.extractSkillName(sourceIdentifier)
    const formattedDestination = this.formatDestinationLabel(currentConnection, currentProfile)

    await confirm({
      title: translateNow('catalog.installTitle', skillName),
      description: translateNow('catalog.installDescription'),
      details: [
        { label: translateNow('catalog.source'), value: sourceIdentifier },
        { label: translateNow('catalog.installTo'), value: formattedDestination }
      ],
      confirmLabel: translateNow('skills.hub.install'),
      busyLabel: translateNow('catalog.installing'),
      doneLabel: translateNow('catalog.installed'),
      onConfirm: async () => {
        this.verifyDestinationConsistency(currentConnection, currentProfile)

        try {
          await installHubSkill(sourceIdentifier, executionScope)
        } catch (installError) {
          if (installError instanceof HubInstallBlockedError) {
            notifyHubActionFailed(installError, translateNow('skills.hub.actionFailed'), skillName, executionScope)
          }
          throw installError
        }

        this.verifyDestinationConsistency(currentConnection, currentProfile)
        notify({
          kind: 'success',
          title: translateNow('catalog.installComplete', skillName),
          message: translateNow('skills.changesApplyNewSessions')
        })
      }
    })
  }
}

export async function requestSkillInstallFromDeepLink(identifier: string): Promise<void> {
  await SkillDeepLinkInstaller.executeInstallationFlow(identifier)
}
