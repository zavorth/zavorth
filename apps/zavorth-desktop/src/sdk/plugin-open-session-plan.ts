export interface PluginOpenSessionPlan {
  dialWithoutSwitching: null | string
  requireActiveProfileForHydration: boolean
  showAllProfiles: boolean | null
  switchWorkspace: null | string
}

export function planPluginOpenSession(input: {
  activeProfile: string
  keepAllProfilesScope?: boolean
  profile: string
}): PluginOpenSessionPlan {
  const targetProfile = (input.profile ?? '').trim()
  const currentActiveProfile = (input.activeProfile ?? '').trim()
  const shouldRetainWorkspaceScope = input.keepAllProfilesScope !== false

  if (!targetProfile) {
    return {
      dialWithoutSwitching: null,
      requireActiveProfileForHydration: false,
      showAllProfiles: null,
      switchWorkspace: null
    }
  }

  if (shouldRetainWorkspaceScope) {
    return {
      dialWithoutSwitching: targetProfile !== currentActiveProfile ? targetProfile : null,
      requireActiveProfileForHydration: false,
      showAllProfiles: true,
      switchWorkspace: null
    }
  }

  return {
    dialWithoutSwitching: null,
    requireActiveProfileForHydration: true,
    showAllProfiles: false,
    switchWorkspace: targetProfile
  }
}
