import type { CssReservationPort } from '../../shell/ports.js';
import { DOCK_PANEL_IDS, type DockLayoutSnapshot, type DockPanelId } from './dock-layout.types.js';
import { DockLayoutStore } from './dock-layout-store.js';

/**
 * DockLayoutController — reservation + takeover semantics.
 *
 * Ported from OpenClaw dock-layout-controller: open panels reserve
 * viewport edge space through the reservation port (the port owns the
 * `--zv-*-reserve-*` variable names), full-page takeovers suppress
 * reservations and restore panel state afterwards. Pure logic over
 * ports; the DOM binding lives in dock-layout.element.ts.
 */
export class DockLayoutController {
  private readonly store: DockLayoutStore;
  private readonly reservation: CssReservationPort;
  private restoreSnapshot: DockLayoutSnapshot | null = null;

  public constructor(store: DockLayoutStore, reservation: CssReservationPort) {
    this.store = store;
    this.reservation = reservation;
  }

  public initialize(): DockLayoutSnapshot {
    const snapshot = this.store.load();
    this.syncReservation(snapshot);
    return snapshot;
  }

  public beginTakeover(): DockLayoutSnapshot {
    if (this.restoreSnapshot) return this.store.read();
    this.restoreSnapshot = this.store.read();
    this.reservation.clear();
    return this.store.setSuppressed(true);
  }

  public endTakeover(): DockLayoutSnapshot {
    const saved = this.restoreSnapshot;
    this.restoreSnapshot = null;
    if (!saved) {
      const snapshot = this.store.setSuppressed(false);
      this.syncReservation(snapshot);
      return snapshot;
    }
    for (const id of DOCK_PANEL_IDS) {
      const panel = saved.panels[id];
      this.store.setOpen(id, panel.open);
      this.store.setPlacement(id, panel.placement);
      this.store.setSizePx(id, panel.sizePx);
    }
    const snapshot = this.store.setSuppressed(false);
    this.syncReservation(snapshot);
    return snapshot;
  }

  public syncReservation(snapshot: DockLayoutSnapshot = this.store.read()): void {
    if (snapshot.suppressed) {
      this.reservation.clear();
      return;
    }
    let bottom = 0;
    let right = 0;
    const panels: ReadonlyArray<DockPanelId> = DOCK_PANEL_IDS;
    for (const id of panels) {
      const panel = snapshot.panels[id];
      if (!panel.open || panel.sizePx === null) continue;
      if (panel.placement === 'bottom') bottom = Math.max(bottom, panel.sizePx);
      if (panel.placement === 'right') right = Math.max(right, panel.sizePx);
    }
    this.reservation.setBottomPx(bottom);
    this.reservation.setRightPx(right);
  }
}
