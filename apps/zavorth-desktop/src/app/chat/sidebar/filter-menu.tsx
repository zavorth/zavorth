import { useStore } from '@nanostores/react'
import type { ReactElement } from 'react'

import { sessionDotClassName } from '@/app/chat/session-status-dot'
import { Button } from '@/components/ui/button'
import { Codicon } from '@/components/ui/codicon'
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { useI18n } from '@/i18n'
import { desktopGit } from '@/lib/desktop-git'
import { cn } from '@/lib/utils'
import {
  $sidebarCardRows,
  $sidebarFiltersActive,
  $sidebarGrouping,
  $sidebarListGroupIds,
  $sidebarOrdering,
  $sidebarPrFilter,
  $sidebarProfileFilter,
  $sidebarProjectFilter,
  $sidebarRowMeta,
  $sidebarShowAllSessions,
  $sidebarShowArchived,
  $sidebarStatusFilter,
  $sidebarViewCustomized,
  $sidebarWorkspaceNodeOpen,
  resetSidebarView,
  setSidebarCardRows,
  setSidebarGrouping,
  setSidebarOrdering,
  setSidebarShowAllSessions,
  setSidebarShowArchived,
  setWorkspaceNodesOpen,
  type SidebarGrouping,
  type SidebarOrdering,
  type SidebarRowMeta,
  toggleSidebarPrFilter,
  toggleSidebarProfileFilter,
  toggleSidebarProjectFilter,
  toggleSidebarRowMeta,
  toggleSidebarStatusFilter
} from '@/store/layout'
import {
  $profiles,
  $showAllProfiles,
  normalizeProfileKey,
  requestProfileCreate,
  toggleShowAllProfiles
} from '@/store/profile'
import { $profileRailVisible, toggleProfileRailVisible } from '@/store/profile-rail-prefs'
import { runImportProfileFlow } from '@/store/profile-share'
import { $projectTree } from '@/store/projects'
import type { PullRequestBucket } from '@/store/pull-requests'
import { $unreadFinishedSessionIds, markAllSessionsRead } from '@/store/session'
import type { SessionStatusBucket } from '@/store/session-dot-state'
import { $sessionsHaveCost } from '@/store/sidebar-archive'

interface FilterOption<T extends string = string> {
  dot?: string
  icon?: string
  id: T
  label: string
}

const SIDEBAR_GROUPING_OPTIONS: FilterOption<SidebarGrouping>[] = [
  { icon: 'clock', id: 'date', label: 'Updated' },
  { icon: 'root-folder', id: 'project', label: 'Project' },
  { icon: 'pulse', id: 'status', label: 'Status' },
  { icon: 'account', id: 'profile', label: 'Profile' }
]

const SIDEBAR_ORDERING_OPTIONS: FilterOption<SidebarOrdering>[] = [
  { icon: 'clock', id: 'updated', label: 'Updated' },
  { icon: 'add', id: 'created', label: 'Created' },
  { icon: 'pulse', id: 'status', label: 'Status' },
  { icon: 'symbol-numeric', id: 'tokens', label: 'Tokens' },
  { icon: 'credit-card', id: 'cost', label: 'Cost' },
  { icon: 'list-ordered', id: 'manual', label: 'Manual' }
]

const SIDEBAR_ROW_META_OPTIONS: FilterOption<SidebarRowMeta>[] = [
  { icon: 'clock', id: 'updated', label: 'Updated' },
  { icon: 'comment', id: 'preview', label: 'Preview' },
  { icon: 'symbol-numeric', id: 'tokens', label: 'Tokens' },
  { icon: 'credit-card', id: 'cost', label: 'Cost' },
  { icon: 'git-pull-request', id: 'pr', label: 'PR' },
  { icon: 'account', id: 'profile', label: 'Profile' }
]

const PULL_REQUEST_FILTERS: FilterOption<PullRequestBucket>[] = [
  { icon: 'git-pull-request', id: 'open', label: 'Open' },
  { icon: 'git-pull-request-draft', id: 'draft', label: 'Draft' },
  { icon: 'git-merge', id: 'merged', label: 'Merged' },
  { icon: 'git-pull-request-closed', id: 'closed', label: 'Closed' },
  { icon: 'circle-slash', id: 'none', label: 'No PR' }
]

const SESSION_STATUS_FILTERS: FilterOption<SessionStatusBucket>[] = [
  { dot: sessionDotClassName('needs-input'), id: 'needs-input', label: 'Needs input' },
  { dot: sessionDotClassName('working'), id: 'working', label: 'Working' },
  { dot: sessionDotClassName('unread'), id: 'unread', label: 'Unread' },
  { dot: sessionDotClassName('draft'), id: 'draft', label: 'Draft' },
  { dot: cn(sessionDotClassName('idle'), 'bg-(--ui-text-quaternary)'), id: 'idle', label: 'Idle' }
]

function OptionGlyph({ option }: { option: FilterOption }) {
  if (option.dot) {
    return <span aria-hidden="true" className={cn('shrink-0', option.dot)} />
  }

  return option.icon ? (
    <Codicon className="text-(--ui-text-tertiary)" name={option.icon} size="0.8125rem" />
  ) : null
}

const preventDismissal = (event: Event) => event.preventDefault()

function OptionCheckbox({
  checked,
  onCheck,
  option
}: {
  checked: boolean
  onCheck: () => void
  option: FilterOption
}) {
  return (
    <DropdownMenuCheckboxItem
      checked={checked}
      onSelect={event => {
        preventDismissal(event)
        onCheck()
      }}
    >
      <OptionGlyph option={option} />
      {option.label}
    </DropdownMenuCheckboxItem>
  )
}

function OptionRadio({ option }: { option: FilterOption }) {
  return (
    <DropdownMenuRadioItem onSelect={preventDismissal} value={option.id}>
      <OptionGlyph option={option} />
      {option.label}
    </DropdownMenuRadioItem>
  )
}

export function SidebarFilterMenu({ className }: { className?: string }): ReactElement {
  const { t } = useI18n()
  const activeGrouping = useStore($sidebarGrouping)
  const activeOrdering = useStore($sidebarOrdering)
  const activeRowMeta = useStore($sidebarRowMeta)
  const isCardRowsEnabled = useStore($sidebarCardRows)
  const isProfileRailVisible = useStore($profileRailVisible)
  const isShowingAllSessions = useStore($sidebarShowAllSessions)
  const activeStatusFilters = useStore($sidebarStatusFilter)
  const activeProjectFilters = useStore($sidebarProjectFilter)
  const activeProfileFilters = useStore($sidebarProfileFilter)
  const isShowingAllProfiles = useStore($showAllProfiles)
  const profileKeyList = useStore($profiles).map(profile => normalizeProfileKey(profile.name))
  const canNarrowByProfile = isShowingAllProfiles && profileKeyList.length > 1
  const activePrFilters = useStore($sidebarPrFilter)
  const isShowingArchived = useStore($sidebarShowArchived)
  const areFiltersActive = useStore($sidebarFiltersActive)
  const isViewCustomized = useStore($sidebarViewCustomized)
  const workspaceNodesOpenState = useStore($sidebarWorkspaceNodeOpen)
  const activeListGroupIds = useStore($sidebarListGroupIds)
  const projectList = useStore($projectTree)
  const hasSpendReported = useStore($sessionsHaveCost)
  const unreadSessionIds = useStore($unreadFinishedSessionIds)
  const hasPrIntegration = Boolean(desktopGit()?.review?.prList)

  const groupFoldIds =
    activeGrouping === 'project'
      ? projectList.map(item => item.id)
      : activeGrouping === 'date' || activeGrouping === 'status'
        ? activeListGroupIds
        : []

  const areAllGroupsCollapsed = groupFoldIds.length > 0 && groupFoldIds.every(id => workspaceNodesOpenState[id] === false)

  const localizedGroupings = SIDEBAR_GROUPING_OPTIONS.map(option =>
    option.id === 'profile' ? { ...option, label: t.sidebar.gatewayGroups.grouping } : option
  )

  const currentGroupingTitle = localizedGroupings.find(option => option.id === activeGrouping)?.label

  const visibleOrderingOptions = SIDEBAR_ORDERING_OPTIONS.filter(option => {
    if (option.id === 'manual') {
      return activeOrdering === 'manual'
    }
    return option.id !== 'cost' || hasSpendReported || activeOrdering === 'cost'
  })

  const visibleRowMetaOptions = SIDEBAR_ROW_META_OPTIONS.filter(option => {
    if (option.id === 'cost') {
      return hasSpendReported || activeRowMeta.includes('cost')
    }
    if (option.id === 'preview') {
      return isCardRowsEnabled
    }
    return option.id !== 'pr' || hasPrIntegration
  })

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          aria-label="Filters"
          className={cn(
            className,
            'data-[state=open]:bg-(--ui-control-active-background) data-[state=open]:text-foreground data-[state=open]:opacity-100',
            areFiltersActive && 'bg-(--ui-control-active-background) text-foreground opacity-100'
          )}
          size="icon-xs"
          type="button"
          variant="ghost"
        >
          <Codicon name="list-filter" size="0.75rem" />
        </Button>
      </DropdownMenuTrigger>

      <DropdownMenuContent align="start" className="min-w-52">
        <DropdownMenuGroup>
          <DropdownMenuSub>
            <DropdownMenuSubTrigger hideChevron>
              Grouping
              <span className="ml-auto flex items-center gap-1 pl-4 text-(--ui-text-tertiary)">
                {currentGroupingTitle}
                <Codicon name="chevron-right" size="1rem" />
              </span>
            </DropdownMenuSubTrigger>
            <DropdownMenuSubContent>
              <DropdownMenuRadioGroup
                onValueChange={value => setSidebarGrouping(value as SidebarGrouping)}
                value={activeGrouping}
              >
                {localizedGroupings.map(option => (
                  <OptionRadio key={option.id} option={option} />
                ))}
              </DropdownMenuRadioGroup>
            </DropdownMenuSubContent>
          </DropdownMenuSub>

          <DropdownMenuSub>
            <DropdownMenuSubTrigger>Ordering</DropdownMenuSubTrigger>
            <DropdownMenuSubContent>
              <DropdownMenuRadioGroup
                onValueChange={value => setSidebarOrdering(value as SidebarOrdering)}
                value={activeOrdering}
              >
                {visibleOrderingOptions.map(option => (
                  <OptionRadio key={option.id} option={option} />
                ))}
              </DropdownMenuRadioGroup>
            </DropdownMenuSubContent>
          </DropdownMenuSub>

          <DropdownMenuSub>
            <DropdownMenuSubTrigger>Show</DropdownMenuSubTrigger>
            <DropdownMenuSubContent>
              {visibleRowMetaOptions.map(option => (
                <OptionCheckbox
                  checked={activeRowMeta.includes(option.id)}
                  key={option.id}
                  onCheck={() => toggleSidebarRowMeta(option.id)}
                  option={option}
                />
              ))}
            </DropdownMenuSubContent>
          </DropdownMenuSub>

          {activeGrouping === 'project' && (
            <OptionCheckbox
              checked={isShowingAllSessions}
              onCheck={() => setSidebarShowAllSessions(!isShowingAllSessions)}
              option={{ icon: 'list-unordered', id: 'all-sessions', label: t.sidebar.projects.showAllSessions }}
            />
          )}

          <OptionCheckbox
            checked={isCardRowsEnabled}
            onCheck={() => setSidebarCardRows(!isCardRowsEnabled)}
            option={{ icon: 'inbox', id: 'card-rows', label: 'Inbox style' }}
          />

          <OptionCheckbox
            checked={isProfileRailVisible}
            onCheck={toggleProfileRailVisible}
            option={{ icon: 'organization', id: 'profile-rail', label: t.sidebar.profileRail }}
          />
        </DropdownMenuGroup>

        <DropdownMenuSeparator />

        <DropdownMenuGroup>
          <DropdownMenuLabel>Filters</DropdownMenuLabel>

          <DropdownMenuSub>
            <DropdownMenuSubTrigger>Status</DropdownMenuSubTrigger>
            <DropdownMenuSubContent>
              {SESSION_STATUS_FILTERS.map(option => (
                <OptionCheckbox
                  checked={activeStatusFilters.includes(option.id)}
                  key={option.id}
                  onCheck={() => toggleSidebarStatusFilter(option.id)}
                  option={option}
                />
              ))}
            </DropdownMenuSubContent>
          </DropdownMenuSub>

          {hasPrIntegration && (
            <DropdownMenuSub>
              <DropdownMenuSubTrigger>Pull request</DropdownMenuSubTrigger>
              <DropdownMenuSubContent>
                {PULL_REQUEST_FILTERS.map(option => (
                  <OptionCheckbox
                    checked={activePrFilters.includes(option.id)}
                    key={option.id}
                    onCheck={() => toggleSidebarPrFilter(option.id)}
                    option={option}
                  />
                ))}
              </DropdownMenuSubContent>
            </DropdownMenuSub>
          )}

          <DropdownMenuSub>
            <DropdownMenuSubTrigger>Profile</DropdownMenuSubTrigger>
            <DropdownMenuSubContent className="max-h-80 overflow-y-auto">
              {canNarrowByProfile && (
                <>
                  {profileKeyList.map(profileName => (
                    <OptionCheckbox
                      checked={activeProfileFilters.includes(profileName)}
                      key={profileName}
                      onCheck={() => toggleSidebarProfileFilter(profileName)}
                      option={{ icon: 'account', id: profileName, label: profileName }}
                    />
                  ))}
                  <DropdownMenuSeparator />
                </>
              )}
              <DropdownMenuItem onSelect={requestProfileCreate}>{t.profiles.newProfile}</DropdownMenuItem>
              <DropdownMenuItem onSelect={() => void runImportProfileFlow()}>
                {t.profiles.importProfile}
              </DropdownMenuItem>
            </DropdownMenuSubContent>
          </DropdownMenuSub>

          {projectList.length > 1 && (
            <DropdownMenuSub>
              <DropdownMenuSubTrigger>Project</DropdownMenuSubTrigger>
              <DropdownMenuSubContent className="max-h-80 overflow-y-auto">
                {projectList.map(project => (
                  <OptionCheckbox
                    checked={activeProjectFilters.includes(project.id)}
                    key={project.id}
                    onCheck={() => toggleSidebarProjectFilter(project.id)}
                    option={{
                      icon: project.isNoProject ? 'home' : 'root-folder',
                      id: project.id,
                      label: project.isNoProject ? t.sidebar.projects.home : project.label
                    }}
                  />
                ))}
              </DropdownMenuSubContent>
            </DropdownMenuSub>
          )}

          {(profileKeyList.length > 1 || isShowingAllProfiles) && (
            <OptionCheckbox
              checked={isShowingAllProfiles}
              onCheck={toggleShowAllProfiles}
              option={{ id: 'all-profiles', label: t.profiles.allProfiles }}
            />
          )}

          <OptionCheckbox
            checked={isShowingArchived}
            onCheck={() => setSidebarShowArchived(!isShowingArchived)}
            option={{ id: 'archived', label: 'Archived' }}
          />

          {isViewCustomized && (
            <DropdownMenuItem onSelect={resetSidebarView}>Reset to defaults</DropdownMenuItem>
          )}
        </DropdownMenuGroup>

        <DropdownMenuSeparator />

        {groupFoldIds.length > 0 && (
          <DropdownMenuItem onSelect={() => setWorkspaceNodesOpen(groupFoldIds, areAllGroupsCollapsed)}>
            {areAllGroupsCollapsed ? 'Expand all' : 'Collapse all'}
          </DropdownMenuItem>
        )}
        <DropdownMenuItem disabled={unreadSessionIds.length === 0} onSelect={markAllSessionsRead}>
          Mark all as read
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
