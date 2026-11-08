// Shared between the sign-in popup's callback document and the tab that opened it.

/**
 * localStorage key prefix the callback writes its result under, followed by
 * the sign-in's state. The opener tab hears it as a `storage` event.
 */
export const ZAVORTH_ID_CALLBACK_KEY_PREFIX = "zavorth.zavorthId.callback.";
/** The callback route, relative to the Control UI base path. */
export const ZAVORTH_ID_CALLBACK_PATH = "/zavorth-id/callback";

/** What the callback page hands back: the issuer's code or error for a state. */
export type ZavorthIdCallbackMessage = {
  state: string | null;
  code: string | null;
  error: string | null;
};
