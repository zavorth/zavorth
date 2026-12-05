/**
 * Selected-text capture for the Companion summon.
 *
 * The operator selects text in a browser, presses the Companion shortcut, and
 * expects that text to arrive in the card. Windows has no neutral "read the
 * selection" API, so the only honest mechanism is the clipboard: snapshot the
 * clipboard, send Ctrl+C to the focused browser, read what landed, then put the
 * operator's clipboard back exactly as it was.
 *
 * The capture is deliberately narrow:
 * - Windows only. Other platforms fail closed instead of guessing.
 * - Browser foreground only. Ctrl+C in a terminal is SIGINT, so the process
 *   check happens before the keystroke leaves this module.
 * - Any failure (no browser, unreadable clipboard, timeout, keystroke error)
 *   returns null and leaves the Companion to open normally.
 *
 * The clipboard is restored from text/html/rtf/image/bookmark plus the raw
 * buffers of every other advertised format. If the snapshot cannot represent
 * what is already on the clipboard, the capture aborts rather than clearing
 * data it cannot put back.
 */

import { spawn } from 'node:child_process';

export interface ClipboardImageLike {
  isEmpty(): boolean;
  toPNG(): Buffer;
}

export interface ClipboardBookmarkLike {
  title: string;
  url: string;
}

export interface ClipboardWritePayload {
  text?: string;
  html?: string;
  rtf?: string;
  image?: ClipboardImageLike;
  bookmark?: ClipboardBookmarkLike;
}

/**
 * The slice of Electron's clipboard this module needs. Main passes the real
 * clipboard at the boundary; tests pass a fake.
 */
export interface ClipboardPort {
  availableFormats(): readonly string[];
  readText(): string;
  readHTML(): string;
  readRTF(): string;
  readImage(): ClipboardImageLike;
  readBookmark(): ClipboardBookmarkLike;
  readBuffer(format: string): Buffer;
  write(data: ClipboardWritePayload): void;
  writeBuffer(format: string, buffer: Buffer): void;
  clear(): void;
}

export interface ClipboardSnapshot {
  readonly formats: readonly string[];
  readonly text: string;
  readonly html: string;
  readonly rtf: string;
  readonly image: ClipboardImageLike | null;
  readonly bookmark: ClipboardBookmarkLike | null;
  readonly buffers: ReadonlyMap<string, Buffer>;
}

export interface ForegroundCopyResult {
  readonly processName: string;
  readonly copySent: boolean;
}

export interface BrowserSelectionCaptureDeps {
  readonly platform?: NodeJS.Platform;
  readonly clipboard: ClipboardPort;
  readonly copySelectionFromForeground?: () => Promise<ForegroundCopyResult>;
  readonly sleep?: (ms: number) => Promise<void>;
  readonly now?: () => number;
  readonly pollIntervalMs?: number;
  readonly timeoutMs?: number;
  readonly log?: (message: string) => void;
}

export const BROWSER_PROCESS_NAMES: readonly string[] = Object.freeze([
  'arc',
  'brave',
  'chrome',
  'firefox',
  'msedge',
  'opera',
  'vivaldi',
  'zen',
]);

const COPIED_MARKER = 'COPIED';
const DEFAULT_POLL_INTERVAL_MS = 25;
const DEFAULT_TIMEOUT_MS = 700;
const POWERSHELL_TIMEOUT_MS = 2500;

/**
 * Ctrl+C reaches the window that is in the foreground. The same PowerShell
 * invocation reports that window's process name, so the browser gate and the
 * keystroke cannot disagree about which app is being copied from.
 */
const WINDOWS_COPY_SELECTION_SCRIPT = [
  'Add-Type -Namespace Zavorth -Name Selection -MemberDefinition @\'',
  '[DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();',
  '[DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint lpdwProcessId);',
  '[DllImport("user32.dll")] public static extern void keybd_event(byte bVk, byte bScan, uint dwFlags, UIntPtr dwExtraInfo);',
  '\'@;',
  '$handle = [Zavorth.Selection]::GetForegroundWindow();',
  '$processId = 0;',
  '[void][Zavorth.Selection]::GetWindowThreadProcessId($handle, [ref]$processId);',
  '$processName = (Get-Process -Id $processId -ErrorAction SilentlyContinue).ProcessName;',
  'Write-Output $processName;',
  "$isBrowser = $processName -match '^(arc|brave|chrome|firefox|msedge|opera|vivaldi|zen)$';",
  'if ($isBrowser) {',
  '  [Zavorth.Selection]::keybd_event(0x11, 0, 0, [UIntPtr]::Zero);',
  '  Start-Sleep -Milliseconds 20;',
  '  [Zavorth.Selection]::keybd_event(0x43, 0, 0, [UIntPtr]::Zero);',
  '  [Zavorth.Selection]::keybd_event(0x43, 0, 2, [UIntPtr]::Zero);',
  '  Start-Sleep -Milliseconds 20;',
  '  [Zavorth.Selection]::keybd_event(0x11, 0, 2, [UIntPtr]::Zero);',
  `  Write-Output '${COPIED_MARKER}';`,
  '}',
].join('\n');

/** Whether a process name belongs to a supported browser. */
export function isBrowserProcessName(rawProcessName: string): boolean {
  const normalized = rawProcessName
    .trim()
    .replace(/^.*[\\/]/, '')
    .replace(/\.exe$/i, '')
    .toLowerCase();

  return BROWSER_PROCESS_NAMES.includes(normalized);
}

/**
 * Reads the focused browser's selection into the Companion.
 *
 * Returns the selected text, or null when the capture is not applicable or
 * cannot be completed safely. The clipboard is restored before this resolves.
 */
export async function captureBrowserSelection(
  deps: BrowserSelectionCaptureDeps,
): Promise<string | null> {
  const platform = deps.platform ?? process.platform;
  if (platform !== 'win32') {
    return null;
  }

  const snapshot = readClipboardSnapshot(deps.clipboard, deps.log);
  if (!snapshot) {
    return null;
  }

  try {
    deps.clipboard.clear();
    const copy = deps.copySelectionFromForeground ?? copySelectionFromForeground;
    const result = await copy();

    if (!result.copySent || !isBrowserProcessName(result.processName)) {
      return null;
    }

    return await waitForClipboardText(deps);
  } catch (error) {
    deps.log?.(`selection capture failed: ${error instanceof Error ? error.message : String(error)}`);
    return null;
  } finally {
    restoreClipboardSnapshot(deps.clipboard, snapshot, deps.log);
  }
}

/** Snapshots every clipboard format this module can put back. */
export function readClipboardSnapshot(
  clipboard: ClipboardPort,
  log?: (message: string) => void,
): ClipboardSnapshot | null {
  let formats: readonly string[] = [];

  try {
    formats = clipboard.availableFormats();
  } catch (error) {
    log?.(`clipboard formats unavailable: ${describeError(error)}`);
    return null;
  }

  const buffers = new Map<string, Buffer>();
  for (const format of formats) {
    try {
      const buffer = clipboard.readBuffer(format);
      if (buffer && buffer.length > 0) {
        buffers.set(format, Buffer.from(buffer));
      }
    } catch {
      // Some advertised formats are not readable as buffers. The structured
      // snapshot below still covers the common ones.
    }
  }

  const text = readSafely(() => clipboard.readText(), '');
  const html = readSafely(() => clipboard.readHTML(), '');
  const rtf = readSafely(() => clipboard.readRTF(), '');
  const image = readSafely(() => {
    const candidate = clipboard.readImage();
    return candidate.isEmpty() ? null : candidate;
  }, null);
  const bookmark = readSafely(() => {
    const candidate = clipboard.readBookmark();
    return candidate.url || candidate.title ? candidate : null;
  }, null);

  const hasRestorableData =
    Boolean(text || html || rtf || image || bookmark) || buffers.size > 0;

  if (formats.length > 0 && !hasRestorableData) {
    log?.('clipboard snapshot is not restorable; refusing to clear it');
    return null;
  }

  return { formats, text, html, rtf, image, bookmark, buffers };
}

/** Puts a snapshot back, best effort, without inventing missing content. */
export function restoreClipboardSnapshot(
  clipboard: ClipboardPort,
  snapshot: ClipboardSnapshot,
  log?: (message: string) => void,
): void {
  try {
    clipboard.clear();
  } catch (error) {
    log?.(`clipboard clear failed during restore: ${describeError(error)}`);
    return;
  }

  const payload: ClipboardWritePayload = {};
  if (snapshot.text) payload.text = snapshot.text;
  if (snapshot.html) payload.html = snapshot.html;
  if (snapshot.rtf) payload.rtf = snapshot.rtf;
  if (snapshot.image) payload.image = snapshot.image;
  if (snapshot.bookmark) payload.bookmark = snapshot.bookmark;

  if (Object.keys(payload).length > 0) {
    try {
      clipboard.write(payload);
    } catch (error) {
      log?.(`structured clipboard restore failed: ${describeError(error)}`);
    }
  }

  for (const [format, buffer] of snapshot.buffers) {
    if (isCoveredByStructuredWrite(format, snapshot)) {
      continue;
    }
    try {
      clipboard.writeBuffer(format, buffer);
    } catch {
      // A format can be readable but not writable. Preserve the rest.
    }
  }
}

/**
 * `clipboard.write` already restores these formats, so writing the raw buffer
 * as well would duplicate content. Only skip when the structured value is
 * actually present: a failed structured read must fall back to its buffer.
 */
function isCoveredByStructuredWrite(format: string, snapshot: ClipboardSnapshot): boolean {
  switch (format) {
    case 'text/plain':
      return snapshot.text.length > 0;
    case 'text/html':
      return snapshot.html.length > 0;
    case 'text/rtf':
      return snapshot.rtf.length > 0;
    case 'image/png':
      return snapshot.image !== null;
    default:
      return false;
  }
}

async function waitForClipboardText(
  deps: BrowserSelectionCaptureDeps,
): Promise<string | null> {
  const sleep = deps.sleep ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
  const now = deps.now ?? Date.now;
  const pollIntervalMs = deps.pollIntervalMs ?? DEFAULT_POLL_INTERVAL_MS;
  const timeoutMs = deps.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const deadline = now() + timeoutMs;

  while (now() < deadline) {
    const text = readSafely(() => deps.clipboard.readText(), '').trim();
    if (text) {
      return text;
    }
    await sleep(pollIntervalMs);
  }

  return null;
}

async function copySelectionFromForeground(): Promise<ForegroundCopyResult> {
  const output = await runPowerShell(WINDOWS_COPY_SELECTION_SCRIPT);
  const lines = output
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

  const processName = lines.find((line) => line !== COPIED_MARKER) ?? '';
  return {
    processName,
    copySent: lines.includes(COPIED_MARKER),
  };
}

function runPowerShell(script: string): Promise<string> {
  return new Promise<string>((resolve, reject) => {
    const child = spawn(
      'powershell',
      ['-NoProfile', '-NonInteractive', '-WindowStyle', 'Hidden', '-Command', script],
      { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true },
    );

    let stdout = '';
    let stderr = '';
    let settled = false;

    const finish = (action: () => void) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      action();
    };

    const timer = setTimeout(() => {
      child.kill();
      finish(() => reject(new Error('foreground selection copy timed out')));
    }, POWERSHELL_TIMEOUT_MS);

    child.stdout?.setEncoding('utf8');
    child.stderr?.setEncoding('utf8');
    child.stdout?.on('data', (chunk: string) => {
      stdout += chunk;
    });
    child.stderr?.on('data', (chunk: string) => {
      stderr += chunk;
    });

    child.once('error', (error: unknown) => {
      finish(() => reject(new Error(describeError(error))));
    });

    child.once('close', (code) => {
      if (code === 0) {
        finish(() => resolve(stdout));
        return;
      }
      const detail = stderr.trim() ? ` ${stderr.trim()}` : '';
      finish(() => reject(new Error(`powershell exited with ${String(code)}.${detail}`)));
    });
  });
}

function readSafely<T>(read: () => T, fallback: T): T {
  try {
    return read();
  } catch {
    return fallback;
  }
}

function describeError(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
