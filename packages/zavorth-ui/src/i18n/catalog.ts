/**
 * English catalogue — the source of truth for every user-facing string.
 *
 * Keys are flat and dotted. A flat catalogue is cheaper to keep in sync
 * across dozens of locales than a nested tree, and it still gives the
 * compiler the full key union, so a typo in a key is a type error.
 *
 * Placeholders use `{name}`. A placeholder that is missing at runtime is left
 * untouched on purpose: a visible `{count}` tells the operator that a string
 * is incomplete, while an empty gap tells them nothing.
 */
export const EN_MESSAGES = {
  'action.approve': 'Approve',
  'action.cancel': 'Cancel',
  'action.close': 'Close',
  'action.copy': 'Copy',
  'action.deny': 'Deny',
  'action.dismiss': 'Dismiss',
  'action.open': 'Open',
  'action.retry': 'Retry',
  'approval.command': 'Command',
  'approval.expires': 'Expires',
  'approval.reason': 'Reason',
  'approval.requestedBy': 'Requested by',
  'approval.risk': 'Risk',
  'approval.title': 'Approval required',
  'common.empty': 'Nothing here yet',
  'common.error': 'Something went wrong',
  'common.loading': 'Loading',
  'common.unknown': 'Unknown',
  'host.capability.desktopOnly': 'This action needs the desktop app',
  'host.capability.openDashboard': 'Open in the dashboard',
  'menu.close': 'Close menu',
  'menu.open': 'Open menu',
  'risk.critical': 'Critical',
  'risk.high': 'High',
  'risk.low': 'Low',
  'risk.medium': 'Medium',
  'risk.safe': 'Safe',
  'risk.unknown': 'Unknown',
} as const;

/** Every key the product can ask for. */
export type MessageKey = keyof typeof EN_MESSAGES;

/** Values that can be interpolated into a message. */
export type MessageValues = Readonly<Record<string, string | number>>;
