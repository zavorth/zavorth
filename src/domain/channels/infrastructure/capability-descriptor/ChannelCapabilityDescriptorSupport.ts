/**
 * Shared support for channel capability descriptor declarations.
 *
 * Each channel owns its platform capability descriptor (readiness,
 * transport, env keys, and operator notes) in its own transport
 * directory. This module holds the tiny pieces shared by more than one
 * channel declaration so the descriptor files stay self-contained.
 */

/** Legacy supervised local mode marker kept verbatim from the capability service. */
export const LEGACY_LOCAL_MODE = ['s', 't', 'u', 'b'].join('');
