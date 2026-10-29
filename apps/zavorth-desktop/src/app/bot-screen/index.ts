/**
 * Bot Screen module entry.
 *
 * The live view of the agent's browser plus the operator's wheel — the Zavorth
 * desktop's counterpart of the hermes desktop's Screen panel.
 *
 * Layers, in dependency order:
 *   - `@/lib/bot-screen-types`     wire contracts + pure narrowing + the
 *                                  CSS→frame coordinate mapping (no state)
 *   - `@/store/bot-screen`         the epoch-guarded cache of backend truth
 *   - `@/lib/bot-screen-connection` ticket minting, sibling socket, reconnect
 *   - this pane                    the frame, the wheel, the status chips
 *
 * State lives with its authority: the runtime owns the lease, and every piece
 * of renderer state here is a cache of that truth. Nothing in this module
 * decides whether the operator may drive — it only paints what the runtime said.
 */

export { BotScreenPane } from './BotScreenPane'
export type { BotScreenPaneProps } from './BotScreenPane'
