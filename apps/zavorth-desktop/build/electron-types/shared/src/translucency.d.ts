/**
 * Window translucency — the one place the main process and the renderer agree
 * on what the setting means.
 *
 * One lever, 0–100 (0 = off, the default). Two modes decide HOW the desktop
 * shows through:
 *
 * - 'clear' — the main process maps the lever to native window opacity
 *   (`setOpacity`), so the whole window fades, text included. macOS + Windows;
 *   `setOpacity` is a no-op on Linux.
 * - 'glass' — the window stays fully opaque at the native level and the
 *   renderer thins its page surfaces instead, letting a platform material
 *   read as a matte blur while text keeps full contrast. macOS rides
 *   `setVibrancy`; Windows 11 (22H2+) rides `setBackgroundMaterial`. Linux
 *   has no first-party desktop material, so glass is not offered there.
 *
 * The renderer owns the value and mirrors it to main over IPC; main persists it
 * so a cold launch can apply it at window creation, before the renderer reports
 * anything.
 */
export type TranslucencyMode = 'clear' | 'glass';
/**
 * macOS vibrancy materials offered as glass "frost" levels, ordered sheer →
 * heavy. macOS exposes no blur-radius knob (VibrancyOptions is only an
 * animation duration), so the material IS the frost control: each maps to a
 * different NSVisualEffectView material with its own luminance lift.
 *
 * Curated by pixel census on macOS 26 (one window, visualEffectState pinned
 * to 'active', cycling all 14 materials over the same wallpaper): the 14
 * collapse to 9 distinct looks (sidebar≡hud, window≡fullscreen-ui,
 * tooltip≡content≡under-window≡under-page). These four are the ladder with
 * the widest separations that stay distinct in BOTH appearances — dark lum
 * 26/63/84/127, light lum 217/233/254/242. sidebar/hud sit 9 lum from
 * under-window when focused and collapse INTO it when unfocused, which
 * shipped as two indistinguishable picker options once — don't re-add them.
 */
export declare const GLASS_MATERIALS: readonly ["under-window", "popover", "titlebar", "header"];
export type GlassMaterial = (typeof GLASS_MATERIALS)[number];
export declare const DEFAULT_GLASS_MATERIAL: GlassMaterial;
/**
 * Where the glass field lives. 'window' thins every field surface; 'sidebar'
 * is the Finder shape — glass rail, opaque content column. The scope is a
 * renderer concern (which surfaces thin); the main process only persists and
 * echoes it.
 */
export declare const GLASS_SCOPES: readonly ["window", "sidebar"];
export type GlassScope = (typeof GLASS_SCOPES)[number];
export declare const DEFAULT_GLASS_SCOPE: GlassScope;
/**
 * Electron `setBackgroundMaterial` values. `'auto'` is deliberately absent —
 * it lets DWM pick, which would silently erase the frost choice.
 */
export declare const WINDOWS_BACKGROUND_MATERIALS: readonly ["acrylic", "tabbed", "mica", "none"];
export type WindowsBackgroundMaterial = (typeof WINDOWS_BACKGROUND_MATERIALS)[number];
/**
 * Windows 11 22H2 (build 22621) is the floor Electron documents for
 * `setBackgroundMaterial`. Windows 11 still reports kernel 10.0; the build
 * number is the discriminator. Fail closed on a missing/unparseable release.
 *
 * @see https://www.electronjs.org/docs/latest/api/browser-window#winsetbackgroundmaterialmaterial-windows
 */
export declare const WINDOWS_GLASS_MIN_BUILD = 22621;
export interface TranslucencyState {
    intensity: number;
    /**
     * Glass only: native window opacity, on the same ramp Clear's lever uses.
     * Defaults to 0 (no fade) because fading a glass window fades its text too —
     * the very thing Glass exists to avoid. It is offered as a deliberate second
     * lever, never as part of the tint.
     */
    fade: number;
    mode: TranslucencyMode;
    material: GlassMaterial;
    scope: GlassScope;
}
/**
 * The half of the state that is scoped to the light/dark appearance.
 *
 * A tint that reads as a whisper over a dark palette is a milky sheet over a
 * light one, so one shared number cannot serve both — the same setting has to
 * mean a different amount in each appearance. `mode` stays global: clear vs
 * glass is a choice about the window, not about the palette.
 */
export type TranslucencyValues = Omit<TranslucencyState, 'mode'>;
export type Appearance = 'light' | 'dark';
/**
 * The untouched values for an appearance on this platform. Linux never reaches
 * here — translucency is unsupported there, so nothing resolves.
 */
export declare function defaultTranslucencyValues(appearance: Appearance, isWindows: boolean): TranslucencyValues;
/**
 * The renderer's book of translucency settings.
 *
 * `base` is the shared rung: a value the user set before appearances were
 * split (a migrated v1 state), or one they have never touched. An appearance
 * slot only carries the keys edited WHILE that appearance was painted, so
 * changing the tint in light mode leaves dark's alone and an untouched dark
 * still inherits whatever base says. That is the ladder — appearance over base
 * over default, per key, so \"unset\" keeps carrying over.
 *
 * The book is renderer-owned. The main process is handed the RESOLVED state
 * (see `resolveTranslucency`) because a window's backing, vibrancy and opacity
 * only ever concern the appearance actually on screen.
 */
export interface TranslucencyBook {
    mode: TranslucencyMode;
    base: Partial<TranslucencyValues>;
    light: Partial<TranslucencyValues>;
    dark: Partial<TranslucencyValues>;
}
export declare const TRANSLUCENCY_MIN = 0;
export declare const TRANSLUCENCY_MAX = 100;
/** Renderer slider granularity. Main accepts any integer in range. */
export declare const TRANSLUCENCY_STEP = 1;
/** Most see-through clear setting — floored so it stays usable, not invisible. */
export declare const TRANSLUCENCY_OPACITY_FLOOR = 0.3;
/**
 * Exponent for the clear intensity → opacity ramp. 1 is a linear ramp, which
 * spends the whole readable band (opacity ≳ 0.95) in the first few percent of
 * the lever. 2 holds that band across roughly the first third while leaving
 * both endpoints bit-identical to the linear ramp.
 */
export declare const TRANSLUCENCY_CURVE = 2;
export declare function clampIntensity(value: unknown): number;
/**
 * Whether this OS can do ANY translucency. Clear rides `setOpacity`, which
 * Electron documents as doing nothing on Linux, and glass needs a native
 * material Linux does not have — so the whole setting is dead there and the
 * row should not be shown at all.
 */
export declare function translucencySupportedOn(platform: string): boolean;
/**
 * Whether this OS can back glass with a first-party Electron material.
 * macOS: `setVibrancy`. Windows 11 22H2+: `setBackgroundMaterial`. Linux and
 * older Windows: no.
 */
export declare function glassSupportedOn(platform: string, release?: string): boolean;
/**
 * Glass needs a native window material, so unsupported platforms stay on
 * 'clear'.
 *
 * With no mode recorded, a glass-capable OS gets glass — it is the
 * better-looking half of the feature and the one worth finding, and
 * pre-selecting it costs a fresh profile nothing because the intensity still
 * starts at 0 (the whole feature is off until the user raises the lever).
 * `legacyIntensity` is the escape hatch: a profile that already carries a
 * NON-ZERO intensity but no mode predates this setting and has been rendering
 * as clear all along, so it keeps rendering as clear. Flipping a window
 * someone already tuned is the one thing a default must not do.
 */
export declare function normalizeMode(value: unknown, glassSupported: boolean, legacyIntensity?: number): TranslucencyMode;
/** Unknown or unsupported values fall back to the default material. */
export declare function normalizeMaterial(value: unknown): GlassMaterial;
/** Unknown or unsupported values fall back to whole-window glass. */
export declare function normalizeScope(value: unknown): GlassScope;
/** Parse a persisted translucency.json / IPC payload into a safe state. */
export declare function normalizeState(payload: unknown, glassSupported: boolean): TranslucencyState;
/**
 * The resolved state a surface should assume before anyone has said otherwise.
 *
 * Main needs this at window CREATION on a first launch: the renderer has not
 * reported yet, and a window created with the opaque backing cannot reliably
 * be swapped to glass moments later (see `windowBackingOptions`). Guessing the
 * appearance from `nativeTheme` is close enough — the renderer's first resolved
 * send corrects any mismatch while the window is still young, and every launch
 * after the first reads the persisted state instead.
 */
export declare function defaultTranslucencyState(appearance: Appearance, glassSupported: boolean, isWindows: boolean): TranslucencyState;
/**
 * Parse a persisted book, or migrate a flat v1 state into one.
 *
 * A v1 payload is a window someone already tuned, so its values land in `base`
 * — every appearance inherits exactly what was on screen before the upgrade,
 * and the new per-appearance defaults apply only where nothing was ever set.
 * The legacy clear rule rides along: a non-zero v1 intensity with no mode was
 * rendering as clear and keeps doing so.
 */
export declare function normalizeBook(payload: unknown, glassSupported: boolean): TranslucencyBook;
/**
 * Flatten the book for one appearance: appearance slot → base → default.
 *
 * This is the only thing outside the renderer's settings surface that should
 * ever be handed around — main, the CSS field surfaces, and every consumer of
 * `$translucency` all want the resolved answer for what is painted right now.
 */
export declare function resolveTranslucency(book: TranslucencyBook, appearance: Appearance, isWindows: boolean): TranslucencyState;
/**
 * Record an edit against the appearance being painted.
 *
 * The edit is written to the appearance slot rather than to base, so tuning
 * light mode is scoped to light mode. Base is left intact as the inheritance
 * rung for whichever appearance has not been touched.
 */
export declare function setTranslucencyValues(book: TranslucencyBook, appearance: Appearance, patch: Partial<TranslucencyValues>): TranslucencyBook;
/**
 * Native window opacity for a state.
 *
 * Under Clear the lever IS the opacity. Under Glass the lever paints the tint
 * and only the separate `fade` reaches the window, so a glass window stays at
 * 1 until the user opts into fading it — which is what keeps a tint drag from
 * touching anything native.
 *
 * Fade is gated on glass being ACTIVE, not merely selected. The light default
 * carries a single point of it so the window edge reads as glass rather than
 * as paint, and without this gate that point would follow someone who had
 * turned the tint to zero — leaving a window that asked to be opaque sitting
 * at 0.9999. Off has to mean off.
 */
export declare function windowOpacityFor(state: TranslucencyState): number;
/**
 * Whether glass is visually active. Both processes branch on this: main to
 * decide a window's backing, the renderer to decide whether to thin surfaces.
 */
export declare function glassActive({ intensity, mode }: TranslucencyState): boolean;
/**
 * Percent of the surface tint the renderer KEEPS at a given intensity. Linear
 * to zero: at 100 the tint is fully gone — bare platform glass — so the slider
 * spans the whole range from opaque theme to untinted blur. Text and cards
 * keep their own opaque tokens for contrast; only the field surfaces thin.
 */
export declare function glassSurfaceKeep(intensity: number): number;
/**
 * The vibrancy material a chat window should carry. 'sidebar' is the
 * long-standing default the titlebar band was designed against; glass mode
 * swaps the whole window onto the user's chosen material (setVibrancy is
 * cheap and animatable at runtime, unlike the backing).
 */
export declare function vibrancyFor(state: TranslucencyState): GlassMaterial | 'sidebar';
/**
 * The Windows 11 system backdrop a chat window should carry. 'none' while
 * glass is off so DWM does not keep drawing mica/acrylic under the opaque
 * themed backing.
 */
export declare function backgroundMaterialFor(state: TranslucencyState): WindowsBackgroundMaterial;
/** The frost rungs to offer on this platform. */
export declare function glassMaterialsFor(isWindows: boolean): readonly GlassMaterial[];
/**
 * The native frost a HUD-style transparent window should carry.
 *
 * Two gates, because the HUD's frost answers to more than the setting. The
 * material is the WINDOW's — nothing on the page can clip it — so it is only
 * ever right while the band actually covers the window below the bar;
 * `showing` is the renderer's answer to that (see `useHudGlass`). The setting
 * is the other half: Glass off, or the tint at zero, means no frost at all.
 *
 * The off answer is `null` rather than a resting material, which is the one
 * way this differs from `vibrancyFor`. A chat window is opaque and keeps
 * 'sidebar' under its titlebar band whatever the setting says; a transparent
 * window has no opaque page to hide an unwanted material behind, so off has
 * to mean off or the frost is a grey slab hanging over someone else's app.
 */
export declare function hudFrostFor(state: TranslucencyState, showing: boolean): {
    backgroundMaterial: WindowsBackgroundMaterial;
    vibrancy: GlassMaterial | null;
};
/**
 * The rung the picker highlights. A frost with no rung of its own here — a
 * Mac's 'header' read on Windows — folds onto the rung that renders the same
 * backdrop, so the picker shows a truthful selection without rewriting the
 * value the user saved on their other machine.
 */
export declare function glassMaterialForPicker(material: GlassMaterial, isWindows: boolean): GlassMaterial;
