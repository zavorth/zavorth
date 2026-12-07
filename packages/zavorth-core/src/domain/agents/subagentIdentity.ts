/**
 * Canonical deterministic procedural subagent identity generator.
 *
 * Shared across Backend, Desktop, and CLI so the same `(sessionId, roleId)`
 * always resolves to the same pronounceable codename (e.g. `Valen (architect)`).
 */

const ONSETS = ['V', 'S', 'K', 'C', 'Ar', 'Z', 'N', 'Th', 'M', 'R', 'L', 'T', 'B', 'D', 'F', 'G'] as const;
const NUCLEI = ['al', 'ol', 'ael', 'yr', 'ion', 'or', 'ov', 'en', 'is', 'an', 'er', 'el', 'um', 'ar'] as const;
const CODAS = ['en', 'or', 'is', 'on', 'ar', 'os', 'us', 'ik', 'ath', 'el', 'ix', ''] as const;

export function stableSubagentHash(input: string): number {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash | 0;
}

/**
 * Generates a short, pronounceable, deterministic codename from any seed string or number.
 */
export function proceduralSubagentName(seedInput: string | number): string {
  const numSeed =
    typeof seedInput === 'number'
      ? Math.abs(Math.trunc(seedInput))
      : Math.abs(stableSubagentHash(String(seedInput)));
  const onset = ONSETS[numSeed % ONSETS.length]!;
  const nucleus = NUCLEI[Math.floor(numSeed / ONSETS.length) % NUCLEI.length]!;
  const coda = CODAS[Math.floor(numSeed / (ONSETS.length * NUCLEI.length)) % CODAS.length]!;
  return `${onset}${nucleus}${coda}`;
}

/**
 * Formats a human-readable subagent display name like `Valen (Architect)`.
 */
export function formatSubagentDisplayName(
  roleId: string,
  sessionId: string,
  label?: string | null,
): string {
  const cleanRole = String(roleId || 'agent').trim() || 'agent';
  const cleanSession = String(sessionId || 'session').trim() || 'session';
  const codename = proceduralSubagentName(`${cleanSession}:${cleanRole}`);
  const cleanLabel = String(label || cleanRole).trim() || cleanRole;
  return `${codename} (${cleanLabel})`;
}

export interface AllocatedSubagentIdentity {
  readonly actorId: string;
  readonly codename: string;
  readonly displayName: string;
}

/**
 * Allocates a collision-free procedural actor identifier for a subagent within a session.
 */
export function allocateSubagentIdentity(
  sessionId: string,
  agentType: string,
  existingActorIds: readonly string[] = [],
): AllocatedSubagentIdentity {
  const existing = new Set(existingActorIds);
  const cleanRole = String(agentType || 'agent').trim().toLowerCase() || 'agent';
  for (let attempt = 0; attempt < 64; attempt += 1) {
    const seed = attempt === 0 ? `${sessionId}:${cleanRole}` : `${sessionId}:${cleanRole}:${attempt}`;
    const codename = proceduralSubagentName(seed);
    const actorId = `${codename.toLowerCase()}-${cleanRole}`;
    if (!existing.has(actorId)) {
      return {
        actorId,
        codename,
        displayName: `${codename} (${cleanRole})`,
      };
    }
  }
  const fallbackCodename = proceduralSubagentName(`${sessionId}:${cleanRole}:${existing.size + 1}`);
  const actorId = `${fallbackCodename.toLowerCase()}-${cleanRole}-${existing.size + 1}`;
  return {
    actorId,
    codename: fallbackCodename,
    displayName: `${fallbackCodename} (${cleanRole})`,
  };
}
