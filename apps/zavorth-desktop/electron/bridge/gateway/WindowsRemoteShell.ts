/** PowerShell literal/command helpers for building remote Windows commands. */

export function psLiteral(value: unknown): string {
  return `'${String(value).replace(/'/g, "''")}'`;
}

export function encodedPowerShell(script: string): string {
  return Buffer.from(script, 'utf16le').toString('base64');
}

export function powerShellCommand(script: string): string {
  return `powershell.exe -NoProfile -NonInteractive -ExecutionPolicy Bypass -EncodedCommand ${encodedPowerShell(script)}`;
}
