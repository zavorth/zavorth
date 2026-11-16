import type { RefObject } from 'react';
import { useCallback, useEffect, useState } from 'react';

export type AnchoredSide = 'top' | 'bottom' | 'left' | 'right';
export type AnchoredAlign = 'start' | 'center' | 'end';

export interface VirtualPoint {
  readonly x: number;
  readonly y: number;
}

export interface UseAnchoredPositionOptions {
  /** Reference DOM element or virtual coordinate point. */
  readonly reference: HTMLElement | VirtualPoint | null;
  /** Ref to the floating content container. */
  readonly contentRef?: RefObject<HTMLElement | null> | undefined;
  /** Preferred placement side relative to anchor. Default: 'bottom'. */
  readonly side?: AnchoredSide | undefined;
  /** Cross-axis alignment relative to anchor. Default: 'start'. */
  readonly align?: AnchoredAlign | undefined;
  /** Distance in pixels between anchor and content. Default: 8. */
  readonly offset?: number | undefined;
  /** Minimum padding in pixels between content and viewport boundary. Default: 8. */
  readonly collisionPadding?: number | undefined;
  /** Only calculate position when open=true. Default: true. */
  readonly open?: boolean | undefined;
}

export type AnchoredPositionOptions = UseAnchoredPositionOptions;

export interface UseAnchoredPositionReturn {
  readonly x: number;
  readonly y: number;
  readonly placement: AnchoredSide;
  readonly update: () => void;
}

export type AnchoredPositionResult = UseAnchoredPositionReturn;

interface RectLike {
  top: number;
  bottom: number;
  left: number;
  right: number;
  width: number;
  height: number;
}

function getReferenceRect(reference: HTMLElement | VirtualPoint | null): RectLike | null {
  if (!reference) return null;
  if ('getBoundingClientRect' in reference && typeof reference.getBoundingClientRect === 'function') {
    const r = reference.getBoundingClientRect();
    return {
      top: r.top,
      bottom: r.bottom,
      left: r.left,
      right: r.right,
      width: r.width,
      height: r.height,
    };
  }
  if ('x' in reference && 'y' in reference) {
    return {
      top: reference.y,
      bottom: reference.y,
      left: reference.x,
      right: reference.x,
      width: 0,
      height: 0,
    };
  }
  return null;
}

/**
 * Anchored positioning engine providing collision-aware floating placement.
 *
 * Implements:
 * - Direct placement relative to anchor (side: top | bottom | left | right, align: start | center | end)
 * - Flip: inverts to opposite side if insufficient space
 * - Shift: shifts on cross-axis to prevent viewport overflow
 * - Clamp: ensures position remains within viewport bounds minus collisionPadding
 * - Dynamic repositioning on resize, scroll, and content size change
 */
export function useAnchoredPosition({
  reference,
  contentRef,
  side = 'bottom',
  align = 'start',
  offset = 8,
  collisionPadding = 8,
  open = true,
}: UseAnchoredPositionOptions): UseAnchoredPositionReturn {
  const [position, setPosition] = useState<{ x: number; y: number; placement: AnchoredSide }>({
    x: 0,
    y: 0,
    placement: side,
  });

  const update = useCallback(() => {
    if (!open || typeof window === 'undefined' || typeof document === 'undefined') {
      return;
    }

    const refRect = getReferenceRect(reference);
    if (!refRect) return;

    const viewportWidth = window.innerWidth || document.documentElement.clientWidth || 0;
    const viewportHeight = window.innerHeight || document.documentElement.clientHeight || 0;

    const contentEl = contentRef?.current;
    let contentWidth = 200;
    let contentHeight = 150;

    if (contentEl) {
      const cr = contentEl.getBoundingClientRect();
      if (cr.width > 0 && cr.height > 0) {
        contentWidth = cr.width;
        contentHeight = cr.height;
      } else if (contentEl.offsetWidth > 0 || contentEl.offsetHeight > 0) {
        contentWidth = contentEl.offsetWidth;
        contentHeight = contentEl.offsetHeight;
      }
    }

    let effectiveSide: AnchoredSide = side;
    let calculatedX = 0;
    let calculatedY = 0;

    // Primary axis evaluation & flip
    if (side === 'bottom') {
      const neededSpace = offset + contentHeight;
      const spaceBelow = viewportHeight - refRect.bottom;
      const spaceAbove = refRect.top;

      if (spaceBelow < neededSpace && spaceAbove >= neededSpace) {
        effectiveSide = 'top';
        calculatedY = refRect.top - offset - contentHeight;
      } else {
        effectiveSide = 'bottom';
        calculatedY = refRect.bottom + offset;
      }
    } else if (side === 'top') {
      const neededSpace = offset + contentHeight;
      const spaceAbove = refRect.top;
      const spaceBelow = viewportHeight - refRect.bottom;

      if (spaceAbove < neededSpace && spaceBelow >= neededSpace) {
        effectiveSide = 'bottom';
        calculatedY = refRect.bottom + offset;
      } else {
        effectiveSide = 'top';
        calculatedY = refRect.top - offset - contentHeight;
      }
    } else if (side === 'right') {
      const neededSpace = offset + contentWidth;
      const spaceRight = viewportWidth - refRect.right;
      const spaceLeft = refRect.left;

      if (spaceRight < neededSpace && spaceLeft >= neededSpace) {
        effectiveSide = 'left';
        calculatedX = refRect.left - offset - contentWidth;
      } else {
        effectiveSide = 'right';
        calculatedX = refRect.right + offset;
      }
    } else if (side === 'left') {
      const neededSpace = offset + contentWidth;
      const spaceLeft = refRect.left;
      const spaceRight = viewportWidth - refRect.right;

      if (spaceLeft < neededSpace && spaceRight >= neededSpace) {
        effectiveSide = 'right';
        calculatedX = refRect.right + offset;
      } else {
        effectiveSide = 'left';
        calculatedX = refRect.left - offset - contentWidth;
      }
    }

    // Cross-axis alignment & shift
    if (effectiveSide === 'top' || effectiveSide === 'bottom') {
      if (align === 'start') {
        calculatedX = refRect.left;
      } else if (align === 'center') {
        calculatedX = refRect.left + (refRect.width - contentWidth) / 2;
      } else {
        calculatedX = refRect.right - contentWidth;
      }

      // Cross-axis clamp & shift within viewport
      const minX = collisionPadding;
      const maxX = Math.max(collisionPadding, viewportWidth - contentWidth - collisionPadding);
      calculatedX = Math.max(minX, Math.min(calculatedX, maxX));

      // Primary-axis clamp
      const minY = collisionPadding;
      const maxY = Math.max(collisionPadding, viewportHeight - contentHeight - collisionPadding);
      calculatedY = Math.max(minY, Math.min(calculatedY, maxY));
    } else {
      if (align === 'start') {
        calculatedY = refRect.top;
      } else if (align === 'center') {
        calculatedY = refRect.top + (refRect.height - contentHeight) / 2;
      } else {
        calculatedY = refRect.bottom - contentHeight;
      }

      // Cross-axis clamp & shift within viewport
      const minY = collisionPadding;
      const maxY = Math.max(collisionPadding, viewportHeight - contentHeight - collisionPadding);
      calculatedY = Math.max(minY, Math.min(calculatedY, maxY));

      // Primary-axis clamp
      const minX = collisionPadding;
      const maxX = Math.max(collisionPadding, viewportWidth - contentWidth - collisionPadding);
      calculatedX = Math.max(minX, Math.min(calculatedX, maxX));
    }

    setPosition({
      x: Math.round(calculatedX),
      y: Math.round(calculatedY),
      placement: effectiveSide,
    });
  }, [reference, contentRef, side, align, offset, collisionPadding, open]);

  useEffect(() => {
    if (!open) return undefined;

    update();

    if (typeof window === 'undefined') return undefined;

    window.addEventListener('resize', update);
    window.addEventListener('scroll', update, { capture: true, passive: true });

    let resizeObserver: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined' && contentRef?.current) {
      resizeObserver = new ResizeObserver(() => update());
      resizeObserver.observe(contentRef.current);
    }

    return () => {
      window.removeEventListener('resize', update);
      window.removeEventListener('scroll', update, { capture: true });
      if (resizeObserver) {
        resizeObserver.disconnect();
      }
    };
  }, [open, update, contentRef]);

  return {
    x: position.x,
    y: position.y,
    placement: position.placement,
    update,
  };
}
