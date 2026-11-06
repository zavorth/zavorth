/**
 * Application Use Case: Launch Desktop Surface
 *
 * Coordinates desktop surface discovery and execution across environments.
 */

import type { IDesktopLauncherPort } from '../domain/ports/IDesktopLauncherPort.js';
import type { DesktopLaunchOptions, DesktopLaunchResult } from '../domain/models/DesktopLaunchResult.js';

export class LaunchDesktopUseCase {
  private readonly launcher: IDesktopLauncherPort;

  public constructor(launcher: IDesktopLauncherPort) {
    this.launcher = launcher;
  }

  public async execute(options: DesktopLaunchOptions = {}): Promise<DesktopLaunchResult> {
    const devRequested = Boolean(options.dev);

    if (devRequested) {
      const devAvailable = await this.launcher.isDevelopmentAvailable();
      if (!devAvailable) {
        return {
          success: false,
          mode: 'not_found',
          message: 'Desktop development environment not found in current workspace (apps/zavorth-desktop).',
        };
      }
      return this.launcher.launch({ ...options, dev: true });
    }

    const binaryPath = await this.launcher.locateDesktopBinary();
    if (binaryPath) {
      return this.launcher.launch({ ...options, dev: false });
    }

    const devAvailable = await this.launcher.isDevelopmentAvailable();
    if (devAvailable) {
      return this.launcher.launch({ ...options, dev: true });
    }

    return {
      success: false,
      mode: 'not_found',
      message: 'Zavorth Desktop is not installed and no local dev environment was detected.\nDownload and install Zavorth Desktop or run in a workspace containing apps/zavorth-desktop.',
    };
  }
}
