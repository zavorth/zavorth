export type ShellNoticeKind = 'setup' | 'info';

export function resolveShellNotice(input: {
  showRuntimeSetup: boolean;
  showNotice: boolean;
  notice: string;
}): ShellNoticeKind | null {
  if (input.showRuntimeSetup) return 'setup';
  if (input.showNotice && input.notice.trim().length > 0) return 'info';
  return null;
}

/** Info notices clear themselves; runtime setup persists until resolved. */
export const SHELL_NOTICE_AUTO_DISMISS_MS = 6000;
