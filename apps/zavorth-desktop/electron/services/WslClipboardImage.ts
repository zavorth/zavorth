import { execFileSync } from 'node:child_process';
import os from 'node:os';

/**
 * Pull a Windows-host clipboard image from inside WSL2 via PowerShell
 * (WSLg bridges text but not images). Returns PNG bytes or null; the exec
 * seam is injectable for tests. Never throws.
 */

// STA is mandatory: System.Windows.Forms.Clipboard throws off a
// single-threaded apartment. Base64 output (not raw bytes) so the PNG
// survives stdout text decoding intact.
const PS_SCRIPT = [
  'Add-Type -AssemblyName System.Windows.Forms,System.Drawing',
  '$img = [System.Windows.Forms.Clipboard]::GetImage()',
  'if ($null -eq $img) { exit 0 }',
  '$ms = New-Object System.IO.MemoryStream',
  '$img.Save($ms, [System.Drawing.Imaging.ImageFormat]::Png)',
  '[Console]::Out.Write([System.Convert]::ToBase64String($ms.ToArray()))',
].join('\n');

/** True when this process runs inside WSL2 (kernel release carries microsoft/wsl). */
export function isWslEnvironment(platform: string = process.platform, release: string = os.release()): boolean {
  return platform === 'linux' && /microsoft|wsl/i.test(release);
}

/** PowerShell's -EncodedCommand takes UTF-16LE base64, sidestepping WSL→Windows quoting layers. */
export function encodePowerShellCommand(script: string): string {
  return Buffer.from(String(script), 'utf16le').toString('base64');
}

export function powershellCandidates(): string[] {
  return ['powershell.exe', '/mnt/c/Windows/System32/WindowsPowerShell/v1.0/powershell.exe'];
}

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

export function decodeClipboardImageBase64(stdout: unknown): Buffer | null {
  const b64 = String(stdout || '').trim();

  if (!b64) {
    return null;
  }

  let buffer: Buffer;

  try {
    buffer = Buffer.from(b64, 'base64');
  } catch {
    return null;
  }

  if (buffer.length < PNG_SIGNATURE.length || !buffer.subarray(0, PNG_SIGNATURE.length).equals(PNG_SIGNATURE)) {
    return null;
  }

  return buffer;
}

export type ClipboardImageExec = (
  command: string,
  args: string[],
  options: Record<string, unknown>,
) => string | Buffer;

/**
 * Read the Windows clipboard image from inside WSL. Returns PNG bytes, or
 * null when there is no image, PowerShell is unreachable, or output is
 * invalid. Empty stdout means "no image" — fallbacks are not tried.
 */
export function readWslWindowsClipboardImage(
  deps: { exec?: ClipboardImageExec; candidates?: string[] } = {},
): Buffer | null {
  const candidates = deps.candidates ?? powershellCandidates();
  const exec: ClipboardImageExec =
    deps.exec ??
    ((command, args, options) =>
      execFileSync(command, args, options as Parameters<typeof execFileSync>[2]) as unknown as string);
  const encoded = encodePowerShellCommand(PS_SCRIPT);

  for (const ps of candidates) {
    try {
      const stdout = exec(
        ps,
        ['-NoProfile', '-NonInteractive', '-STA', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', encoded],
        {
          encoding: 'utf8',
          windowsHide: true,
          timeout: 8_000,
          maxBuffer: 64 * 1024 * 1024,
          stdio: ['ignore', 'pipe', 'ignore'],
        },
      );

      const decoded = decodeClipboardImageBase64(stdout);

      if (decoded) {
        return decoded;
      }

      if (String(stdout || '').trim() === '') {
        return null;
      }
    } catch {
      void 0;
    }
  }

  return null;
}
