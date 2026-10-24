export type TipSide = 'bottom' | 'left' | 'right' | 'top'

export interface TipDef {
  id: TipId
  keybind?: string
  side: TipSide
  targets: readonly string[]
}

export type TipId =
  | 'artifacts'
  | 'command-palette'
  | 'composer-mentions'
  | 'cron'
  | 'messaging'
  | 'new-session'
  | 'profiles'
  | 'right-pane'
  | 'skills'

export const TIP_CATALOG: readonly TipDef[] = [
  { id: 'new-session', keybind: 'session.new', side: 'right', targets: ['[data-tour="sidebar-nav-new-session"]'] },
  { id: 'skills', keybind: 'nav.skills', side: 'right', targets: ['[data-tour="sidebar-nav-skills"]'] },
  { id: 'messaging', keybind: 'nav.messaging', side: 'right', targets: ['[data-tour="sidebar-nav-messaging"]'] },
  { id: 'artifacts', keybind: 'nav.artifacts', side: 'right', targets: ['[data-tour="sidebar-nav-artifacts"]'] },
  { id: 'cron', keybind: 'nav.cron', side: 'right', targets: ['[data-tour="sidebar-nav-cron"]'] },
  { id: 'command-palette', keybind: 'nav.commandPalette', side: 'right', targets: ['[data-tour="sessions-sidebar"]'] },
  { id: 'profiles', keybind: 'profile.next', side: 'right', targets: ['[data-tour="profile-rail"]'] },
  { id: 'composer-mentions', side: 'top', targets: ['[data-tour="composer"]'] },
  { id: 'right-pane', keybind: 'view.toggleRightSidebar', side: 'bottom', targets: ['[data-tour="right-pane-toggle"]'] }
]
