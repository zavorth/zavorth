/**
 * Desktop Launcher Port Interface (Hexagonal Architecture)
 */

import type { DesktopLaunchOptions, DesktopLaunchResult } from '../models/DesktopLaunchResult.js';

export interface IDesktopLauncherPort {
  /**
   * Discovers the absolute path to the desktop binary, if installed.
   */
  locateDesktopBinary(): Promise<string | null>;

  /**
   * Checks whether the local workspace has an active desktop dev environment.
   */
  isDevelopmentAvailable(): Promise<boolean>;

  /**
   * Launches the desktop application surface.
   */
  launch(options?: DesktopLaunchOptions): Promise<DesktopLaunchResult>;
}
