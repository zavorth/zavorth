/**
 * Pure helpers for window zoom. The main process owns webContents.setZoomLevel,
 * so the menu items, the Ctrl/Cmd shortcuts, and the settings UI all funnel
 * through this one clamped scale. Percent is the user-facing unit (100 = the
 * Chromium actual-size baseline); Chromium's internal unit is the zoom level,
 * where factor = 1.2 ^ level.
 *
 * Our shipped default is the Appearance 90% preset — tight enough to feel
 * denser than Chromium 100%, and selected in the UI Scale control on first run.
 */
export declare const ZOOM_STORAGE_KEY = "hermes:desktop:zoomLevel";
/** Half Chromium's default step; matching the shortcuts and View menu. */
export declare const ZOOM_STEP = 0.1;
/** Appearance 90% preset. Fresh installs + Actual Size / Ctrl+0. */
export declare const DEFAULT_ZOOM_LEVEL: number;
export declare function clampZoomLevel(value: any): number;
export declare function zoomLevelToPercent(level: any): number;
export declare function percentToZoomLevel(percent: any): number;
/**
 * Apply a clamped zoom level to a webContents AND notify the renderer, in that
 * order. Every path that changes zoom (user action, restore-on-load, lifecycle
 * re-assert) funnels through here so the settings UI Scale control can never
 * drift from the actually-applied level — the bug where restore set the level
 * but forgot to emit 'hermes:zoom:changed', leaving the control stuck at 100%.
 * Returns the clamped level so callers can persist it.
 */
export declare function applyZoomLevel(webContents: any, level: any): number;
export declare const ZOOM_RESIZE_REASSERT_DELAY_MS = 100;
export declare const ZOOM_REASSERT_SETTLE_DELAY_MS = 300;
export declare const ZOOM_REASSERT_MAX_SETTLE_CHECKS = 3;
export declare function zoomReassertWindowEvents(platform?: NodeJS.Platform): string[];
export declare function isDebouncedReassertEvent(event: any, platform?: NodeJS.Platform): boolean;
export declare function installZoomReassertOnWindowEvents(win: any, reassert: any, platform?: NodeJS.Platform): void;
/**
 * Chromium persists zoom PER URL, and a hash route is a distinct URL. Desktop
 * is a HashRouter over one `file://index.html`, so every session/settings route
 * carries its own `partition.per_host_zoom_levels` record, and an in-page
 * navigation applies the target route's record over whatever the window is
 * showing. A route the user never zoomed on has no record at all, so it
 * resolves to the host default — level 0, i.e. 100%.
 *
 * In-page navigation fires neither `did-finish-load` nor any window event, so
 * nothing re-asserted the persisted level: opening a fresh session dropped the
 * window to 100% while the Appearance control kept reading the chosen scale (it
 * only learns of changes through `hermes:zoom:changed`, which never fired —
 * which is why touching the setting appeared to fix it). #48658, #38854, #79863.
 *
 * Verified on real Electron 40.10.2 / Chromium 144 (win32): at
 * `did-navigate-in-page` the frame already reports the target route's level, so
 * restorePersistedZoomLevel's drift-guard sees the drop and re-applies — and
 * still no-ops when the route's record already matches. Subframe hash changes
 * must not touch the chat window's UI scale.
 */
export declare function installZoomReassertOnNavigation(webContents: any, reassert: any): void;
/**
 * Zoom-wiring decision per window kind. Chat windows (main + session + the HUD)
 * keep global UI zoom; the pet overlay and the Quick Entry composer opt out
 * because they size their own OS window and inheriting zoom would crop or
 * overflow them.
 *
 * Extracted so the "helper windows opt out, everything else opts in" contract is
 * unit-testable without booting a BrowserWindow or reading source.
 */
export declare const ZOOM_WINDOW_CONFIG: {
    readonly chat: {
        readonly zoom: true;
    };
    readonly petOverlay: {
        readonly zoom: false;
    };
    readonly quickEntry: {
        readonly zoom: false;
    };
    readonly wakeIndicator: {
        readonly zoom: false;
    };
};
export declare function zoomWiringForWindowKind(kind: any): any;
