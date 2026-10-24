import { useStore } from '@nanostores/react'
import { useEffect, useMemo, useRef, useState, type ReactElement } from 'react'
import { useNavigate } from 'react-router'

import { Button } from '@/components/ui/button'
import { Codicon } from '@/components/ui/codicon'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  dropdownMenuSectionLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { ProfileGlyph } from '@/components/ui/profile-glyph'
import { useI18n } from '@/i18n'
import { triggerHaptic } from '@/lib/haptics'
import { Loader2 } from '@/lib/icons'
import { resolveProfileColor } from '@/lib/profile-color'
import { cn } from '@/lib/utils'
import { $activeConnectionId, $connectionsRegistry, $hasMultipleConnections, selectConnection } from '@/store/connections'
import { $fleetRoster } from '@/store/fleet-roster'
import { notifyError } from '@/store/notifications'
import {
  $activeGatewayProfile,
  $profileColors,
  $profileCreateRequest,
  $profileOrder,
  $profiles,
  $showAllProfiles,
  ALL_PROFILES,
  normalizeProfileKey,
  profileLabel,
  refreshActiveProfile,
  selectProfile,
  setShowAllProfiles,
  sortByProfileOrder
} from '@/store/profile'
import { runImportProfileFlow } from '@/store/profile-share'

import { CreateProfileDialog } from '../../profiles/create-profile-dialog'
import { PROFILES_ROUTE } from '../../routes'

import { ConnectionGlyph } from './connection-glyph'
import { buildRestGroups, type FleetAgent, fleetRouteKey } from './fleet-rail'
import { useFleetRoster } from './use-fleet-roster'
import { useProfilePrewarm } from './use-profile-prewarm'

interface ProfileSwitcherProps {
  compact?: boolean
}

export function ProfileSwitcher({ compact = false }: ProfileSwitcherProps): ReactElement {
  const { t } = useI18n()
  const profileTranslations = t.profiles
  const navigate = useNavigate()
  const profilesList = useStore($profiles)
  const profileOrdering = useStore($profileOrder)
  const profileColorMap = useStore($profileColors)
  const activeGatewayProfile = useStore($activeGatewayProfile)
  const isShowingAll = useStore($showAllProfiles)
  const hasMultipleConns = useStore($hasMultipleConnections)
  const connectionRegistry = useStore($connectionsRegistry)
  const currentActiveConnectionId = useStore($activeConnectionId)
  const fleetRosterData = useStore($fleetRoster)

  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false)
  const [inFlightRouteKey, setInFlightRouteKey] = useState<string | null>(null)

  useFleetRoster(hasMultipleConns)

  const creationRequestTrigger = useStore($profileCreateRequest)
  const previousCreationTriggerRef = useRef(creationRequestTrigger)

  useEffect(() => {
    if (creationRequestTrigger === previousCreationTriggerRef.current) {
      return
    }
    previousCreationTriggerRef.current = creationRequestTrigger
    setIsCreateModalOpen(true)
  }, [creationRequestTrigger])

  const knownConnections = connectionRegistry?.connections

  const externalGatewayGroups = useMemo(
    () =>
      hasMultipleConns
        ? buildRestGroups({
            activeConnectionId: currentActiveConnectionId,
            connections: knownConnections ?? [],
            order: profileOrdering,
            roster: fleetRosterData
          })
        : [],
    [currentActiveConnectionId, knownConnections, hasMultipleConns, profileOrdering, fleetRosterData]
  )

  const activeNormalizedKey = normalizeProfileKey(activeGatewayProfile)
  const defaultProfileItem = profilesList.find(profile => profile.is_default)

  const orderedNonDefault = sortByProfileOrder(
    profilesList.filter(profile => !profile.is_default),
    profileOrdering
  )

  const sortedProfiles = defaultProfileItem ? [defaultProfileItem, ...orderedNonDefault] : orderedNonDefault
  const activeProfileItem = isShowingAll
    ? undefined
    : profilesList.find(profile => normalizeProfileKey(profile.name) === activeNormalizedKey)

  const selectedValue = isShowingAll ? ALL_PROFILES : (activeProfileItem?.name ?? '')

  const handleSelectProfile = (targetName: string) => {
    triggerHaptic('selection')
    if (targetName === ALL_PROFILES) {
      setShowAllProfiles(true)
    } else {
      selectProfile(targetName)
    }
  }

  const handleSelectFleetAgent = (agent: FleetAgent) => {
    const routeIdentifier = fleetRouteKey(agent.connectionId, agent.profile)
    triggerHaptic('selection')
    setInFlightRouteKey(routeIdentifier)

    void selectConnection(agent.connectionId, { profile: agent.profile })
      .catch((err: unknown) => notifyError(err, profileTranslations.switchConnectionFailed(agent.connectionLabel)))
      .finally(() => setInFlightRouteKey(current => (current === routeIdentifier ? null : current)))
  }

  const activeHeaderLabel = isShowingAll
    ? profileTranslations.allProfiles
    : activeProfileItem
      ? profileLabel(activeProfileItem)
      : profileTranslations.title

  return (
    <div
      aria-busy={inFlightRouteKey !== null}
      aria-label={profileTranslations.title}
      className={cn('min-w-16 shrink overflow-hidden', compact ? 'h-full max-w-40' : 'max-w-72')}
      data-slot="profile-switcher"
      role="group"
    >
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            aria-label={`${profileTranslations.title}: ${activeHeaderLabel}`}
            className={cn(
              'w-full min-w-0 justify-between overflow-hidden px-1 text-(--ui-text-secondary) data-[state=open]:bg-(--ui-control-active-background) data-[state=open]:text-foreground',
              compact && 'h-full min-h-0 rounded-none px-1.5 text-[0.6875rem] font-normal'
            )}
            size="xs"
            type="button"
            variant="ghost"
          >
            <span className="flex min-w-0 flex-1 items-center gap-1 overflow-hidden">
              {inFlightRouteKey !== null ? (
                <Loader2 aria-hidden="true" className="size-3 shrink-0 animate-spin" />
              ) : isShowingAll || !activeProfileItem ? (
                <Codicon aria-hidden="true" className="shrink-0" name="layers" size="0.75rem" />
              ) : (
                <ProfileGlyph
                  aria-hidden="true"
                  className="size-3 text-[0.4375rem]"
                  color={resolveProfileColor(activeProfileItem.name, profileColorMap)}
                  isDefault={activeProfileItem.is_default}
                  name={activeProfileItem.name}
                />
              )}
              <span className="truncate">{activeHeaderLabel}</span>
            </span>
            <Codicon aria-hidden="true" className="shrink-0 opacity-60" name="chevron-down" size="0.875rem" />
          </Button>
        </DropdownMenuTrigger>

        <DropdownMenuContent align="start" className="min-w-48 max-w-72" collisionPadding={8} side="top">
          <DropdownMenuRadioGroup onValueChange={handleSelectProfile} value={selectedValue}>
            {sortedProfiles.map(profile => (
              <ProfileItem
                color={resolveProfileColor(profile.name, profileColorMap)}
                isDefault={profile.is_default}
                key={profile.name}
                label={profileLabel(profile)}
                name={profile.name}
              />
            ))}
            {profilesList.length > 1 && (
              <DropdownMenuRadioItem className="min-w-0" value={ALL_PROFILES}>
                <span className="flex min-w-0 items-center gap-1.5">
                  <Codicon aria-hidden="true" className="text-(--ui-text-tertiary)" name="layers" size="0.875rem" />
                  <span className="truncate">{profileTranslations.allProfiles}</span>
                </span>
              </DropdownMenuRadioItem>
            )}
          </DropdownMenuRadioGroup>

          {externalGatewayGroups.map(group => (
            <div data-connection-id={group.connectionId} data-slot="profile-switcher-gateway" key={group.connectionId}>
              <DropdownMenuSeparator />
              <DropdownMenuLabel className={cn(dropdownMenuSectionLabel, 'flex items-center gap-1.5')}>
                <ConnectionGlyph connection={group} />
                <span className="truncate">{group.label}</span>
                {!group.reachable && (
                  <span aria-hidden="true" className="size-1.5 shrink-0 rounded-full bg-amber-500" />
                )}
              </DropdownMenuLabel>
              {[group.defaultAgent, ...group.named].map(agent => (
                <DropdownMenuItem
                  aria-label={profileTranslations.fleet.onGateway(agent.profile, group.label)}
                  className="min-w-0"
                  key={agent.profile}
                  onSelect={() => handleSelectFleetAgent(agent)}
                >
                  <span className="flex min-w-0 items-center gap-1.5">
                    <ProfileGlyph
                      aria-hidden="true"
                      color={resolveProfileColor(agent.profile, profileColorMap)}
                      isDefault={agent.isDefault}
                      name={agent.profile}
                    />
                    <span className="truncate">{agent.profile}</span>
                  </span>
                </DropdownMenuItem>
              ))}
            </div>
          ))}

          <DropdownMenuSeparator />
          <DropdownMenuItem onSelect={() => setIsCreateModalOpen(true)}>
            <Codicon aria-hidden="true" name="add" size="0.875rem" />
            <span className="truncate">{profileTranslations.newProfile}</span>
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => void runImportProfileFlow()}>
            <Codicon aria-hidden="true" name="cloud-download" size="0.875rem" />
            <span className="truncate">{profileTranslations.importProfile}</span>
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => navigate(PROFILES_ROUTE)}>
            <Codicon aria-hidden="true" name="settings-gear" size="0.875rem" />
            <span className="truncate">{profileTranslations.manageProfiles}</span>
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <CreateProfileDialog
        onClose={() => setIsCreateModalOpen(false)}
        onCreated={async createdName => {
          await refreshActiveProfile()
          selectProfile(createdName)
        }}
        open={isCreateModalOpen}
        profiles={profilesList}
      />
    </div>
  )
}

function ProfileItem({
  color,
  isDefault,
  label,
  name
}: {
  color: null | string
  isDefault: boolean
  label: string
  name: string
}): ReactElement {
  const { cancelPrewarm, startPrewarm } = useProfilePrewarm(name)

  return (
    <DropdownMenuRadioItem
      className="min-w-0"
      onPointerEnter={startPrewarm}
      onPointerLeave={cancelPrewarm}
      value={name}
    >
      <span className="flex min-w-0 items-center gap-1.5">
        <ProfileGlyph aria-hidden="true" color={color} isDefault={isDefault} name={name} />
        <span className="truncate">{label}</span>
      </span>
    </DropdownMenuRadioItem>
  )
}
