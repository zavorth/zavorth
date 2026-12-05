/**
 * Electron Desktop Launcher Adapter
 *
 * Discovers and starts the Zavorth Desktop Electron application across
 * Windows, macOS, and Linux, supporting both production binaries and dev workspaces.
 */

import { spawn, type ChildProcess } from 'node:child_process';
import * as fs from 'node:fs';
import * as path from 'node:path';
import type { IDesktopLauncherPort } from '../domain/ports/IDesktopLauncherPort.js';
import type { DesktopLaunchOptions, DesktopLaunchResult } from '../domain/models/DesktopLaunchResult.js';

export interface DesktopLauncherAdapterDependencies {
  readonly projectRoot?: string;
  readonly platform?: NodeJS.Platform;
  readonly env?: Record<string, string | undefined>;
  readonly fsExistsSync?: (filePath: string) => boolean;
  readonly spawnProcess?: (
    command: string,
    args: readonly string[],
    options: Record<string, unknown>,
  ) => ChildProcess;
}

export class ElectronDesktopLauncherAdapter implements IDesktopLauncherPort {
  private readonly projectRoot: string;
  private readonly platform: NodeJS.Platform;
  private readonly env: Record<string, string | undefined>;
  private readonly fileExists: (filePath: string) => boolean;
  private readonly spawnProcess: (
    command: string,
    args: readonly string[],
    options: Record<string, unknown>,
  ) => ChildProcess;

  public constructor(dependencies: DesktopLauncherAdapterDependencies = {}) {
    this.platform = dependencies.platform || process.platform;
    this.projectRoot = this.pathApi.resolve(dependencies.projectRoot || process.cwd());
    this.env = dependencies.env || process.env;
    this.fileExists = dependencies.fsExistsSync || fs.existsSync;
    this.spawnProcess = dependencies.spawnProcess || (spawn as unknown as ElectronDesktopLauncherAdapter['spawnProcess']);
  }

  /**
   * Path semantics follow the target platform, not the host. A Windows
   * launcher must build and compare Windows paths even when the process runs
   * on another OS (tests and remote control planes rely on this seam).
   */
  private get pathApi(): typeof path.win32 {
    return this.platform === 'win32' ? path.win32 : path.posix;
  }

  public async locateDesktopBinary(): Promise<string | null> {
    const explicitPath = this.env.ZAVORTH_DESKTOP_PATH;
    if (explicitPath && this.fileExists(explicitPath)) {
      return this.pathApi.resolve(explicitPath);
    }

    const candidatePaths: string[] = [];

    if (this.platform === 'win32') {
      const localAppData = this.env.LOCALAPPDATA || '';
      const programFiles = this.env.ProgramFiles || '';
      const programFilesX86 = this.env['ProgramFiles(x86)'] || '';

      if (localAppData) {
        candidatePaths.push(
          this.pathApi.join(
            localAppData,
            'Programs',
            'Zavorth',
            'apps',
            'zavorth-desktop',
            'Zavorth Desktop.exe',
          ),
        );
        candidatePaths.push(
          this.pathApi.join(
            localAppData,
            'Programs',
            'zavorth',
            'apps',
            'zavorth-desktop',
            'Zavorth Desktop.exe',
          ),
        );
        candidatePaths.push(this.pathApi.join(localAppData, 'Programs', 'Zavorth', 'Zavorth.exe'));
        candidatePaths.push(this.pathApi.join(localAppData, 'Programs', 'zavorth', 'Zavorth.exe'));
      }
      if (programFiles) {
        candidatePaths.push(
          this.pathApi.join(
            programFiles,
            'Zavorth',
            'apps',
            'zavorth-desktop',
            'Zavorth Desktop.exe',
          ),
        );
        candidatePaths.push(this.pathApi.join(programFiles, 'Zavorth', 'Zavorth.exe'));
      }
      if (programFilesX86) {
        candidatePaths.push(
          this.pathApi.join(
            programFilesX86,
            'Zavorth',
            'apps',
            'zavorth-desktop',
            'Zavorth Desktop.exe',
          ),
        );
        candidatePaths.push(this.pathApi.join(programFilesX86, 'Zavorth', 'Zavorth.exe'));
      }

      candidatePaths.push(
        this.pathApi.join(
          this.projectRoot,
          'apps',
          'zavorth-desktop',
          'release',
          'Zavorth-win32-x64',
          'Zavorth Desktop.exe',
        ),
      );
      candidatePaths.push(this.pathApi.join(this.projectRoot, 'apps', 'zavorth-desktop', 'release', 'win-unpacked', 'Zavorth.exe'));
      candidatePaths.push(this.pathApi.join(this.projectRoot, 'desktop', 'Zavorth.exe'));
    } else if (this.platform === 'darwin') {
      const home = this.env.HOME || '';
      candidatePaths.push('/Applications/Zavorth.app/Contents/MacOS/Zavorth');
      if (home) {
        candidatePaths.push(this.pathApi.join(home, 'Applications', 'Zavorth.app', 'Contents', 'MacOS', 'Zavorth'));
      }
      candidatePaths.push(this.pathApi.join(this.projectRoot, 'apps', 'zavorth-desktop', 'release', 'mac', 'Zavorth.app', 'Contents', 'MacOS', 'Zavorth'));
    } else {
      candidatePaths.push('/usr/bin/zavorth-desktop');
      candidatePaths.push('/usr/local/bin/zavorth-desktop');
      candidatePaths.push(this.pathApi.join(this.projectRoot, 'apps', 'zavorth-desktop', 'release', 'linux-unpacked', 'zavorth'));
    }

    for (const candidate of candidatePaths) {
      if (this.fileExists(candidate)) {
        return this.pathApi.resolve(candidate);
      }
    }

    return null;
  }

  public async isDevelopmentAvailable(): Promise<boolean> {
    const desktopPkgPath = this.pathApi.join(this.projectRoot, 'apps', 'zavorth-desktop', 'package.json');
    return this.fileExists(desktopPkgPath);
  }

  public async launch(options: DesktopLaunchOptions = {}): Promise<DesktopLaunchResult> {
    if (options.dev) {
      return this.launchDevelopment(options);
    }

    const binaryPath = await this.locateDesktopBinary();
    if (!binaryPath) {
      return {
        success: false,
        mode: 'not_found',
        message: 'Zavorth Desktop executable not found on host.',
      };
    }

    try {
      const isDetached = !options.wait;
      const child = this.spawnProcess(binaryPath, [], {
        detached: isDetached,
        stdio: isDetached ? 'ignore' : 'inherit',
        windowsHide: false,
        cwd: options.workingDirectory || this.pathApi.dirname(binaryPath),
      });

      if (isDetached && child.unref) {
        child.unref();
      }

      return {
        success: true,
        mode: 'installed',
        path: binaryPath,
        processId: child.pid,
        message: `Zavorth Desktop launched successfully from ${binaryPath}`,
      };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      return {
        success: false,
        mode: 'installed',
        path: binaryPath,
        message: `Failed to spawn Zavorth Desktop binary: ${message}`,
      };
    }
  }

  private async launchDevelopment(options: DesktopLaunchOptions): Promise<DesktopLaunchResult> {
    const desktopDir = this.pathApi.join(this.projectRoot, 'apps', 'zavorth-desktop');
    const isWindows = this.platform === 'win32';
    const npmCmd = isWindows ? 'npm.cmd' : 'npm';

    try {
      const isDetached = !options.wait;
      const child = this.spawnProcess(npmCmd, ['run', 'dev'], {
        detached: isDetached,
        stdio: isDetached ? 'ignore' : 'inherit',
        windowsHide: false,
        shell: isWindows,
        cwd: desktopDir,
      });

      if (isDetached && child.unref) {
        child.unref();
      }

      return {
        success: true,
        mode: 'development',
        path: desktopDir,
        processId: child.pid,
        message: `Zavorth Desktop development server launched (npm run dev in apps/zavorth-desktop)`,
      };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      return {
        success: false,
        mode: 'development',
        path: desktopDir,
        message: `Failed to start desktop development server: ${message}`,
      };
    }
  }
}
