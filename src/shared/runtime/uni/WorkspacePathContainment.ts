import path from 'node:path';

/**
 * Containment check for workspace paths that may come from a different host
 * than the one evaluating them (for example, a Windows workspace projected
 * into a Linux gateway). The path style decides normalization and case
 * sensitivity; the evaluating host OS must not.
 */
export function isPathWithinWorkspace(
  targetPath: string,
  workspaceRoot: string | null | undefined,
): boolean {
  const root = String(workspaceRoot ?? '').trim();
  const target = String(targetPath ?? '').trim();
  if (!root || !target) {
    return false;
  }

  const caseInsensitive = isWindowsStylePath(root) || isWindowsStylePath(target);
  const normalize = (value: string): string => {
    const normalized = path.posix.normalize(value.replace(/\\/g, '/'));
    const trimmed = normalized.length > 1 ? normalized.replace(/\/+$/, '') : normalized;
    return caseInsensitive ? trimmed.toLowerCase() : trimmed;
  };

  const normalizedRoot = normalize(root);
  const normalizedTarget = normalize(target);
  const prefix = normalizedRoot.endsWith('/') ? normalizedRoot : `${normalizedRoot}/`;
  return normalizedTarget === normalizedRoot || normalizedTarget.startsWith(prefix);
}

function isWindowsStylePath(value: string): boolean {
  return /^[a-zA-Z]:[\\/]/.test(value) || value.includes('\\');
}
