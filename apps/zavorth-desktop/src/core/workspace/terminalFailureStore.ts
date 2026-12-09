import { atom } from 'nanostores';
import { attachPinToComposer } from './previewOverlayStore';

export interface TerminalFailureNotice {
  readonly id: string;
  readonly exitCode: number;
  readonly excerpt: string;
  readonly cwd: string;
  readonly detectedAt: number;
}

export const $terminalFailureNotice = atom<TerminalFailureNotice | null>(null);

export function reportTerminalFailure(input: {
  readonly exitCode: number;
  readonly excerpt: string;
  readonly cwd?: string;
}): void {
  if (input.exitCode === 0) {
    $terminalFailureNotice.set(null);
    return;
  }
  const cleanExcerpt = input.excerpt.trim().slice(-2000);
  if (!cleanExcerpt) return;
  $terminalFailureNotice.set({
    id: `term-fail-${Date.now()}`,
    exitCode: input.exitCode,
    excerpt: cleanExcerpt,
    cwd: input.cwd ?? '',
    detectedAt: Date.now(),
  });
}

export function dismissTerminalFailure(): void {
  $terminalFailureNotice.set(null);
}

/**
 * Attaches the captured terminal failure output to the active Composer so the
 * operator can ask the agent to diagnose and fix it with one click.
 */
export function sendTerminalFailureToComposer(): boolean {
  const notice = $terminalFailureNotice.get();
  if (!notice) return false;

  attachPinToComposer({
    id: notice.id,
    number: 1,
    note: `Terminal command exited with code ${notice.exitCode}${notice.cwd ? ` in ${notice.cwd}` : ''}:\n\`\`\`\n${notice.excerpt}\n\`\`\``,
    kind: 'area',
    pageTitle: `Terminal error (exit ${notice.exitCode})`,
    identity: {
      selector: 'terminal',
      tagName: 'terminal-failure',
    },
  });

  $terminalFailureNotice.set(null);
  return true;
}
