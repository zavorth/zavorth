import React, { useLayoutEffect, useRef, useState } from 'react';
import { useStore } from '@nanostores/react';
import { IconX } from '@tabler/icons-react';
import { useTranslator } from '@zavorth/ui';
import { formatKeybinding, keybindingsStore } from '@/core/settings/KeybindingsBus';
import { retireActiveTip, type ActiveTip } from '@/core/shell/tipsStore';

const VIEWPORT_PADDING = 12;
const ANCHOR_GAP = 10;
const ARROW_SIZE = 10;

type ResolvedSide = 'bottom' | 'left' | 'right' | 'top';

interface AnchorBox {
  readonly top: number;
  readonly left: number;
  readonly width: number;
  readonly height: number;
}

interface BubblePlacement {
  readonly top: number;
  readonly left: number;
  readonly width: number;
  readonly height: number;
  readonly side: ResolvedSide;
}

function measureAnchor(anchor: HTMLElement): AnchorBox {
  const rect = anchor.getBoundingClientRect();
  return { top: rect.top, left: rect.left, width: rect.width, height: rect.height };
}

function fitsSide(side: ResolvedSide, anchor: AnchorBox, width: number, height: number): boolean {
  switch (side) {
    case 'bottom':
      return anchor.top + anchor.height + ANCHOR_GAP + height + VIEWPORT_PADDING <= window.innerHeight;
    case 'top':
      return anchor.top - ANCHOR_GAP - height - VIEWPORT_PADDING >= 0;
    case 'right':
      return anchor.left + anchor.width + ANCHOR_GAP + width + VIEWPORT_PADDING <= window.innerWidth;
    case 'left':
      return anchor.left - ANCHOR_GAP - width - VIEWPORT_PADDING >= 0;
  }
}

const OPPOSITE: Readonly<Record<ResolvedSide, ResolvedSide>> = {
  bottom: 'top',
  top: 'bottom',
  left: 'right',
  right: 'left',
};

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function computePlacement(
  anchor: AnchorBox,
  preferred: ResolvedSide,
  width: number,
  height: number,
): BubblePlacement {
  let side = preferred;

  if (!fitsSide(side, anchor, width, height) && fitsSide(OPPOSITE[side], anchor, width, height)) {
    side = OPPOSITE[side];
  }

  const centeredLeft = anchor.left + anchor.width / 2 - width / 2;
  const centeredTop = anchor.top + anchor.height / 2 - height / 2;
  let top: number;
  let left: number;

  switch (side) {
    case 'bottom':
      top = anchor.top + anchor.height + ANCHOR_GAP;
      left = centeredLeft;
      break;
    case 'top':
      top = anchor.top - height - ANCHOR_GAP;
      left = centeredLeft;
      break;
    case 'right':
      top = centeredTop;
      left = anchor.left + anchor.width + ANCHOR_GAP;
      break;
    case 'left':
      top = centeredTop;
      left = anchor.left - width - ANCHOR_GAP;
      break;
  }

  return {
    top: clamp(
      top,
      VIEWPORT_PADDING,
      Math.max(VIEWPORT_PADDING, window.innerHeight - height - VIEWPORT_PADDING),
    ),
    left: clamp(
      left,
      VIEWPORT_PADDING,
      Math.max(VIEWPORT_PADDING, window.innerWidth - width - VIEWPORT_PADDING),
    ),
    width,
    height,
    side,
  };
}

function arrowOffset(placement: BubblePlacement, anchor: AnchorBox): React.CSSProperties {
  const centerX = anchor.left + anchor.width / 2;
  const centerY = anchor.top + anchor.height / 2;
  const maxHorizontal = Math.max(14, placement.width - ARROW_SIZE - 14);
  const maxVertical = Math.max(14, placement.height - ARROW_SIZE - 14);

  switch (placement.side) {
    case 'bottom':
      return { left: clamp(centerX - placement.left - ARROW_SIZE / 2, 14, maxHorizontal), top: -ARROW_SIZE / 2 };
    case 'top':
      return {
        left: clamp(centerX - placement.left - ARROW_SIZE / 2, 14, maxHorizontal),
        bottom: -ARROW_SIZE / 2,
      };
    case 'right':
      return { left: -ARROW_SIZE / 2, top: clamp(centerY - placement.top - ARROW_SIZE / 2, 14, maxVertical) };
    case 'left':
      return { right: -ARROW_SIZE / 2, top: clamp(centerY - placement.top - ARROW_SIZE / 2, 14, maxVertical) };
  }
}

export interface AmbientTipBubbleProps {
  readonly anchor: HTMLElement;
  readonly tip: ActiveTip;
}

/**
 * A pointer, not an overlay.
 *
 * It never takes focus, clicking the app does not dismiss it, and it does not
 * own Esc: the composer already answers Esc, and a dismissable layer in front
 * of it would make one cancel gesture do two things. A tip blocks nothing and
 * closes itself.
 */
export const AmbientTipBubble: React.FC<AmbientTipBubbleProps> = ({ anchor, tip }) => {
  const t = useTranslator();
  const keybindings = useStore(keybindingsStore);
  const bubbleRef = useRef<HTMLDivElement>(null);
  const [placement, setPlacement] = useState<BubblePlacement | null>(null);
  const anchorBox = measureAnchor(anchor);

  const isMac =
    typeof navigator !== 'undefined' && /Mac|iPod|iPhone|iPad/i.test(navigator.platform ?? '');
  const combo = tip.keybind ? formatKeybinding(keybindings[tip.keybind], isMac) : null;

  useLayoutEffect(() => {
    const bubble = bubbleRef.current;
    if (!bubble) return undefined;

    const place = () => {
      setPlacement(
        computePlacement(measureAnchor(anchor), tip.side, bubble.offsetWidth, bubble.offsetHeight),
      );
    };

    place();
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);

    return () => {
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', place, true);
    };
  }, [anchor, tip.side]);

  return (
    <div
      ref={bubbleRef}
      role="status"
      aria-live="polite"
      data-testid="ambient-tip-bubble"
      data-tip-side={placement?.side ?? tip.side}
      className="fixed z-[65] w-[300px] max-w-[calc(100vw-1.5rem)] rounded-xl border border-zv-accent-solid bg-zv-accent-solid p-2.5 text-zv-accent-contrast shadow-zv-lg"
      style={{
        top: placement ? `${placement.top}px` : 0,
        left: placement ? `${placement.left}px` : 0,
        visibility: placement ? 'visible' : 'hidden',
      }}
    >
      {placement ? (
        <span
          aria-hidden="true"
          className="absolute size-2.5 rotate-45 border border-zv-accent-solid bg-zv-accent-solid"
          style={arrowOffset(placement, anchorBox)}
        />
      ) : null}
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          {tip.title ? (
            <p className="m-0 text-[12px] font-semibold leading-snug">{tip.title}</p>
          ) : null}
          <p className="m-0 mt-0.5 text-[11.5px] leading-relaxed text-zv-accent-contrast/85">{tip.text}</p>
          {combo ? (
            <kbd className="mt-2 inline-flex items-center rounded-md border border-zv-accent-contrast/25 bg-zv-accent-contrast/15 px-1.5 py-0.5 font-mono text-[10.5px] font-semibold">
              {combo}
            </kbd>
          ) : null}
        </div>
        <button
          type="button"
          onClick={retireActiveTip}
          aria-label={t('tips.close')}
          title={t('tips.close')}
          data-testid="ambient-tip-close"
          className="-mr-0.5 -mt-0.5 shrink-0 cursor-pointer rounded-sm p-0.5 text-zv-accent-contrast/70 transition-colors hover:bg-zv-accent-contrast/15 hover:text-zv-accent-contrast"
        >
          <IconX size={13} stroke={2} />
        </button>
      </div>
    </div>
  );
};
