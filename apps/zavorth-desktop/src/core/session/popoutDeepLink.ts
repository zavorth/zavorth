/**
 * A chat popout is the same renderer booted with `?popout=1&session=<id>`.
 * Parsing stays a pure function so the shell can apply the target only when the
 * id is real and the window was actually opened as a popout.
 */

export interface PopoutDeepLink {
  readonly popout: boolean;
  readonly sessionId: string | null;
}

export function parsePopoutDeepLink(search: string): PopoutDeepLink {
  const params = new URLSearchParams(search);
  const sessionId = params.get('session')?.trim() ?? '';
  return {
    popout: params.get('popout') === '1',
    sessionId: sessionId ? sessionId : null,
  };
}
