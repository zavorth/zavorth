export interface SshTunnelSpec {
  readonly host: string;
  readonly user?: string;
  readonly port?: number;
  readonly localPort: number;
  readonly remotePort: number;
  readonly identityFile?: string;
}

function isSafeHostOrUser(value: string): boolean {
  if (!value || value.length > 253) return false;
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    const isAlphaNum =
      (code >= 48 && code <= 57) ||
      (code >= 65 && code <= 90) ||
      (code >= 97 && code <= 122);
    const isAllowedPunct = code === 45 || code === 46 || code === 95 || code === 58; // - . _ :
    if (!isAlphaNum && !isAllowedPunct) return false;
  }
  return !value.startsWith('-');
}

function isValidPort(port: number): boolean {
  return Number.isInteger(port) && port >= 1 && port <= 65535;
}

/**
 * Validates and constructs safe argv arrays for `ssh` port-forwarding tunnels
 * without invoking a shell (prevents argument/command injection).
 */
export function buildSshTunnelArgs(spec: SshTunnelSpec): readonly string[] | null {
  const host = spec.host.trim();
  const user = spec.user?.trim();
  const sshPort = spec.port ?? 22;

  if (!isSafeHostOrUser(host)) return null;
  if (user && !isSafeHostOrUser(user)) return null;
  if (!isValidPort(sshPort) || !isValidPort(spec.localPort) || !isValidPort(spec.remotePort)) {
    return null;
  }

  const args: string[] = [
    '-N',
    '-o',
    'BatchMode=yes',
    '-o',
    'ExitOnForwardFailure=yes',
    '-o',
    'ServerAliveInterval=30',
    '-p',
    String(sshPort),
    '-L',
    `127.0.0.1:${spec.localPort}:127.0.0.1:${spec.remotePort}`,
  ];

  if (spec.identityFile && spec.identityFile.trim()) {
    args.push('-i', spec.identityFile.trim());
  }

  args.push(user ? `${user}@${host}` : host);
  return args;
}
