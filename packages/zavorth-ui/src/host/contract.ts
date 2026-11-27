import type { ZavorthLocale } from '../i18n/locales';
import type { ThemeMode } from '../themes/types';

/**
 * Which kind of shell is hosting the UI.
 *
 * The package never branches on this to change behaviour; it exists so that a
 * surface can tell the operator where an action will land.
 */
export type ZavorthHostKind = 'desktop' | 'web';

/** Specification for a floating surface window managed by the host. */
export interface FloatingSurfaceWindowSpec {
  readonly id: string;
  readonly surfaceType: 'island' | 'hud' | 'companion' | 'quick-entry' | 'wake-indicator';
  readonly width: number;
  readonly height: number;
  readonly x?: number;
  readonly y?: number;
  readonly alwaysOnTop?: boolean;
  readonly transparent?: boolean;
  readonly frame?: boolean;
  readonly focusable?: boolean;
  readonly title?: string;
}

/** Host controller for floating surface windows (ADR-007: single window owner). */
export interface FloatingSurfaceWindowController {
  readonly openSurface: (spec: FloatingSurfaceWindowSpec) => Promise<{ id: string; ok: boolean; error?: string }>;
  readonly hideSurface?: (id: string) => Promise<void>;
  readonly closeSurface: (id: string) => Promise<void>;
  readonly updateGeometry: (id: string, geometry: { width?: number; height?: number; x?: number; y?: number }) => Promise<void>;
  readonly setAlwaysOnTop: (id: string, alwaysOnTop: boolean) => Promise<void>;
  readonly listOpenSurfaces?: () => Promise<readonly string[]>;
}

/** Severity of a host notification. */
export type ZavorthHostNotificationTone = 'neutral' | 'success' | 'warning' | 'danger';

/** A message the host shows outside the UI tree. */
export interface ZavorthHostNotification {
  readonly title: string;
  readonly body?: string;
  readonly tone?: ZavorthHostNotificationTone;
}

/**
 * What the host is able to do.
 *
 * Every capability is optional. A surface that needs one must ask whether it
 * exists before it uses it, and must offer a way forward when it does not —
 * that is the difference between a capability and a promise.
 */
export interface ZavorthHostCapabilities {
  /** Which shell is hosting the UI. */
  readonly kind: ZavorthHostKind;
  /** Opens a URL in the operator's browser or the system's default handler. */
  readonly openExternal?: (url: string) => Promise<void>;
  /** Reads the system clipboard. */
  readonly readClipboard?: () => Promise<string>;
  /** Writes to the system clipboard. */
  readonly writeClipboard?: (text: string) => Promise<void>;
  /** Asks the operator for a directory. Resolves to `null` when cancelled. */
  readonly pickDirectory?: () => Promise<string | null>;
  /** Asks the operator for files. Resolves to an empty list when cancelled. */
  readonly pickFiles?: () => Promise<readonly string[]>;
  /** Shows a path in the operating system's file manager. */
  readonly revealPath?: (path: string) => Promise<void>;
  /** Shows a message outside the UI tree. */
  readonly notify?: (notification: ZavorthHostNotification) => void;
  /** Manages native or overlay floating surface windows without leaking BrowserWindow into components (ADR-007). */
  readonly floatingSurfaces?: FloatingSurfaceWindowController;
}

/**
 * The environment the host controls.
 *
 * Locale and theme are host decisions. The UI reads them and never changes
 * them on its own, because a surface that quietly switched the theme would
 * fight the operator's preference.
 *
 * The theme has two parts, and the host keeps them apart: the mode decides
 * brightness and the skin decides identity. A host that only cares about
 * brightness leaves the skin alone.
 */
export interface ZavorthHostEnvironment {
  /** Locale every message is resolved in. */
  readonly locale: ZavorthLocale;
  /** Brightness the host wants applied. */
  readonly themeMode: ThemeMode;
  /** Skin the host wants applied. */
  readonly themeSkinId: string;
  /** Changes the brightness. */
  readonly setThemeMode: (mode: ThemeMode) => void;
  /** Changes the skin. */
  readonly setThemeSkin: (skinId: string) => void;
}

/** Everything the UI package needs from its host. */
export interface ZavorthHost {
  readonly capabilities: ZavorthHostCapabilities;
  readonly environment: ZavorthHostEnvironment;
}

/**
 * Builds a host.
 *
 * The builder exists so that a missing capability is an explicit `undefined`
 * at the composition site rather than a method that throws when it is called.
 */
export function createHost(
  capabilities: ZavorthHostCapabilities,
  environment: ZavorthHostEnvironment,
): ZavorthHost {
  return { capabilities, environment };
}
