import type { ReactNode } from 'react';
import type { MessageKey } from '../../i18n';
import type { ZavorthLocale } from '../../i18n/locales';
import type { IconName } from '../../icons/registry';

/**
 * Identifier of a settings tab.
 *
 * The identifiers are stable strings because they travel in the address bar:
 * a tab that can be linked to has to have a name that survives a release.
 */
export type SettingsTabId = 'general' | 'appearance' | 'about' | 'providers' | (string & {});

/** Extension tab supplied by desktop or plugins. */
export interface SettingsExtraTab {
  readonly id: SettingsTabId;
  readonly label: string;
  readonly icon: IconName;
  readonly render: () => ReactNode;
  readonly gapBefore?: boolean;
}

/** One entry of the settings navigation. */
export interface SettingsTabDefinition {
  /** Identifier of the tab. */
  readonly id: SettingsTabId;
  /** Catalogue key holding the name of the tab. */
  readonly labelKey: MessageKey;
  /** Icon that stands for the tab. */
  readonly icon: IconName;
  /** Separates the entry from the group above it. */
  readonly gapBefore?: boolean;
}

/**
 * Facts about the machine the desktop runs on.
 *
 * Every field is optional because a surface may render before the host has
 * answered. A missing fact is shown as unknown, never invented.
 */
export interface SettingsSystemInfo {
  /** Version of the application. */
  readonly appVersion?: string;
  /** Operating system the desktop runs on, named for the operator. */
  readonly platform?: string;
  /** Processor architecture, named for the operator. */
  readonly architecture?: string;
  /** Version of the runtime that draws the window. */
  readonly electronVersion?: string;
  /** Folder of the workspace the operator has chosen. */
  readonly workspacePath?: string;
}

/**
 * How far the host got while reading the facts of the machine.
 *
 * The four states are different facts, and collapsing them into one hides a
 * failure behind a word. A screen that is still loading says so; a screen
 * that failed says so and offers another attempt; a screen that has no
 * bridge to read from says that instead of pretending the facts are unknown.
 */
export type SettingsSystemInfoStatus = 'loading' | 'ready' | 'unavailable' | 'error';

/**
 * What the settings surface needs from the host that renders it.
 *
 * The surface never reaches for the machine on its own: it reads the facts it
 * is given and asks the host to change what the operator changed. A host that
 * cannot answer leaves the answer out, and the surface says so.
 */
export interface SettingsHost {
  /** Locale every message is resolved in. */
  readonly locale: ZavorthLocale;
  /** Whether the desktop follows the language of the operating system. */
  readonly followsSystemLocale: boolean;
  /**
   * The language tag the operating system reports.
   *
   * The surface resolves it itself, so it can tell the operator which
   * language the system asked for and whether the product carries it.
   */
  readonly systemLanguageTag?: string | null;
  /**
   * Changes the language.
   *
   * A `null` locale means "follow the system", which is a decision the
   * operator can make and undo. The call rejects when the choice could not
   * be persisted: the surface then says that the change is live in this
   * window but was not saved.
   */
  readonly onLocaleChange: (locale: ZavorthLocale | null) => void | Promise<void>;
  /** How far the host got while reading the facts of the machine. */
  readonly systemInfoStatus: SettingsSystemInfoStatus;
  /** Facts about the machine, when the host knows them. */
  readonly systemInfo?: SettingsSystemInfo | undefined;
  /** Called when the operator asks to read the facts of the machine again. */
  readonly onRetrySystemInfo?: () => void;
}
