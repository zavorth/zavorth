/**
 * Voice OS paste bridge — the keystroke that pastes into the focused field.
 *
 * Writing into another application is a copy followed by a paste: the
 * clipboard carries the text and the keystroke decides where it lands. The
 * clipboard belongs to the machine; so does the keystroke. This bridge is
 * therefore the host's implementation of `VoicePastePort`, and it fails
 * honestly: when the platform cannot deliver the keystroke, the error travels
 * up and the dictation falls back to keeping the text in the clipboard, which
 * the receipt records as `copied` instead of `written`.
 *
 * The strategy is per platform and there is no universal fallback: pretending
 * that a paste happened is worse than not pasting at all.
 */

import { spawn } from 'node:child_process';

import type { VoicePastePort } from '../dictation/VoiceDictationTargetAdapter.js';

/** Runs the platform command that delivers the keystroke. */
export type VoicePasteCommandRunner = (
  command: string,
  args: readonly string[],
) => Promise<void>;

export type VoiceOsPasteBridgeOptions = {
  /** The platform to answer for; defaults to the current one. */
  platform?: NodeJS.Platform;
  /** Runs the platform command; injected by tests. */
  run?: VoicePasteCommandRunner;
};

/**
 * The Windows keystroke.
 *
 * `keybd_event` delivers the key to the window that is in the foreground,
 * which is the application the operator was typing in — the Zavorth window is
 * not focused while the dictation runs. The child process is hidden and does
 * not take the focus.
 */
const WINDOWS_PASTE_SCRIPT = [
  'Add-Type -Namespace Zavorth -Name Key -MemberDefinition @\'',
  '[DllImport("user32.dll")] public static extern void keybd_event(byte bVk, byte bScan, uint dwFlags, UIntPtr dwExtraInfo);',
  '\'@;',
  '[Zavorth.Key]::keybd_event(0x11, 0, 0, [UIntPtr]::Zero);',
  '[Zavorth.Key]::keybd_event(0x56, 0, 0, [UIntPtr]::Zero);',
  '[Zavorth.Key]::keybd_event(0x56, 0, 2, [UIntPtr]::Zero);',
  '[Zavorth.Key]::keybd_event(0x11, 0, 2, [UIntPtr]::Zero);',
].join(' ');

/** The macOS keystroke, delivered through the accessibility API. */
const MAC_PASTE_SCRIPT =
  'tell application "System Events" to keystroke "v" using command down';

export class VoiceOsPasteBridge implements VoicePastePort {
  private readonly platform: NodeJS.Platform;
  private readonly run: VoicePasteCommandRunner;

  constructor(options: VoiceOsPasteBridgeOptions = {}) {
    this.platform = options.platform ?? process.platform;
    this.run = options.run ?? runCommand;
  }

  /** Whether this platform has a way to deliver the keystroke at all. */
  public isSupported(): boolean {
    return isSupportedPlatform(this.platform);
  }

  /** The command this platform uses, for the doctor to report. */
  public describe(): string {
    switch (this.platform) {
      case 'win32':
        return 'powershell keybd_event';
      case 'darwin':
        return 'osascript System Events';
      case 'linux':
        return 'xdotool ctrl+v';
      default:
        return 'unsupported';
    }
  }

  public async pasteIntoFocusedField(): Promise<void> {
    switch (this.platform) {
      case 'win32':
        await this.run('powershell', [
          '-NoProfile',
          '-NonInteractive',
          '-WindowStyle',
          'Hidden',
          '-Command',
          WINDOWS_PASTE_SCRIPT,
        ]);
        return;
      case 'darwin':
        await this.run('osascript', ['-e', MAC_PASTE_SCRIPT]);
        return;
      case 'linux':
        await this.run('xdotool', ['key', '--clearmodifiers', 'ctrl+v']);
        return;
      default:
        throw new Error(
          `Zavorth cannot paste into the focused field on "${this.platform}": no keystroke bridge is available for this platform.`,
        );
    }
  }
}

/** Whether a platform can deliver the paste keystroke. */
export const isSupportedPlatform = (platform: NodeJS.Platform): boolean =>
  platform === 'win32' || platform === 'darwin' || platform === 'linux';

const runCommand = (command: string, args: readonly string[]): Promise<void> =>
  new Promise((resolve, reject) => {
    const child = spawn(command, [...args], {
      stdio: ['ignore', 'ignore', 'pipe'],
      windowsHide: true,
    });

    let stderr = '';
    child.stderr?.setEncoding('utf8');
    child.stderr?.on('data', (chunk) => {
      stderr += String(chunk || '');
    });

    child.once('error', (error: unknown) => {
      reject(
        new Error(
          `The paste keystroke could not be delivered ("${command}"): ${
            error instanceof Error ? error.message : String(error)
          }`,
        ),
      );
    });

    child.once('close', (code) => {
      if (code === 0) {
        resolve();
        return;
      }
      reject(
        new Error(
          `The paste keystroke could not be delivered ("${command}" exited with ${String(code)}).${
            stderr.trim() ? ` ${stderr.trim()}` : ''
          }`,
        ),
      );
    });
  });
