/**
 * Universal agent channel vocabulary.
 *
 * The channel set derives from the shared MESSAGE_CHANNELS platform contract,
 * so it lives here where every bounded context can read it. The runtime module
 * re-exports it for compatibility; identity is preserved.
 */

import { MESSAGE_CHANNELS } from '../core/PlatformContract.js';

/**
 * The set of channels the universal agent runtime can converse over. Derived from
 * MESSAGE_CHANNELS so a newly registered platform is automatically a valid agent
 * channel; 'unknown' stays as the catch-all for unresolvable surfaces.
 */
export const UNIVERSAL_AGENT_CHANNELS = [...MESSAGE_CHANNELS, 'unknown'] as const;

export type UniversalAgentChannel = (typeof UNIVERSAL_AGENT_CHANNELS)[number];
