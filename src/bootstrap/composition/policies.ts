export type SandboxPolicyConfig = {
  timeoutMs: number;
  allowedPrefixes: readonly string[];
  forbiddenShellChars: readonly string[];
};

export type RegistryPolicyConfig = {
  maxRegisteredActions: number;
  defaultActionTtlMs: number;
};

export type MorphogenesisPolicyConfig = {
  minOccurrences: number;
  assertionIndicators: readonly string[];
};

export type LifecyclePolicyConfig = {
  transitionDebounceMs: number;
};

export type ZavorthPolicies = {
  sandbox: SandboxPolicyConfig;
  registry: RegistryPolicyConfig;
  morphogenesis: MorphogenesisPolicyConfig;
  lifecycle: LifecyclePolicyConfig;
};

const DEFAULT_POLICIES: ZavorthPolicies = {
  sandbox: {
    timeoutMs: 5000,
    allowedPrefixes: ['npm test', 'npm run ', 'npx jest', 'npx tsc', 'npx vitest', 'cargo test', 'pytest', 'node '],
    forbiddenShellChars: ['&', ';', '|', '>', '<', '`', '$'],
  },
  registry: {
    maxRegisteredActions: 5000,
    defaultActionTtlMs: 24 * 60 * 60 * 1000,
  },
  morphogenesis: {
    minOccurrences: 3,
    assertionIndicators: ['expect(', 'assert(', 'assert.', 'test(', 'it('],
  },
  lifecycle: {
    transitionDebounceMs: 500,
  },
};

function toPositiveInt(value: string | undefined, fallback: number): number {
  if (!value) return fallback;
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

/**
 * Composition-root policy loader. Environment overrides are validated with
 * safe fallbacks. No policy constants live in domain or infrastructure code.
 */
export function loadPolicies(env: Readonly<Record<string, string | undefined>> = {}): ZavorthPolicies {
  return {
    sandbox: {
      ...DEFAULT_POLICIES.sandbox,
      timeoutMs: toPositiveInt(env.ZAVORTH_SANDBOX_TIMEOUT_MS, DEFAULT_POLICIES.sandbox.timeoutMs),
    },
    registry: {
      maxRegisteredActions: toPositiveInt(
        env.ZAVORTH_MAX_REGISTERED_ACTIONS,
        DEFAULT_POLICIES.registry.maxRegisteredActions,
      ),
      defaultActionTtlMs: toPositiveInt(
        env.ZAVORTH_ACTION_TTL_MS,
        DEFAULT_POLICIES.registry.defaultActionTtlMs,
      ),
    },
    morphogenesis: {
      ...DEFAULT_POLICIES.morphogenesis,
      minOccurrences: toPositiveInt(
        env.ZAVORTH_MORPHOGENESIS_MIN_OCCURRENCES,
        DEFAULT_POLICIES.morphogenesis.minOccurrences,
      ),
    },
    lifecycle: {
      transitionDebounceMs: toPositiveInt(
        env.ZAVORTH_LIFECYCLE_DEBOUNCE_MS,
        DEFAULT_POLICIES.lifecycle.transitionDebounceMs,
      ),
    },
  };
}
