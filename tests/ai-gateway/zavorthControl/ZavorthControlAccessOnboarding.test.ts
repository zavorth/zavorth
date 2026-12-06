import { readFileSync } from 'fs';
import { join, resolve } from 'path';

/**
 * The operator surface authenticates with a renewable server-owned session. The
 * renderer never extracts, stores or forwards a reusable token, and the served
 * dashboard owns the onboarding and approval visual contract.
 */
const shellAuthSrc = resolve(__dirname, '../../../apps/zavorth-desktop/src/core/auth');
const dashboardRoot = resolve(__dirname, '../../../assets/zavorth-control');
const dashboardStyles = resolve(__dirname, '../../../assets/zavorth-control/styles');

describe('ZavorthControl access and onboarding', () => {
  it('scrubs a legacy token from the address bar and never persists a reusable credential', () => {
    const authSession = readFileSync(join(shellAuthSrc, 'RuntimeBrowserSession.ts'), 'utf8');

    expect(authSession).toContain('scrubLegacyTokenFromLocation');
    expect(authSession).toContain("url.searchParams.delete('token')");
    expect(authSession).toContain("hashParams.delete('token')");
    expect(authSession).toContain("window.history.replaceState(null, '', url.toString())");
    expect(authSession).toContain("credentials: 'same-origin'");
    expect(authSession).toContain("CONTROL_SESSION_OPEN_PATH = '/api/session'");
    expect(authSession).toContain("CONTROL_SESSION_RENEW_PATH = '/api/session/renew'");

    // A reusable token must not survive in renderer storage.
    expect(authSession).not.toContain('sessionStorage');
    expect(authSession).not.toContain('localStorage');
  });

  it('keeps premium access/onboarding/approval classes in the scoped visual contract', () => {
    const css = readFileSync(join(dashboardStyles, 'chat.css'), 'utf8');

    for (const className of [
      'first-run-setup-message',
      'compose-dock__progress-pill',
      'compose-dock__stop',
    ]) {
      expect(css).toContain(`.${className}`);
    }

    expect(css).toContain('.terminal-view:not(.is-empty) .first-run-setup-message');
    expect(css).toContain('var(--b-error)');
  });

  it('ships a dashboard document that carries no credential material', () => {
    const html = readFileSync(join(dashboardRoot, 'index.html'), 'utf8');

    // The document is public markup: a token must never be embedded in it, and
    // the renderer must not keep one in browser storage.
    expect(html).not.toMatch(/sessionStorage|localStorage/iu);
    expect(html).not.toMatch(/[?&#]token=/iu);
    expect(html).not.toContain('ZAVORTH_WEB_AUTH_TOKEN');
  });
});
