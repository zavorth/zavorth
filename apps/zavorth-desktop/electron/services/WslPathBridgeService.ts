/**
 * Bidirectional path translation between Windows host paths and WSL mount paths.
 * Designed for Electron desktop host bridges with strict boundary validation.
 */

export function windowsPathToWslPath(winPath: string): string {
  const normalized = winPath.trim().replace(/\//g, '\\');
  if (normalized.length < 2 || normalized[1] !== ':') {
    return normalized.replace(/\\/g, '/');
  }
  const drive = normalized[0]!.toLowerCase();
  if (drive < 'a' || drive > 'z') {
    return normalized.replace(/\\/g, '/');
  }
  const rest = normalized.slice(2).replace(/\\/g, '/').replace(/^\/+/, '');
  return rest ? `/mnt/${drive}/${rest}` : `/mnt/${drive}`;
}

export function wslPathToWindowsPath(wslPath: string): string {
  const trimmed = wslPath.trim();
  if (!trimmed.startsWith('/mnt/') || trimmed.length < 6) {
    return trimmed;
  }
  const drive = trimmed[5]!;
  const afterDrive = trimmed[6];
  if (
    ((drive >= 'a' && drive <= 'z') || (drive >= 'A' && drive <= 'Z')) &&
    (afterDrive === undefined || afterDrive === '/')
  ) {
    const rest = trimmed.slice(6).replace(/^\/+/, '').replace(/\//g, '\\');
    return rest ? `${drive.toUpperCase()}:\\${rest}` : `${drive.toUpperCase()}:\\`;
  }
  return trimmed;
}

export function isWslMountPath(candidate: string): boolean {
  const trimmed = candidate.trim();
  if (!trimmed.startsWith('/mnt/') || trimmed.length < 6) return false;
  const drive = trimmed[5]!;
  const next = trimmed[6];
  return (
    ((drive >= 'a' && drive <= 'z') || (drive >= 'A' && drive <= 'Z')) &&
    (next === undefined || next === '/')
  );
}
