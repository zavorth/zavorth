import React, { useEffect, useState } from 'react';
import { useStore } from '@nanostores/react';
import { IconArrowLeft, IconArrowRight, IconCheck, IconCompass, IconX } from '@tabler/icons-react';
import { useTranslator } from '@zavorth/ui';
import {
  $guidedTourActive,
  $guidedTourStepIndex,
  GUIDED_TOUR_STEPS,
  finishGuidedTour,
  nextGuidedTourStep,
  prevGuidedTourStep,
} from '@/core/shell/guidedTourStore';
import { rendererLogger } from '../../../core/logging/rendererLogger.js';

interface AnchorRect {
  readonly top: number;
  readonly left: number;
  readonly width: number;
  readonly height: number;
  readonly borderRadius: string;
}

function measureStepTarget(selector: string): AnchorRect | null {
  if (typeof document === 'undefined' || typeof window === 'undefined') return null;
  const el = document.querySelector(selector);
  if (!el) return null;
  const rect = el.getBoundingClientRect();
  if (rect.width === 0 && rect.height === 0) return null;

  const vw = window.innerWidth;
  const vh = window.innerHeight;

  // A target parked outside the viewport has nothing useful to spotlight yet.
  // Treat it as absent and let the poll below catch it once it scrolls in.
  if (rect.bottom <= 0 || rect.top >= vh || rect.right <= 0 || rect.left >= vw) return null;

  const pad = 4;
  const left = Math.max(4, rect.left - pad);
  const top = Math.max(4, rect.top - pad);
  const right = Math.min(vw - 4, rect.right + pad);
  const bottom = Math.min(vh - 4, rect.bottom + pad);

  let borderRadius = '14px';
  try {
    const computed = window.getComputedStyle(el).borderRadius;
    if (computed && computed !== '0px') {
      borderRadius = computed;
    }
  } catch (error) { rendererLogger.debug('fallback default radius', error); }

  return {
    top,
    left,
    width: Math.max(0, right - left),
    height: Math.max(0, bottom - top),
    borderRadius,
  };
}

function computeCardPosition(anchor: AnchorRect | null): React.CSSProperties {
  if (!anchor || typeof window === 'undefined') {
    return {
      top: '50%',
      left: '50%',
      transform: 'translate(-50%, -50%)',
    };
  }

  const cardWidth = 344;
  const cardHeightEstimate = 188;
  const gap = 14;
  const vw = window.innerWidth;
  const vh = window.innerHeight;

  const anchorBottom = anchor.top + anchor.height;
  const spaceAbove = anchor.top - gap;
  const spaceBelow = vh - anchorBottom - gap;

  let top: number;
  if (spaceAbove >= cardHeightEstimate || spaceAbove >= spaceBelow) {
    top = Math.max(16, anchor.top - cardHeightEstimate - gap);
  } else {
    top = Math.min(vh - cardHeightEstimate - 16, anchorBottom + gap);
  }

  const preferredLeft = anchor.left + anchor.width / 2 - cardWidth / 2;
  const left = Math.max(16, Math.min(vw - cardWidth - 16, preferredLeft));

  return { top: `${Math.round(top)}px`, left: `${Math.round(left)}px` };
}

function sameAnchor(a: AnchorRect | null, b: AnchorRect | null): boolean {
  if (a === null || b === null) return a === b;
  return (
    a.top === b.top &&
    a.left === b.left &&
    a.width === b.width &&
    a.height === b.height &&
    a.borderRadius === b.borderRadius
  );
}

/**
 * Keep the spotlight on its subject.
 *
 * The tour usually starts as the workspace mounts, so the target often appears
 * a render or two after the first measurement — and panes resize, routes
 * change, and the window can move under the card. Measuring once would leave
 * the ring on empty screen; polling is what makes the spotlight follow.
 */
const TARGET_POLL_MS = 250;

export const GuidedTourOverlay: React.FC = () => {
  const t = useTranslator();
  const isActive = useStore($guidedTourActive);
  const stepIndex = useStore($guidedTourStepIndex);
  const [anchor, setAnchor] = useState<AnchorRect | null>(null);

  const step = GUIDED_TOUR_STEPS[stepIndex] ?? GUIDED_TOUR_STEPS[0]!;
  const isFirst = stepIndex === 0;
  const isLast = stepIndex === GUIDED_TOUR_STEPS.length - 1;

  useEffect(() => {
    if (!isActive) {
      setAnchor(null);
      return;
    }
    let revealed = false;
    const revealTarget = () => {
      if (revealed) return;
      const target = document.querySelector<HTMLElement>(step.targetSelector);
      if (!target) return;
      revealed = true;
      if (typeof target.scrollIntoView === 'function') {
        // Once, when the target first exists: it usually mounts a render or two
        // after the tour opens, and yanking the page back on every poll would
        // fight the operator's own scrolling.
        target.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      }
    };
    const refresh = () => {
      const next = measureStepTarget(step.targetSelector);
      setAnchor((previous) => (sameAnchor(previous, next) ? previous : next));
    };
    const tick = () => {
      revealTarget();
      refresh();
    };
    tick();
    const poll = window.setInterval(tick, TARGET_POLL_MS);
    window.addEventListener('resize', refresh);
    window.addEventListener('scroll', refresh, true);
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        finishGuidedTour();
      } else if (event.key === 'ArrowRight') {
        nextGuidedTourStep();
      } else if (event.key === 'ArrowLeft') {
        prevGuidedTourStep();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.clearInterval(poll);
      window.removeEventListener('resize', refresh);
      window.removeEventListener('scroll', refresh, true);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [isActive, step.targetSelector]);

  if (!isActive) return null;

  const cardStyle = computeCardPosition(anchor);

  return (
    <div
      data-testid="guided-tour-overlay"
      role="dialog"
      aria-modal="true"
      aria-label={t(step.titleKey)}
      className="fixed inset-0 z-[70] pointer-events-auto"
    >
      {/* 4-Panel Blurred Scrim leaving the highlighted target razor-sharp & unblurred */}
      {anchor ? (
        <>
          <div
            className="fixed top-0 left-0 right-0 bg-zv-scrim/45 backdrop-blur-[2px] transition-all duration-200"
            style={{ height: `${anchor.top}px` }}
            onClick={finishGuidedTour}
            aria-hidden="true"
          />
          <div
            className="fixed left-0 right-0 bottom-0 bg-zv-scrim/45 backdrop-blur-[2px] transition-all duration-200"
            style={{ top: `${anchor.top + anchor.height}px` }}
            onClick={finishGuidedTour}
            aria-hidden="true"
          />
          <div
            className="fixed left-0 bg-zv-scrim/45 backdrop-blur-[2px] transition-all duration-200"
            style={{
              top: `${anchor.top}px`,
              height: `${anchor.height}px`,
              width: `${anchor.left}px`,
            }}
            onClick={finishGuidedTour}
            aria-hidden="true"
          />
          <div
            className="fixed right-0 bg-zv-scrim/45 backdrop-blur-[2px] transition-all duration-200"
            style={{
              top: `${anchor.top}px`,
              height: `${anchor.height}px`,
              left: `${anchor.left + anchor.width}px`,
            }}
            onClick={finishGuidedTour}
            aria-hidden="true"
          />

          {/* Subtle Precision Ring matched to target border-radius */}
          <div
            data-testid="guided-tour-spotlight"
            aria-hidden="true"
            className="fixed pointer-events-none ring-2 ring-zv-primary/70 shadow-zv-lg transition-all duration-200"
            style={{
              top: `${anchor.top}px`,
              left: `${anchor.left}px`,
              width: `${anchor.width}px`,
              height: `${anchor.height}px`,
              borderRadius: anchor.borderRadius,
            }}
          />
        </>
      ) : (
        <div
          className="fixed inset-0 bg-zv-scrim/45 backdrop-blur-[2px]"
          onClick={finishGuidedTour}
          aria-hidden="true"
        />
      )}

      {/* Refined Floating Tour Popover anchored intelligently near target */}
      <div
        data-testid="guided-tour-card"
        style={cardStyle}
        className="fixed z-10 w-[344px] max-w-[calc(100vw-2rem)] rounded-2xl border border-zv-line bg-zv-canvas shadow-zv-xl overflow-hidden text-zv-primary transition-all duration-200"
      >
        <div className="flex items-center justify-between px-4 py-2.5 border-b border-zv-line/65 bg-zv-surface/40">
          <div className="flex items-center gap-2">
            <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-zv-raised border border-zv-line/70 text-zv-primary">
              <IconCompass size={13.5} stroke={1.8} />
            </span>
            <span className="text-[12px] font-semibold text-zv-primary">
              {t('tour.badge')}
            </span>
            <span className="font-mono text-[10.5px] text-zv-muted">
              {stepIndex + 1}/{GUIDED_TOUR_STEPS.length}
            </span>
          </div>

          <button
            type="button"
            data-testid="guided-tour-close"
            onClick={finishGuidedTour}
            aria-label={t('tour.skip')}
            className="p-1 rounded-md text-zv-muted hover:text-zv-primary hover:bg-zv-hover transition-colors cursor-pointer"
          >
            <IconX size={14} />
          </button>
        </div>

        <div className="px-4 py-3.5 space-y-1.5">
          <h3 className="m-0 text-[14px] font-semibold text-zv-primary leading-snug">
            {t(step.titleKey)}
          </h3>
          <p className="m-0 text-[12.5px] leading-relaxed text-zv-secondary">
            {t(step.bodyKey)}
          </p>
        </div>

        <div className="flex items-center justify-between gap-2 px-4 py-2.5 border-t border-zv-line/60 bg-zv-surface/35">
          <div className="flex items-center gap-1.5">
            {GUIDED_TOUR_STEPS.map((s, idx) => (
              <span
                key={s.id}
                className={`h-1.5 rounded-full transition-all duration-200 ${
                  idx === stepIndex ? 'w-4 bg-zv-primary' : 'w-1.5 bg-zv-line-strong'
                }`}
              />
            ))}
          </div>

          <div className="flex items-center gap-1.5">
            {!isFirst ? (
              <button
                type="button"
                data-testid="guided-tour-prev"
                onClick={prevGuidedTourStep}
                className="inline-flex h-7 items-center gap-1 rounded-lg border border-zv-line bg-zv-canvas px-2.5 text-[11.5px] font-medium text-zv-secondary hover:bg-zv-hover hover:text-zv-primary transition-colors cursor-pointer"
              >
                <IconArrowLeft size={12} />
                <span>{t('tour.back')}</span>
              </button>
            ) : (
              <button
                type="button"
                data-testid="guided-tour-skip"
                onClick={finishGuidedTour}
                className="inline-flex h-7 items-center rounded-lg px-2 text-[11.5px] text-zv-muted hover:text-zv-primary transition-colors cursor-pointer"
              >
                {t('tour.skip')}
              </button>
            )}

            <button
              type="button"
              data-testid="guided-tour-next"
              onClick={nextGuidedTourStep}
              className="inline-flex h-7 items-center gap-1 rounded-lg bg-zv-primary px-3 text-[11.5px] font-medium text-zv-canvas hover:opacity-90 transition-opacity cursor-pointer"
            >
              <span>{isLast ? t('tour.finish') : t('tour.next')}</span>
              {isLast ? <IconCheck size={12} /> : <IconArrowRight size={12} />}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
