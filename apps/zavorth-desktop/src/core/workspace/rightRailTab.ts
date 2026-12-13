/**
 * Right-rail pane tab identity, owned by core workspace state.
 *
 * Layout stores persist the active tab and the preview pane renders it, so
 * the type lives with the state (ADR-058 Fase 5) instead of forcing core to
 * import from presentation. DevPreviewPane re-exports it for existing
 * presentation importers.
 */
export type RightRailTab =
  | 'feed'
  | 'browser'
  | 'screen'
  | 'sources'
  | 'files'
  | 'changes'
  | 'terminal'
  | 'studio'
  | 'session'
  | 'watches'
  | 'widget';
