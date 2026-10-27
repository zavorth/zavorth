import type { MemoryOriginClass } from '../../../../contracts/memory/ZavorthMemoryLearningLoopContract.js';

/**
 * Origin classification policy (data): how a memory write is classified by
 * trust before anything may promote or automatically inject it. An explicit
 * `metadata.originClass` always wins; otherwise the rules below apply; any
 * write the rules do not recognize fails closed to 'untrusted'.
 */
export const MEMORY_ORIGIN_POLICY = {
  /** Sources that mark content arriving from outside the local boundary. */
  untrustedSourcePatterns: [
    'external', 'recalled', 'third-party', 'channel-guest', 'imported',
  ],
  /** Sources that mark background learning pipelines acting for the user. */
  agentSourcePatterns: [
    'adaptive-learning-os', 'experience-daemon', 'native-learning-loop',
    'self-modification', 'background', 'automation',
  ],
  /** Sources that mark direct operator interaction. */
  ownerSourcePatterns: [
    'conversation', 'operator', 'cli', 'chat', 'user', 'companion', 'surface',
  ],
  /** Writes without a user identity belong to the system itself. */
  systemWhenUserIdAbsent: true,
  /** Fail-closed default for writes no rule recognizes. */
  defaultOrigin: 'untrusted' as MemoryOriginClass,
} as const;

const ORIGIN_CLASSES: readonly MemoryOriginClass[] = ['owner', 'agent', 'system', 'untrusted'];

/** Origins that may earn durable promotion. */
export const PROMOTABLE_MEMORY_ORIGINS: readonly MemoryOriginClass[] = ['owner', 'agent'];

export function isPromotableMemoryOrigin(origin: MemoryOriginClass | undefined | null): boolean {
  return origin !== undefined && origin !== null && PROMOTABLE_MEMORY_ORIGINS.includes(origin);
}

export function resolveMemoryOrigin(input: {
  userId?: string | null;
  source?: string | null;
  metadata?: Record<string, unknown> | null;
}): MemoryOriginClass {
  const explicit = input.metadata?.originClass;
  if (typeof explicit === 'string' && ORIGIN_CLASSES.includes(explicit as MemoryOriginClass)) {
    return explicit as MemoryOriginClass;
  }

  const source = String(input.source || '').toLowerCase();
  if (MEMORY_ORIGIN_POLICY.untrustedSourcePatterns.some((pattern) => source.includes(pattern))) {
    return 'untrusted';
  }
  if (MEMORY_ORIGIN_POLICY.systemWhenUserIdAbsent
    && (input.userId === null || input.userId === undefined || String(input.userId).trim() === '')) {
    return 'system';
  }
  if (MEMORY_ORIGIN_POLICY.agentSourcePatterns.some((pattern) => source.includes(pattern))) {
    return 'agent';
  }
  if (MEMORY_ORIGIN_POLICY.ownerSourcePatterns.some((pattern) => source.includes(pattern))) {
    return 'owner';
  }
  return MEMORY_ORIGIN_POLICY.defaultOrigin;
}
