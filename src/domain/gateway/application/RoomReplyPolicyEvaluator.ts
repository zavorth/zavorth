export type PermissionFlag = string;

export interface PermissionOverride {
  readonly targetType: 'user' | 'role' | 'everyone' | 'member' | (string & {});
  readonly targetId: string;
  readonly allow: readonly PermissionFlag[];
  readonly deny: readonly PermissionFlag[];
}

export type PermissionOverrideVerdict = 'allow' | 'deny' | null;

/**
 * Evaluates Discord/Slack-style channel/category permission overrides with deterministic precedence:
 * 1. Explicit user override (`targetType === 'user'`)
 * 2. Role overrides (`targetType === 'role'`, allow wins over deny across multiple roles)
 * 3. Everyone override (`targetType === 'everyone'`)
 */
export function evaluateChannelPermissionOverride(
  overrides: readonly PermissionOverride[],
  userId: string,
  roleIds: readonly string[],
  flag: PermissionFlag,
): PermissionOverrideVerdict {
  if (overrides.length === 0) return null;

  const userOverride = overrides.find(
    (item) => item.targetType === 'user' && item.targetId === userId,
  );
  if (userOverride) {
    if (userOverride.allow.includes(flag)) return 'allow';
    if (userOverride.deny.includes(flag)) return 'deny';
  }

  const roleSet = new Set(roleIds);
  const matchingRoles = overrides.filter(
    (item) => item.targetType === 'role' && roleSet.has(item.targetId),
  );
  if (matchingRoles.some((item) => item.allow.includes(flag))) return 'allow';
  if (matchingRoles.some((item) => item.deny.includes(flag))) return 'deny';

  const everyoneOverride = overrides.find((item) => item.targetType === 'everyone');
  if (everyoneOverride) {
    if (everyoneOverride.allow.includes(flag)) return 'allow';
    if (everyoneOverride.deny.includes(flag)) return 'deny';
  }

  return null;
}
