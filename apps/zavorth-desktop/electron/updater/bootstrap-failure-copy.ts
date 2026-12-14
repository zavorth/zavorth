/**
 * User-facing copy for a failed first-run install (bootstrap) and for a
 * boot failure the native recovery dialog shows verbatim: a plain lead
 * sentence naming the step in everyday words and what to do next, with
 * the raw error on a trailing "Details:" line. Pure module.
 */

/** Manifest stage name -> everyday label. Unknown names fall back to humanizeStageName. */
export const BOOTSTRAP_STAGE_LABELS: ReadonlyMap<string, string> = new Map([
  ['uv', 'Package installer'],
  ['git', 'Git'],
  ['node', 'Node.js'],
  ['system-packages', 'System packages'],
  ['repository', 'Zavorth source code'],
  ['python', 'Python runtime'],
  ['venv', 'Python environment'],
  ['dependencies', 'Python packages'],
  ['node-deps', 'Browser tool packages'],
  ['desktop', 'Desktop app build'],
  ['platform-sdks', 'Platform tools'],
  ['configure', 'Settings'],
  ['config-templates', 'Settings templates'],
  ['path', 'Zavorth command'],
  ['gateway', 'Zavorth service'],
  ['bootstrap-marker', 'Finishing touches'],
  ['prerequisites', 'System prerequisites'],
  ['python-deps', 'Python packages'],
  ['config', 'Settings'],
  ['setup', 'Settings'],
  ['complete', 'Finishing touches'],
]);

/** `system-packages` -> `System packages`. */
export function humanizeStageName(stage: string): string {
  const words = stage.replace(/[-_]+/g, ' ').trim();
  return words ? words.charAt(0).toUpperCase() + words.slice(1) : '';
}

export function bootstrapStageLabel(stage: string | null | undefined): string | null {
  if (!stage) {
    return null;
  }
  return BOOTSTRAP_STAGE_LABELS.get(stage) ?? humanizeStageName(stage);
}

const BOOTSTRAP_FAILURE_REMEDY =
  'Common causes: no internet connection, antivirus blocking the installer, or another copy of Zavorth running. ' +
  'Close other Zavorth windows and choose Reload and retry; if it fails again, open the logs and send them to support.';

/** Build the message for a failed bootstrap: plain lead + remedy + Details. */
export function describeBootstrapFailure(failedStage: string | null | undefined, rawError: unknown): string {
  const label = bootstrapStageLabel(failedStage);
  const lead = label
    ? `Setting up Zavorth stopped during the '${label}' step.`
    : 'Setting up Zavorth stopped before it could finish.';
  const details =
    rawError instanceof Error
      ? rawError.message.trim() || 'unknown error'
      : typeof rawError === 'string' && rawError.trim()
        ? rawError.trim()
        : 'unknown error';

  return `${lead} ${BOOTSTRAP_FAILURE_REMEDY}\nDetails: ${details}`;
}

/** Message for an installed Zavorth with a piece missing; points at Repair. */
export function missingInstallPartMessage(whatIsMissing: string): string {
  return (
    "Part of Zavorth's installation is missing (it may have been deleted or quarantined by antivirus). " +
    'Choose Repair install below to put it back — your chats and settings are not affected. ' +
    `Details: ${whatIsMissing}`
  );
}
