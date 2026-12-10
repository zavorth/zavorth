import type { KeybindingAction } from '@/core/settings/KeybindingsBus';

export type TipSide = 'bottom' | 'left' | 'right' | 'top';

/**
 * The ambient tips the app may show. Each id is stable forever: it is the
 * persistence key for "already shown" and "dismissed for good".
 */
export type TipId =
  | 'new-session'
  | 'command-palette'
  | 'profiles'
  | 'composer-mentions'
  | 'right-pane'
  | 'kanban';

export interface TipDef {
  /** Persistence key for a hard close. Stable forever — renaming forgets it. */
  readonly id: TipId;
  /** Keybind action whose live combo the bubble prints, when the tip has one. */
  readonly keybind?: KeybindingAction;
  /** Preferred side of the anchor. Flips at a viewport edge like any popover. */
  readonly side: TipSide;
  /** Candidate anchors, best first. The first visible one wins. */
  readonly targets: readonly string[];
}

/**
 * What the app tells you about itself when it is quiet.
 *
 * Data only. The words live in i18n under `tips.items.<id>`, keyed by the same
 * id. Targets are durable `data-testid` handles the shell already publishes;
 * a tip whose anchors are all absent simply is not a candidate this time
 * round, so a tip about a pane the operator keeps closed costs nothing.
 */
export const TIP_CATALOG: readonly TipDef[] = [
  {
    id: 'new-session',
    keybind: 'newSession',
    side: 'right',
    targets: ['[data-testid="sessions-sidebar"]'],
  },
  {
    id: 'command-palette',
    keybind: 'commandPalette',
    side: 'right',
    targets: ['[data-testid="sessions-sidebar"]'],
  },
  {
    id: 'profiles',
    side: 'right',
    targets: ['[data-testid="sidebar-profile-trigger"]'],
  },
  {
    id: 'composer-mentions',
    side: 'top',
    targets: ['[data-testid="composer-card"]', '[data-testid="composer-input"]'],
  },
  {
    id: 'right-pane',
    keybind: 'toggleRightPanel',
    side: 'bottom',
    targets: ['[data-testid="titlebar-toggle-right-rail"]'],
  },
  {
    id: 'kanban',
    side: 'bottom',
    targets: ['[data-testid="titlebar-kanban-trigger"]'],
  },
];
