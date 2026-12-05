import { useStore } from '@nanostores/react';
import { IconMail } from '@tabler/icons-react';
import { useTranslator } from '@zavorth/ui';
import { type PointerEvent as ReactPointerEvent, type RefObject, useCallback, useEffect, useRef, useState } from 'react';
import { isSubmitEnter } from '../../core/composer/ime';
import { getSurfaceDesktopApi } from '../surface-bridge';
import { PetBubble } from './PetBubble';
import { PetHeartField, playVibeHearts } from './PetHearts';
import { PetSprite } from './PetSprite';
import {
  $petActivity,
  $petInfo,
  nextScaleFromWheel,
  overlayWindowSize,
  PET_SCALE_DEFAULT,
  type PetOverlayStatePayload,
  setPetAwaiting,
  setPetBusy,
  setPetInfo,
} from './pet-state';

const DEFAULT_FRAME_W = 192;
const DEFAULT_FRAME_H = 208;
const DEFAULT_SCALE = 0.33;
const PET_PADDING_BOTTOM = 24;
const ALPHA_HIT_THRESHOLD = 16;
const CLICK_SLOP_PX = 3;
const DOUBLE_CLICK_MS = 250;

interface DragState {
  startX: number;
  startY: number;
  offX: number;
  offY: number;
  width: number;
  height: number;
  moved: boolean;
}

export interface PetZoomAnchor {
  readonly clientX: number;
  readonly clientY: number;
  readonly ratio: number;
}

function usePetZoomGesture<T extends HTMLElement>(
  ref: RefObject<T | null>,
  onScale: (scale: number, anchor: PetZoomAnchor) => void,
  ready: boolean,
): void {
  useEffect(() => {
    const element = ref.current;
    if (!element || !ready) return;

    const handleWheelZoom = (event: WheelEvent) => {
      if (!event.altKey) return;
      event.preventDefault();
      const currentScale = $petInfo.get().scale ?? PET_SCALE_DEFAULT;
      const updatedScale = nextScaleFromWheel(currentScale, event.deltaY);
      onScale(updatedScale, {
        clientX: event.clientX,
        clientY: event.clientY,
        ratio: updatedScale / currentScale,
      });
    };

    element.addEventListener('wheel', handleWheelZoom, { passive: false });
    return () => element.removeEventListener('wheel', handleWheelZoom);
  }, [ref, onScale, ready]);
}

export function PetOverlayApp() {
  const t = useTranslator();
  const info = useStore($petInfo);
  const [composerOpen, setComposerOpen] = useState(false);
  const [draft, setDraft] = useState('');
  const [unread, setUnread] = useState(false);

  const dragRef = useRef<DragState | null>(null);
  const zoomAnchorRef = useRef<PetZoomAnchor | null>(null);
  const petRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const lastReactionRef = useRef<number | null>(null);
  const ignoreRef = useRef(true);
  const composerOpenRef = useRef(false);
  const clickTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const setIgnore = (ignore: boolean) => {
    if (ignoreRef.current !== ignore) {
      ignoreRef.current = ignore;
      getSurfaceDesktopApi()?.petOverlay?.setIgnoreMouse?.(ignore);
    }
  };

  useEffect(() => {
    const off = getSurfaceDesktopApi()?.petOverlay?.onState?.((rawPayload: unknown) => {
      if (!rawPayload || typeof rawPayload !== 'object') return;
      const payload = rawPayload as PetOverlayStatePayload;
      setPetInfo(payload.info);
      $petActivity.set(payload.activity ?? {});
      setPetBusy(Boolean(payload.busy));
      setPetAwaiting(Boolean(payload.awaiting));
      setUnread(Boolean(payload.unread));

      const reaction = payload.reaction ?? null;
      if (lastReactionRef.current === null) {
        lastReactionRef.current = reaction?.id ?? 0;
      } else if (reaction && reaction.id > lastReactionRef.current) {
        lastReactionRef.current = reaction.id;
        if (reaction.kind === 'vibe') {
          playVibeHearts();
        }
      }
    });

    getSurfaceDesktopApi()?.petOverlay?.control?.({ type: 'ready' });
    return off;
  }, []);

  useEffect(() => {
    setIgnore(true);

    const isInteractiveAt = (x: number, y: number): boolean => {
      const pet = petRef.current;
      const target = document.elementFromPoint(x, y);
      if (!pet || !target || !pet.contains(target)) {
        return false;
      }
      if (!(target instanceof HTMLCanvasElement)) {
        return true;
      }
      const rect = target.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) {
        return true;
      }
      const ctx = target.getContext('2d');
      if (!ctx) {
        return true;
      }
      const px = Math.floor((x - rect.left) * (target.width / rect.width));
      const py = Math.floor((y - rect.top) * (target.height / rect.height));
      try {
        return ctx.getImageData(px, py, 1, 1).data[3] >= ALPHA_HIT_THRESHOLD;
      } catch {
        return true;
      }
    };

    const onMove = (ev: MouseEvent) => {
      if (dragRef.current || composerOpenRef.current) {
        setIgnore(false);
        return;
      }
      setIgnore(!isInteractiveAt(ev.clientX, ev.clientY));
    };

    window.addEventListener('mousemove', onMove);
    return () => {
      window.removeEventListener('mousemove', onMove);
      clearTimeout(clickTimerRef.current);
    };
  }, []);

  useEffect(() => {
    composerOpenRef.current = composerOpen;
    getSurfaceDesktopApi()?.petOverlay?.setFocusable?.(composerOpen);
    if (composerOpen) {
      setIgnore(false);
      requestAnimationFrame(() => inputRef.current?.focus());
    }
  }, [composerOpen]);

  const onPetPointerDown = (e: ReactPointerEvent) => {
    if (e.button !== 0) return;
    (e.target as Element).setPointerCapture?.(e.pointerId);
    dragRef.current = {
      height: window.outerHeight,
      moved: false,
      offX: e.screenX - window.screenX,
      offY: e.screenY - window.screenY,
      startX: e.screenX,
      startY: e.screenY,
      width: window.outerWidth,
    };
  };

  const onPetPointerMove = (e: ReactPointerEvent) => {
    const drag = dragRef.current;
    if (!drag) return;
    if (Math.hypot(e.screenX - drag.startX, e.screenY - drag.startY) > CLICK_SLOP_PX) {
      drag.moved = true;
    }
    getSurfaceDesktopApi()?.petOverlay?.setBounds?.({
      height: drag.height,
      width: drag.width,
      x: e.screenX - drag.offX,
      y: e.screenY - drag.offY,
    });
  };

  const onPetPointerUp = (e: ReactPointerEvent) => {
    const drag = dragRef.current;
    dragRef.current = null;
    (e.target as Element).releasePointerCapture?.(e.pointerId);
    if (!drag) return;

    if (drag.moved) {
      clearTimeout(clickTimerRef.current);
      clickTimerRef.current = undefined;
      getSurfaceDesktopApi()?.petOverlay?.control?.({
        bounds: {
          height: drag.height,
          width: drag.width,
          x: e.screenX - drag.offX,
          y: e.screenY - drag.offY,
        },
        type: 'bounds',
      });
      return;
    }

    if (e.shiftKey) {
      getSurfaceDesktopApi()?.petOverlay?.control?.({ type: 'pop-in' });
      return;
    }

    if (clickTimerRef.current) {
      clearTimeout(clickTimerRef.current);
      clickTimerRef.current = undefined;
      getSurfaceDesktopApi()?.petOverlay?.control?.({ type: 'toggle-app' });
      return;
    }

    clickTimerRef.current = setTimeout(() => {
      clickTimerRef.current = undefined;
      setComposerOpen((open) => !open);
    }, DOUBLE_CLICK_MS);
  };

  const send = () => {
    const text = draft.trim();
    if (text) {
      getSurfaceDesktopApi()?.petOverlay?.control?.({ text, type: 'submit' });
    }
    setDraft('');
    setComposerOpen(false);
  };

  const openApp = () => {
    setUnread(false);
    getSurfaceDesktopApi()?.petOverlay?.control?.({ type: 'open-app' });
  };

  const onScale = useCallback((next: number, anchor: PetZoomAnchor) => {
    zoomAnchorRef.current = anchor;
    setPetInfo({ ...$petInfo.get(), scale: next });
    getSurfaceDesktopApi()?.petOverlay?.control?.({ scale: next, type: 'scale' });
  }, []);

  usePetZoomGesture(petRef, onScale, Boolean(info.enabled && info.spritesheetBase64));

  useEffect(() => {
    if (!info.enabled || !info.spritesheetBase64) return;

    const { width, height } = overlayWindowSize(
      info.frameW ?? DEFAULT_FRAME_W,
      info.frameH ?? DEFAULT_FRAME_H,
      info.scale ?? DEFAULT_SCALE,
    );

    const curW = window.outerWidth;
    const curH = window.outerHeight;
    if (width === curW && height === curH) {
      zoomAnchorRef.current = null;
      return;
    }

    const anchor = zoomAnchorRef.current;
    zoomAnchorRef.current = null;
    const ratio = anchor?.ratio ?? 1;
    const ax = anchor?.clientX ?? curW / 2;
    const ay = anchor?.clientY ?? curH - PET_PADDING_BOTTOM;

    const bounds = {
      height,
      width,
      x: Math.round(window.screenX + ax - (ax - curW / 2) * ratio - width / 2),
      y: Math.round(
        window.screenY + ay - (ay - (curH - PET_PADDING_BOTTOM)) * ratio - (height - PET_PADDING_BOTTOM),
      ),
    };

    getSurfaceDesktopApi()?.petOverlay?.setBounds?.(bounds);
    getSurfaceDesktopApi()?.petOverlay?.control?.({ bounds, type: 'bounds' });
  }, [info.enabled, info.spritesheetBase64, info.scale, info.frameW, info.frameH]);

  if (!info.enabled || !info.spritesheetBase64) {
    return null;
  }

  return (
    <div
      data-testid="pet-overlay-surface"
      onPointerDown={(e) => {
        if (composerOpen && e.target === e.currentTarget) {
          setComposerOpen(false);
        }
      }}
      style={{
        alignItems: 'center',
        background: 'transparent',
        display: 'flex',
        flexDirection: 'column',
        height: '100vh',
        justifyContent: 'flex-end',
        paddingBottom: PET_PADDING_BOTTOM,
        userSelect: 'none',
        width: '100vw',
      }}
    >
      {composerOpen && (
        <input
          data-testid="pet-overlay-composer-input"
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (isSubmitEnter(e) && !e.shiftKey) {
              e.preventDefault();
              send();
            } else if (e.key === 'Escape') {
              setComposerOpen(false);
            }
          }}
          placeholder={t('companion.placeholder')}
          ref={inputRef}
          style={{
            background: 'var(--ui-bg-elevated)',
            border: '1px solid var(--ui-stroke-secondary)',
            borderRadius: 2,
            boxShadow: '0 6px 18px rgba(0,0,0,0.28)',
            color: 'var(--foreground)',
            fontSize: 12,
            marginBottom: 8,
            outline: 'none',
            padding: '4px 8px',
            width: 184,
          }}
          value={draft}
        />
      )}

      <div
        data-testid="pet-overlay-drag-handle"
        onPointerDown={onPetPointerDown}
        onPointerMove={onPetPointerMove}
        onPointerUp={onPetPointerUp}
        ref={petRef}
        style={{
          alignItems: 'center',
          cursor: 'grab',
          display: 'flex',
          flexDirection: 'column',
          position: 'relative',
          touchAction: 'none',
        }}
      >
        <div style={{ marginBottom: 4 }}>
          <PetBubble />
        </div>
        <div style={{ lineHeight: 0, position: 'relative' }}>
          <PetSprite info={info} pauseWhenUnfocused={false} />
          <PetHeartField
            petH={(info.frameH ?? DEFAULT_FRAME_H) * (info.scale ?? DEFAULT_SCALE)}
            petW={(info.frameW ?? DEFAULT_FRAME_W) * (info.scale ?? DEFAULT_SCALE)}
          />
          {unread && (
            <button
              aria-label={t('action.open')}
              data-testid="pet-overlay-unread-button"
              onClick={openApp}
              onPointerDown={(e) => e.stopPropagation()}
              onPointerUp={(e) => e.stopPropagation()}
              style={{
                alignItems: 'center',
                background: 'var(--ui-bg-elevated)',
                border: '1px solid var(--ui-stroke-secondary)',
                borderRadius: 999,
                boxShadow: '0 4px 14px rgba(0,0,0,0.22)',
                color: 'var(--foreground)',
                cursor: 'pointer',
                display: 'inline-flex',
                height: 24,
                justifyContent: 'center',
                padding: 0,
                position: 'absolute',
                right: 0,
                top: 0,
                width: 24,
              }}
              title={t('action.open')}
              type="button"
            >
              <IconMail style={{ height: 13, width: 13 }} />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
