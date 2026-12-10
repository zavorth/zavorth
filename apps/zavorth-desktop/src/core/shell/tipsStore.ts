import { atom, computed } from 'nanostores';
import {
  persistBoolean,
  persistString,
  persistStringArray,
  readJson,
  storedBoolean,
  storedString,
  storedStringArray,
  writeJson,
} from '@/lib/storage';
import type { KeybindingAction } from '@/core/settings/KeybindingsBus';
import { setToursEnabled } from '@/core/shell/guidedTourStore';
import { TIP_CATALOG, type TipId, type TipSide } from '@/lib/tips/catalog';

const ENABLED_KEY = 'zavorth.guidance.tips_rotation.v1';
const RETIRED_KEY = 'zavorth.guidance.tips_retired.v1';
const LAST_KEY = 'zavorth.guidance.tips_last.v1';
const NEXT_AT_KEY = 'zavorth.guidance.tips_next.v1';
const SHOWN_AT_KEY = 'zavorth.guidance.tips_shown_at.v1';
const LIFETIME_KEY = 'zavorth.guidance.tutorials_lifetime.v1';

/** Hours, not minutes. A handful of tips should take weeks to walk. */
const COOLDOWN_MS = 6 * 60 * 60_000;

/** Tutorials retire once, a month after first desktop use. */
const INTRO_PERIOD_MS = 30 * 24 * 60 * 60_000;

export interface ActiveTip {
  /** Keybind action id whose live combo the bubble prints. */
  readonly keybind?: KeybindingAction;
  readonly side: TipSide;
  /** Candidate anchors, best first — re-resolved while the bubble is up. */
  readonly targets: readonly string[];
  readonly text: string;
  /** Catalog id of the tip on screen. */
  readonly tipId: TipId;
  readonly title?: string;
}

function readShownAt(): Record<string, number> {
  const value = readJson<Record<string, number>>(SHOWN_AT_KEY);
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return {};
  }

  return Object.fromEntries(
    Object.entries(value).filter(
      (entry): entry is [string, number] => typeof entry[1] === 'number' && Number.isFinite(entry[1]),
    ),
  );
}

function readNextTipAt(): null | number {
  const value = readJson<number | null>(NEXT_AT_KEY);
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

/**
 * In-app tips — the app pointing at itself.
 *
 * The switch is the whole feature and it is on by default. The pacing is what
 * earns the default: a settling delay per launch, then a six-hour cooldown
 * persisted across launches. A tip shown once is never offered again; the
 * retired ledger is the hard close ("never again"), while the seen ledger
 * covers both a close and a timer running out.
 *
 * The switch mirrors to the gateway when a gateway consumer exists; today the
 * rotation is renderer-owned, so the persisted atom is the single source of
 * truth.
 */
export const $tipsEnabled = atom<boolean>(storedBoolean(ENABLED_KEY, true));
export const $retiredTips = atom<readonly string[]>(storedStringArray(RETIRED_KEY));
export const $lastTipId = atom<null | string>(storedString(LAST_KEY));
export const $nextTipAt = atom<null | number>(readNextTipAt());
export const $tipShownAt = atom<Record<string, number>>(readShownAt());
export const $activeTip = atom<ActiveTip | null>(null);

/** Catalog tips a reset would bring back: retired or already shown, counted once. */
export const $spentTipCount = computed([$retiredTips, $tipShownAt], (retired, shownAt) => {
  const ids = new Set<string>([...retired, ...Object.keys(shownAt)]);
  return TIP_CATALOG.filter((def) => ids.has(def.id)).length;
});

export function setTipsEnabled(enabled: boolean): void {
  if (!enabled) {
    $activeTip.set(null);
  }

  $tipsEnabled.set(enabled);
  persistBoolean(ENABLED_KEY, enabled);
}

/** Forget every sighting and un-retire everything: a fresh lap. */
export function resetTips(): void {
  $retiredTips.set([]);
  $tipShownAt.set({});
  $lastTipId.set(null);
  $nextTipAt.set(null);
  persistStringArray(RETIRED_KEY, []);
  writeJson(SHOWN_AT_KEY, {});
  persistString(LAST_KEY, null);
  writeJson(NEXT_AT_KEY, null);
}

/** Put a tip on screen, replacing whatever was there, and start the cooldown. */
export function showTip(tip: ActiveTip): void {
  $lastTipId.set(tip.tipId);
  persistString(LAST_KEY, tip.tipId);

  const shownAt = { ...$tipShownAt.get(), [tip.tipId]: Date.now() };
  $tipShownAt.set(shownAt);
  writeJson(SHOWN_AT_KEY, shownAt);

  const nextAt = Date.now() + COOLDOWN_MS;
  $nextTipAt.set(nextAt);
  writeJson(NEXT_AT_KEY, nextAt);
  $activeTip.set(tip);
}

/** Soft close: this one has had its moment, the rotation carries on. */
export function dismissTip(): void {
  $activeTip.set(null);
}

/** Hard close: retire the catalog tip behind the bubble for good. */
export function retireActiveTip(): void {
  const tipId = $activeTip.get()?.tipId;

  if (tipId && !$retiredTips.get().includes(tipId)) {
    const retired = [...$retiredTips.get(), tipId];
    $retiredTips.set(retired);
    persistStringArray(RETIRED_KEY, retired);
  }

  $activeTip.set(null);
}
interface TutorialLifetime {
  readonly autoDisabled: boolean;
  readonly startedAt: number;
}

/**
 * Retire tutorials once, after a month since first desktop use.
 *
 * Read through storage so another window's completed retirement cannot be
 * replayed over a later manual re-enable. Settings can turn either feature
 * back on.
 */
export function checkTutorialLifetime(now = Date.now()): void {
  const stored = readJson<TutorialLifetime>(LIFETIME_KEY);

  if (stored?.autoDisabled === true) {
    return;
  }

  let startedAt = stored?.startedAt;

  if (typeof startedAt !== 'number' || !Number.isFinite(startedAt) || startedAt <= 0) {
    // Older installs already have a tip ledger. Use its earliest valid date
    // instead of giving experienced users another month after this update.
    startedAt = Object.values($tipShownAt.get()).reduce(
      (earliest, shownAt) =>
        Number.isFinite(shownAt) && shownAt > 0 && shownAt < earliest ? shownAt : earliest,
      now,
    );
    writeJson(LIFETIME_KEY, { autoDisabled: false, startedAt });
  }

  if (now - startedAt < INTRO_PERIOD_MS) {
    return;
  }

  writeJson(LIFETIME_KEY, { autoDisabled: true, startedAt });
  setTipsEnabled(false);
  setToursEnabled(false);
}
