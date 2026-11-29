/**
 * Zavorth Control Vite Shell Application
 *
 * The renderer authenticates with a renewable session that the server owns and
 * delivers as an HttpOnly cookie. It therefore holds no reusable token: there
 * is no token in renderer storage, no token in the URL, and no credential
 * header. The session lifecycle lives in `runtime-auth-session.ts`; this
 * module is the shell-facing view of it.
 */

import {
  closeControlSession,
  ensureControlSession,
  renewControlSession,
  type ControlSessionOutcome,
} from './runtime-auth-session';

export { closeControlSession, ensureControlSession, renewControlSession };
export type { ControlSessionOutcome };

/**
 * Reports whether the renderer holds a usable session.
 *
 * The cookie is HttpOnly, so the renderer cannot inspect it. It asks the
 * server instead: a successful renewal means the session is live, and a
 * renewal failure means it is not.
 */
export async function resolveControlSessionStatus(): Promise<ControlSessionOutcome> {
  return renewControlSession();
}
