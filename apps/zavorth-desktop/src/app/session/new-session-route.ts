import { NO_PROJECT_ID } from '@/app/chat/sidebar/projects/workspace-groups'
import { $defaultProfileRoute } from '@/store/default-profile'
import { notifyError } from '@/store/notifications'
import {
  $newChatProfile,
  $newChatRoute,
  type AgentProfileRoute,
  captureNewChatSource,
  ensureGatewayAgent,
  ensureGatewayProfile,
  pinLegacyNewChatProfile
} from '@/store/profile'
import { $projectScope, ALL_PROJECTS } from '@/store/projects'
import { windowProfileOverride } from '@/store/windows'

export function defaultNewSessionTarget(): { profile: string; route: AgentProfileRoute | null } | null {
  const activeProjectId = $projectScope.get()

  if (activeProjectId !== ALL_PROJECTS && activeProjectId !== NO_PROJECT_ID) {
    return null
  }

  const explicitWindowProfile = windowProfileOverride()
  const savedProfileRoute = explicitWindowProfile
    ? {
        connectionId: new URLSearchParams(window.location.search).get('connectionId') || null,
        profile: explicitWindowProfile
      }
    : $defaultProfileRoute.get()

  if (!savedProfileRoute) {
    return null
  }

  return {
    profile: savedProfileRoute.profile,
    route:
      savedProfileRoute.connectionId === null
        ? null
        : { connectionId: savedProfileRoute.connectionId, profile: savedProfileRoute.profile }
  }
}

export function prepareDefaultNewSession(): void {
  const resolvedTarget = defaultNewSessionTarget()

  if (!resolvedTarget) {
    return
  }

  if (resolvedTarget.route) {
    $newChatProfile.set(resolvedTarget.profile)
    $newChatRoute.set(resolvedTarget.route)
    captureNewChatSource(resolvedTarget.route.connectionId)
  } else {
    pinLegacyNewChatProfile(resolvedTarget.profile)
  }

  const profileActivationPromise = resolvedTarget.route
    ? ensureGatewayAgent(resolvedTarget.route.connectionId, resolvedTarget.profile)
    : ensureGatewayProfile(resolvedTarget.profile, { forceLegacyRoute: true })

  void profileActivationPromise.catch((activationError: unknown) => {
    notifyError(activationError, `Failed to open profile "${resolvedTarget.profile}"`)
  })
}
