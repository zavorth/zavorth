import type { SemanticRelationRule } from '../../domain/memory/domain/SemanticFactPorts.js';
import type { ProviderCapabilityManifestPort } from '../../domain/providers/domain/CapabilityPorts.js';
import type { SkillTestRunnerPort } from '../../domain/ecosystem/domain/SkillAuditPorts.js';
import { ConsolidateFactsUseCase } from '../../domain/memory/application/ConsolidateFactsUseCase.js';
import { ReflectIrreversibleUseCase } from '../../domain/execution/autonomy/application/ReflectIrreversibleUseCase.js';
import { PromoteSkillUseCase } from '../../domain/ecosystem/application/PromoteSkillUseCase.js';
import { ResolveCapabilityUseCase } from '../../domain/providers/application/ResolveCapabilityUseCase.js';
import {
  ProviderNativeCapabilityMatrixService,
  type ProviderNativeCapabilityMatrixOptions,
} from '../../domain/providers/infrastructure/llm/ProviderNativeCapabilityMatrixService.js';
import type { TokenAuditRule } from '../../shared/infrastructure/skills/TokenSkillAuditorAdapter.js';
import {
  RuleBasedExtractorAdapter,
  SemanticRuleRegistryAdapter,
} from '../../shared/infrastructure/memory/SemanticRuleRegistryAdapter.js';
import { EmbeddingNodeMatcherAdapter } from '../../shared/infrastructure/memory/EmbeddingNodeMatcherAdapter.js';
import { LocalEmbeddingService } from '../../domain/memory/infrastructure/embeddings/LocalEmbeddingService.js';
import { AsyncSandboxRunnerAdapter } from '../../shared/infrastructure/autonomy/AsyncSandboxRunnerAdapter.js';
import { ManifestCapabilityRegistryAdapter } from '../../shared/infrastructure/capability/ManifestCapabilityRegistryAdapter.js';
import { MessageActionRegistry } from '../../domain/surface/application/surface-response/MessageActionRegistry.js';
import { TaskLifecycleAffordanceService } from '../../domain/surface/application/surface-affordance/TaskLifecycleAffordanceService.js';
import {
  InMemorySkillRegistryAdapter,
  TokenSkillAuditorAdapter,
} from '../../shared/infrastructure/skills/TokenSkillAuditorAdapter.js';
import { loadPolicies, type ZavorthPolicies } from './policies.js';
import { PROVIDER_IDS } from '../../domain/providers/catalog/ProviderIdentifiers.js';

export type CompositionInput = {
  policies?: ZavorthPolicies;
  semanticRules?: readonly SemanticRelationRule[];
  auditorRules?: readonly TokenAuditRule[];
  testRunner?: SkillTestRunnerPort;
  capabilityAliases?: Readonly<Record<string, string>>;
  capabilityManifests?: readonly ProviderCapabilityManifestPort[];
};

/**
 * Explicit composition root. Every method returns fresh instances.
 * No singletons, no hidden globals, no hardcoded policy.
 */
export function createMemoryPorts(input: CompositionInput = {}): {
  useCase: ConsolidateFactsUseCase;
  registry: SemanticRuleRegistryAdapter;
} {
  const registry = new SemanticRuleRegistryAdapter(input.semanticRules || []);
  const extractor = new RuleBasedExtractorAdapter(registry);
  return { useCase: new ConsolidateFactsUseCase({ extractor }), registry };
}

export function createAutonomyPorts(input: CompositionInput = {}): {
  useCase: ReflectIrreversibleUseCase;
  sandbox: AsyncSandboxRunnerAdapter;
} {
  const policies = input.policies || loadPolicies();
  const sandbox = new AsyncSandboxRunnerAdapter();
  const useCase = new ReflectIrreversibleUseCase({
    sandbox,
    timeoutMs: policies.sandbox.timeoutMs,
    policy: {
      allowedPrefixes: policies.sandbox.allowedPrefixes,
      forbiddenShellChars: policies.sandbox.forbiddenShellChars,
    },
  });
  return { useCase, sandbox };
}

export function createSkillPorts(input: CompositionInput = {}): {
  useCase: PromoteSkillUseCase;
  registry: InMemorySkillRegistryAdapter;
} {
  const policies = input.policies || loadPolicies();
  const registry = new InMemorySkillRegistryAdapter();
  if (!input.testRunner) {
    throw new Error('Composition requires an explicit SkillTestRunnerPort. Refusing fail-open promotion.');
  }
  const useCase = new PromoteSkillUseCase({
    auditor: new TokenSkillAuditorAdapter(input.auditorRules || []),
    testRunner: input.testRunner,
    registry,
    assertionIndicators: policies.morphogenesis.assertionIndicators,
  });
  return { useCase, registry };
}

export function createCapabilityPorts(input: CompositionInput = {}): {
  useCase: ResolveCapabilityUseCase;
  registry: ManifestCapabilityRegistryAdapter;
} {
  const registry = new ManifestCapabilityRegistryAdapter();
  for (const [alias, family] of Object.entries(input.capabilityAliases || {})) {
    registry.registerAlias(alias, family);
  }
  const manifests = input.capabilityManifests || [];
  for (const manifest of manifests) {
    registry.register(manifest);
  }
  return { useCase: new ResolveCapabilityUseCase({ registry, manifests }), registry };
}

/** Family aliases owned by composition, not by the matrix service itself. */
export const DEFAULT_PROVIDER_CAPABILITY_ALIASES: Readonly<Record<string, string>> = {
  'claude-agent-sdk': PROVIDER_IDS.anthropic,
  moonshot: 'kimi',
};

/**
 * Graph search relevance built from composition-owned pieces: offline local
 * embeddings blended with lexical fuzzy matching.
 */
export function createGraphSearchMatcher(): EmbeddingNodeMatcherAdapter {
  return new EmbeddingNodeMatcherAdapter(new LocalEmbeddingService());
}

export function createProviderCapabilityMatrix(
  options?: ProviderNativeCapabilityMatrixOptions,
): ProviderNativeCapabilityMatrixService {
  return new ProviderNativeCapabilityMatrixService({
    familyAliases: DEFAULT_PROVIDER_CAPABILITY_ALIASES,
    ...options,
  });
}

/**
 * Canonical construction entry points for long-lived singletons. New wiring
 * should take instances from here; the static getInstance facades remain for
 * legacy call sites and are configured once via applyServiceDefaults.
 */
export function createMessageActionRegistry(
  policies?: ZavorthPolicies,
): MessageActionRegistry {
  const resolved = policies || loadPolicies();
  return MessageActionRegistry.getInstance({
    maxRegisteredActions: resolved.registry.maxRegisteredActions,
    defaultActionTtlMs: resolved.registry.defaultActionTtlMs,
  });
}

export function createTaskLifecycleService(
  policies?: ZavorthPolicies,
): TaskLifecycleAffordanceService {
  const resolved = policies || loadPolicies();
  return TaskLifecycleAffordanceService.getInstance({
    transitionDebounceMs: resolved.lifecycle.transitionDebounceMs,
  });
}
