/**
 * Desktop Launch Domain Models & Result Contracts
 */

export type DesktopLaunchMode = 'installed' | 'development' | 'not_found';

export interface DesktopLaunchOptions {
  readonly wait?: boolean;
  readonly dev?: boolean;
  readonly workingDirectory?: string;
}

export interface DesktopLaunchResult {
  readonly success: boolean;
  readonly mode: DesktopLaunchMode;
  readonly path?: string;
  readonly processId?: number;
  readonly message: string;
}
