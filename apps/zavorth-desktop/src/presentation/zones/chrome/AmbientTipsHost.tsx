import { useEffect, useState } from 'react';
import { useStore } from '@nanostores/react';
import type { MessageKey } from '@zavorth/ui';
import { useTranslator } from '@zavorth/ui';
import { isStreamingStore } from '@/core/session/SessionBus';
import {
  $activeTip,
  $lastTipId,
  $nextTipAt,
  $retiredTips,
  $tipShownAt,
  $tipsEnabled,
  checkTutorialLifetime,
  dismissTip,
  showTip,
} from '@/core/shell/tipsStore';
import { resolveTipAnchor } from '@/lib/tips/anchor';
import { TIP_CATALOG, type TipId } from '@/lib/tips/catalog';
import { nextTip } from '@/lib/tips/rotation';
import { AmbientTipBubble } from './AmbientTipBubble';
import './ambient-tips.css';

const TICK_MS = 30_000;
/** Nothing in the first stretch of a launch, however long the cooldown says
 *  it has been: you opened the app to do a thing, and the tip can wait until
 *  you have done it. Jittered so it is not the same beat every time. */
const SETTLE_MIN_MS = 5 * 60_000;
const SETTLE_SPREAD_MS = 5 * 60_000;
/** Typing is the clearest "I'm busy" signal the renderer gets for free. */
const TYPING_GRACE_MS = 5_000;
/** How long a tip stays before it steps aside for the rotation. */
const LINGER_MS = 22_000;
const ANCHOR_POLL_MS = 1_000;

/** Anything on screen a tip would be talking over. The tour is a second accent
 *  bubble at once if it is not listed here. */
const BLOCKING_SURFACES =
  '[role="dialog"],[role="alertdialog"],[role="menu"],[role="listbox"],[data-overlay-surface],[data-onboarding-surface],[data-testid="guided-tour-overlay"]';

const TIP_COPY_KEYS: Readonly<
  Record<TipId, { readonly title: MessageKey; readonly text: MessageKey }>
> = {
  'new-session': {
    title: 'tips.items.new-session.title',
    text: 'tips.items.new-session.text',
  },
  'command-palette': {
    title: 'tips.items.command-palette.title',
    text: 'tips.items.command-palette.text',
  },
  profiles: {
    title: 'tips.items.profiles.title',
    text: 'tips.items.profiles.text',
  },
  'composer-mentions': {
    title: 'tips.items.composer-mentions.title',
    text: 'tips.items.composer-mentions.text',
  },
  'right-pane': {
    title: 'tips.items.right-pane.title',
    text: 'tips.items.right-pane.text',
  },
  kanban: {
    title: 'tips.items.kanban.title',
    text: 'tips.items.kanban.text',
  },
};

function appIsQuiet(lastTypedAt: number): boolean {
  if (typeof document === 'undefined') {
    return false;
  }

  if (document.visibilityState !== 'visible' || !document.hasFocus()) {
    return false;
  }

  if (isStreamingStore.get()) {
    return false;
  }

  if (Date.now() - lastTypedAt < TYPING_GRACE_MS) {
    return false;
  }

  return !document.querySelector(BLOCKING_SURFACES);
}

/**
 * Drives the ambient rotation for as long as the shell is mounted.
 *
 * Two clocks have to agree: a per-launch settling delay, and a six-hour
 * cooldown persisted across launches. Then "quiet" does the rest. A tip is
 * still the app interrupting, so it waits for a moment that is genuinely idle.
 */
function useAmbientTipRotation(): void {
  const t = useTranslator();

  useEffect(() => {
    checkTutorialLifetime();

    let lastTypedAt = 0;
    let settledAt = Date.now() + SETTLE_MIN_MS + Math.random() * SETTLE_SPREAD_MS;

    const noteTyping = () => {
      lastTypedAt = Date.now();
    };

    const isDue = () => {
      const nextAt = $nextTipAt.get();
      return Date.now() >= settledAt && (nextAt === null || Date.now() >= nextAt);
    };

    const offer = () => {
      checkTutorialLifetime();

      if (!$tipsEnabled.get() || $activeTip.get()) {
        return;
      }

      if (!isDue() || !appIsQuiet(lastTypedAt)) {
        return;
      }

      // Only tips with something on screen to point at are candidates, so the
      // rotation never burns a turn on a pane the operator is not showing.
      const onScreen = TIP_CATALOG.filter((tip) => resolveTipAnchor(document, tip.targets));
      const chosen = nextTip(
        TIP_CATALOG.map((tip) => tip.id),
        onScreen.map((tip) => tip.id),
        {
          lastShownId: $lastTipId.get(),
          retired: $retiredTips.get(),
          seen: Object.keys($tipShownAt.get()),
        },
      );
      const tip = onScreen.find((candidate) => candidate.id === chosen);

      if (!tip) {
        return;
      }

      const copy = TIP_COPY_KEYS[tip.id];
      showTip({
        keybind: tip.keybind,
        side: tip.side,
        targets: tip.targets,
        text: t(copy.text),
        tipId: tip.id,
        title: t(copy.title),
      });
    };

    // Turning tips on is its own kind of settled: the delay guards a launch
    // you came into with a purpose, and has nothing to say about someone who
    // just asked for tips and is owed the sight of one working.
    const unbindSwitch = $tipsEnabled.listen((enabled) => {
      if (enabled) {
        settledAt = Date.now();
        offer();
      }
    });

    const timer = window.setInterval(offer, TICK_MS);
    window.addEventListener('keydown', noteTyping, true);

    return () => {
      unbindSwitch();
      window.clearInterval(timer);
      window.removeEventListener('keydown', noteTyping, true);
    };
  }, [t]);
}

export const AmbientTipsHost: React.FC = () => {
  const tip = useStore($activeTip);
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);

  useAmbientTipRotation();

  useEffect(() => {
    if (!tip) {
      setAnchor(null);
      return undefined;
    }

    const sync = () => {
      const found = resolveTipAnchor(document, tip.targets);
      if (found) {
        setAnchor((previous) => (previous === found ? previous : found));
      } else {
        // Whatever it was about is gone; so is the reason to point at it.
        dismissTip();
      }
    };

    sync();
    const poll = window.setInterval(sync, ANCHOR_POLL_MS);
    const linger = window.setTimeout(dismissTip, LINGER_MS);

    return () => {
      window.clearInterval(poll);
      window.clearTimeout(linger);
    };
  }, [tip]);

  // Mark the subject for as long as the arrow is on it. An attribute instead
  // of a class, so React — which owns these elements' className — has nothing
  // to clobber.
  useEffect(() => {
    if (!anchor) {
      return undefined;
    }

    const marked = anchor.hasAttribute('data-tip-arrow-only')
      ? (anchor.closest('[data-tip-region]') ?? anchor)
      : anchor;

    marked.setAttribute('data-tip-target', '');

    return () => {
      marked.removeAttribute('data-tip-target');
    };
  }, [anchor]);

  if (!tip || !anchor) {
    return null;
  }

  return <AmbientTipBubble anchor={anchor} tip={tip} />;
};
