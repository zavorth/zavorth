/**
 * Bot Screen state — the desktop's CACHE of backend truth about the agent's
 * browser and who holds the wheel.
 *
 * Authority lives on the runtime: the lease holder, the epoch and whether a
 * browser session exists are all resolved server-side (fail-closed). This store
 * never decides anything; it reconciles what the socket told it, most recent
 * information last, and guards against a stale update overwriting a newer one.
 *
 * The epoch guard is the load-bearing invariant: the lease epoch is monotonic
 * on the server and every transition carries it, so a frame that arrives out of
 * order (a reconnect replaying an older lease, a late acquisition result after
 * a newer release) can never move the UI backwards.
 */

import { atom, computed } from 'nanostores'

import { revealTreePane } from '@/components/pane-shell/tree/store'
import { Codecs, persistentAtom } from '@/lib/persisted'
import type { ScreenLeaseHolder, ScreenStatusResult } from '@/lib/bot-screen-types'

export const BOT_SCREEN_PANE_ID = 'bot-screen'
const BOT_SCREEN_OPEN_KEY = 'zavorth.bot_screen.open'

export const $botScreenOpen = persistentAtom(BOT_SCREEN_OPEN_KEY, false, Codecs.bool)

export function openBotScreen(): void {
  $botScreenOpen.set(true)
  revealTreePane(BOT_SCREEN_PANE_ID)
}

export function closeBotScreen(): void {
  $botScreenOpen.set(false)
}

export function toggleBotScreen(): void {
  const next = !$botScreenOpen.get()
  $botScreenOpen.set(next)
  if (next) {
    revealTreePane(BOT_SCREEN_PANE_ID)
  }
}

/** What the viewer is doing right now. */
export type ScreenViewerPhase =
  | 'idle'
  | 'connecting'
  | 'live'
  | 'reconnecting'
  | 'unavailable'
  | 'taken-over'

export interface BotScreenState {
  /** Whether an agent browser session exists at all. */
  available: boolean
  /** Current holder, as last reported by a socket the store trusts. */
  holder: ScreenLeaseHolder
  /** Monotonic lease epoch. Older epochs are ignored on merge. */
  epoch: number
  /** Operator-facing reason for the last transition (from the lease). */
  reason: string | null
  /** True while the sibling frame socket holds a live screencast. */
  streaming: boolean
  /** This viewer's phase: transport state, not a decision. */
  phase: ScreenViewerPhase
  /** Latest frame as a data URL, or null before the first frame. */
  frameDataUrl: string | null
  /** Dimensions of the last frame — the coordinate space input is mapped into. */
  frameWidth: number
  frameHeight: number
  /** This viewer's identity once minted by `screen.observe`. */
  viewerId: string | null
  /** True when a takeover request is in flight (optimistic UI). */
  takingOver: boolean
  /** Transport error worth showing, not worth blocking on. */
  error: string | null
}

const INITIAL_STATE: BotScreenState = {
  available: false,
  holder: 'none',
  epoch: 0,
  reason: null,
  streaming: false,
  phase: 'idle',
  frameDataUrl: null,
  frameWidth: 0,
  frameHeight: 0,
  viewerId: null,
  takingOver: false,
  error: null
}

export const $botScreen = atom<BotScreenState>(INITIAL_STATE)

/** Narrow guard for wire values that claim to be a holder. */
export function isScreenLeaseHolder(value: unknown): value is ScreenLeaseHolder {
  return value === 'human' || value === 'agent' || value === 'none' || value === null
}

/**
 * True when this viewer may send input: the wheel is held by a human AND this
 * viewer is the one that took it. The runtime enforces this too (input from a
 * non-holder is ignored and warn-logged); the UI only uses this to pick which
 * affordances to advertise.
 */
export const $canDrive = computed($botScreen, (state) => {
  return state.holder === 'human' && state.viewerId !== null && state.phase === 'live'
})

/** True while there is nothing to look at — no session and no live stream. */
export const $screenUnavailable = computed($botScreen, (state) => {
  return !state.available && state.phase !== 'live'
})

/**
 * Applies a `screen.status` result from the JSON-RPC socket. The status is the
 * AUTHORITATIVE snapshot — it carries the holder and the epoch, so a fresh
 * status claims them exactly as a lease transition would. A status whose epoch
 * is older than what the store already holds can only enrich availability.
 */
export function applyScreenStatus(status: ScreenStatusResult): void {
  const current = $botScreen.get()
  if (status.epoch < current.epoch) {
    // Stale status: keep the newer truth, but let availability enrich it.
    mergeBotScreen({ available: status.available || current.available })
    return
  }
  const holder: ScreenLeaseHolder = status.holder === null ? 'none' : status.holder
  mergeBotScreen({
    available: status.available,
    streaming: status.streaming,
    error: null,
    holder,
    epoch: status.epoch,
    reason: status.reason,
    phase:
      status.available && status.streaming
        ? 'live'
        : status.available
          ? current.phase === 'live'
            ? 'live'
            : 'connecting'
          : 'unavailable'
  })
}

/**
 * Reads the current snapshot, merges a patch, writes it back. `atom.set()`
 * stores its argument as-is (it does NOT treat a function as an updater), so
 * every mutation here reads first and writes a complete object — the shape
 * that is correct against the installed nanostores, and explicit enough that
 * no reader has to guess whether an updater was involved.
 */
function mergeBotScreen(patch: Partial<BotScreenState>): void {
  const current = $botScreen.get()
  $botScreen.set({ ...current, ...patch })
}

/**
 * Applies a lease transition that arrived on the sibling socket. The epoch
 * guard is absolute: only a strictly newer epoch can move holder/reason.
 */
export function applyScreenLease(
  holder: ScreenLeaseHolder,
  epoch: number,
  reason: string | null
): void {
  const current = $botScreen.get()
  if (epoch < current.epoch) {
    return // An older transition can never overwrite a newer one.
  }
  mergeBotScreen({ holder, epoch, reason })
}

/** Records the outcome of `screen.lease.acquire` / `.release` (also epoch-guarded). */
export function applyScreenLeaseCommand(
  holder: ScreenLeaseHolder,
  epoch: number,
  options: { viewerId?: string | null } = {}
): void {
  const current = $botScreen.get()
  if (epoch < current.epoch) {
    mergeBotScreen({ takingOver: false })
    return
  }
  mergeBotScreen({
    holder,
    epoch,
    takingOver: false,
    viewerId: options.viewerId !== undefined ? options.viewerId : current.viewerId
  })
}

/** Sets the viewer identity minted by `screen.observe`. */
export function setScreenViewerId(viewerId: string): void {
  mergeBotScreen({ viewerId })
}

/** Stores the latest frame. Frames never carry epoch — they are pure pixels. */
export function applyScreenFrame(frameDataUrl: string, width: number, height: number): void {
  mergeBotScreen({ frameDataUrl, frameWidth: width, frameHeight: height, phase: 'live' })
}

/** Sets the transport phase (connecting / live / reconnecting / unavailable). */
export function setScreenPhase(phase: ScreenViewerPhase): void {
  mergeBotScreen({ phase })
}

/** Records a takeover request as in flight (optimistic) or clears it. */
export function setScreenTakingOver(takingOver: boolean): void {
  mergeBotScreen({ takingOver })
}

/** Records a transport-level message worth showing the operator. */
export function setScreenError(error: string | null): void {
  mergeBotScreen({ error })
}

/** Clears the cached frame (session closed or the socket went away). */
export function clearScreenFrame(): void {
  mergeBotScreen({ frameDataUrl: null, streaming: false })
}

/** Full reset for a window switch — nothing survives a re-home. */
export function resetBotScreen(): void {
  $botScreen.set(INITIAL_STATE)
}