/**
 * Universal agent channel vocabulary.
 *
 * The channel set derives from the shared MESSAGE_CHANNELS platform contract
 * (a genuine cross-context contract that stays at the contracts root), so it
 * is owned by the execution context where the universal agent runtime lives.
 * The legacy runtime module re-exports it for compatibility; identity is
 * preserved.
 */

import { MESSAGE_CHANNELS } from '../../../../contracts/core/PlatformContract.js';

/**
 * The set of channels the universal agent runtime can converse over. Derived from
 * MESSAGE_CHANNELS so a newly registered platform is automatically a valid agent
 * channel; 'unknown' stays as the catch-all for unresolvable surfaces.
 */
export const UNIVERSAL_AGENT_CHANNELS = [...MESSAGE_CHANNELS, 'unknown'] as const;

export type UniversalAgentChannel = (typeof UNIVERSAL_AGENT_CHANNELS)[number];
