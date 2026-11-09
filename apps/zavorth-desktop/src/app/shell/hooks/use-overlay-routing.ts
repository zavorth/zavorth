import { useCallback, useEffect, useMemo, useRef } from 'react'
import { useLocation, useNavigate } from 'react-router'
import { type CommandCenterSection } from '@/app/command-center'
import {
  AGENTS_ROUTE,
  appViewForPath,
  COMMAND_CENTER_ROUTE,
  isOverlayView,
  NEW_CHAT_ROUTE,
  STARMAP_ROUTE
} from '@/app/routes'

const COMMAND_CENTER_SECTIONS = ['sessions', 'system', 'usage'] as const

export function useOverlayRouting() {
  const currentLocation = useLocation()
  const navigateDispatcher = useNavigate()

  const currentView = appViewForPath(currentLocation.pathname)
  const isSettingsActive = currentView === 'settings'
  const isCommandCenterActive = currentView === 'command-center'
  const isAgentsActive = currentView === 'agents'
  const isStarmapActive = currentView === 'starmap'
  const isCronActive = currentView === 'cron'
  const isProfilesActive = currentView === 'profiles'
  const isWebhooksActive = currentView === 'webhooks'
  const isChatActive = currentView === 'chat'
  const isOverlayActive = isOverlayView(currentView)

  const cachedReturnRouteRef = useRef(NEW_CHAT_ROUTE)

  useEffect(() => {
    if (!isOverlayActive) {
      cachedReturnRouteRef.current = `${currentLocation.pathname}${currentLocation.search}${currentLocation.hash}`
    }
  }, [currentLocation.hash, currentLocation.pathname, currentLocation.search, isOverlayActive])

  const initialCommandCenterSection = useMemo<CommandCenterSection | undefined>(() => {
    const requested = new URLSearchParams(currentLocation.search).get('section')
    return COMMAND_CENTER_SECTIONS.find(sec => sec === requested)
  }, [currentLocation.search])

  const openCommandCenterSection = useCallback(
    (section: CommandCenterSection) => {
      navigateDispatcher(`${COMMAND_CENTER_ROUTE}?section=${section}`)
    },
    [navigateDispatcher]
  )

  const resetOverlayReturnRoute = useCallback(() => {
    cachedReturnRouteRef.current = NEW_CHAT_ROUTE
  }, [])

  const closeOverlayToPreviousRoute = useCallback(() => {
    navigateDispatcher(cachedReturnRouteRef.current || NEW_CHAT_ROUTE, { replace: true })
  }, [navigateDispatcher])

  const toggleCommandCenter = useCallback(() => {
    if (isCommandCenterActive) {
      closeOverlayToPreviousRoute()
    } else {
      navigateDispatcher(COMMAND_CENTER_ROUTE)
    }
  }, [closeOverlayToPreviousRoute, isCommandCenterActive, navigateDispatcher])

  const openAgents = useCallback(() => {
    navigateDispatcher(AGENTS_ROUTE)
  }, [navigateDispatcher])

  const openStarmap = useCallback(() => {
    navigateDispatcher(STARMAP_ROUTE)
  }, [navigateDispatcher])

  return {
    agentsOpen: isAgentsActive,
    chatOpen: isChatActive,
    closeOverlayToPreviousRoute,
    commandCenterInitialSection: initialCommandCenterSection,
    commandCenterOpen: isCommandCenterActive,
    cronOpen: isCronActive,
    currentView,
    openAgents,
    openCommandCenterSection,
    openStarmap,
    profilesOpen: isProfilesActive,
    resetOverlayReturnRoute,
    settingsOpen: isSettingsActive,
    starmapOpen: isStarmapActive,
    toggleCommandCenter,
    webhooksOpen: isWebhooksActive
  }
}
