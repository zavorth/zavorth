import { escapeHtml } from '../../html-utils.js';
import type { CssReservationPort, ViewportPort } from '../../shell/ports.js';
import { DockLayoutController } from './dock-layout-controller.js';
import { DockLayoutStore } from './dock-layout-store.js';
import type { DockPanelId, DockPlacement } from './dock-layout.types.js';

export function createDocumentReservationPort(root?: HTMLElement | null): CssReservationPort {
  const target = root ?? document.documentElement;
  return {
    setBottomPx: (px: number): void => {
      try {
        target.style.setProperty('--zv-reserve-bottom', `${Math.max(0, Math.floor(px))}px`);
      } catch {
        return;
      }
    },
    setRightPx: (px: number): void => {
      try {
        target.style.setProperty('--zv-reserve-right', `${Math.max(0, Math.floor(px))}px`);
      } catch {
        return;
      }
    },
    clear: (): void => {
      try {
        target.style.removeProperty('--zv-reserve-bottom');
        target.style.removeProperty('--zv-reserve-right');
      } catch {
        return;
      }
    },
  };
}

export function createWindowViewportPort(): ViewportPort {
  return {
    innerWidth: (): number => window.innerWidth,
    innerHeight: (): number => window.innerHeight,
  };
}

export interface DockPanelBinding {
  readonly controller: DockLayoutController;
  readonly destroy: () => void;
}

const MIN_PANEL_PX = 160;

function isHorizontalPlacement(placement: DockPlacement): boolean {
  return placement === 'left' || placement === 'right';
}

/**
 * Binds an existing shell panel (e.g. #trust-rail) to the dock store:
 * restores persisted size, appends a drag handle, writes resizes back.
 */
export function bindDockPanel(
  host: HTMLElement,
  panelId: DockPanelId,
  store: DockLayoutStore,
  controller: DockLayoutController,
): DockPanelBinding {
  const applySize = (): void => {
    const panel = store.read().panels[panelId];
    if (panel.sizePx === null) {
      host.style.removeProperty(isHorizontalPlacement(panel.placement) ? 'width' : 'height');
      return;
    }
    if (isHorizontalPlacement(panel.placement)) host.style.width = `${panel.sizePx}px`;
    else host.style.height = `${panel.sizePx}px`;
  };

  const handle = document.createElement('div');
  handle.className = 'zv-dock-resizer';
  handle.setAttribute('role', 'separator');
  handle.setAttribute('aria-label', 'Resize panel');
  handle.setAttribute('tabindex', '0');
  host.appendChild(handle);

  let dragging = false;
  const onPointerMove = (event: PointerEvent): void => {
    if (!dragging) return;
    const panel = store.read().panels[panelId];
    const rect = host.getBoundingClientRect();
    const next = isHorizontalPlacement(panel.placement)
      ? Math.max(MIN_PANEL_PX, Math.floor(rect.right - event.clientX))
      : Math.max(MIN_PANEL_PX, Math.floor(rect.bottom - event.clientY));
    store.setSizePx(panelId, next);
    controller.syncReservation();
  };
  const onPointerUp = (): void => {
    dragging = false;
    try {
      handle.releasePointerCapture(0);
    } catch {
      return;
    }
  };
  const onPointerDown = (event: PointerEvent): void => {
    dragging = true;
    try {
      handle.setPointerCapture(event.pointerId);
    } catch {
      return;
    }
    event.preventDefault();
  };

  handle.addEventListener('pointerdown', onPointerDown);
  window.addEventListener('pointermove', onPointerMove);
  window.addEventListener('pointerup', onPointerUp);
  const unsubscribe = store.subscribe(() => applySize());
  applySize();

  return {
    controller,
    destroy: (): void => {
      handle.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      unsubscribe();
      try {
        handle.remove();
      } catch {
        return;
      }
    },
  };
}

export function renderDockToggleButton(panelId: DockPanelId, label: string, pressed: boolean): string {
  return `<button type="button" data-zv-dock-toggle="${escapeHtml(panelId)}" aria-pressed="${pressed ? 'true' : 'false'}">${escapeHtml(label)}</button>`;
}
