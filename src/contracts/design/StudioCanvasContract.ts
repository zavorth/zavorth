/**
 * Shared bounds for the Studio canvas document wire.
 *
 * The control socket, the projection, and the renderer all describe the same
 * document; a bound that only one of them knew would let a write pass the door
 * and arrive unusable at the pane.
 */
export const STUDIO_CANVAS_DOCUMENT_MAX_CHARS = 2_000_000;

/** The longest design brief the Studio generation door accepts. */
export const STUDIO_CANVAS_PROMPT_MAX_CHARS = 8_000;
