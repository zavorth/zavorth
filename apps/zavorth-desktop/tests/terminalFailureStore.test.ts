import { describe, expect, it } from 'vitest';
import {
  $terminalFailureNotice,
  dismissTerminalFailure,
  reportTerminalFailure,
  sendTerminalFailureToComposer,
} from '../src/core/workspace/terminalFailureStore';
import { $pendingPinAttachments } from '../src/core/workspace/previewOverlayStore';

describe('terminalFailureStore (Wave 2 — Terminal Failure Banner)', () => {
  it('records non-zero exits and sends the formatted excerpt to the composer with one click', () => {
    $pendingPinAttachments.set([]);
    dismissTerminalFailure();

    reportTerminalFailure({
      exitCode: 1,
      excerpt: 'Error: TS2304 Cannot find name "foo"',
      cwd: 'c:/DEV WORKSPACE/Projetos/Zavorth',
    });

    const notice = $terminalFailureNotice.get();
    expect(notice?.exitCode).toBe(1);
    expect(notice?.excerpt).toContain('TS2304');

    const sent = sendTerminalFailureToComposer();
    expect(sent).toBe(true);
    expect($terminalFailureNotice.get()).toBeNull();
    expect($pendingPinAttachments.get().length).toBe(1);
    expect($pendingPinAttachments.get()[0]?.note).toContain('TS2304');
  });

  it('ignores exit code 0 and clears any previous failure banner', () => {
    reportTerminalFailure({ exitCode: 2, excerpt: 'fatal error' });
    expect($terminalFailureNotice.get()).not.toBeNull();
    reportTerminalFailure({ exitCode: 0, excerpt: 'ok' });
    expect($terminalFailureNotice.get()).toBeNull();
  });
});
