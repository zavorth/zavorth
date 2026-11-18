import { CONTRACTS } from '../../../../contracts/registry.js';
import type {
  PreviewRuntimeAdapter,
  PreviewRuntimeKind,
} from './PreviewRuntimeContract.js';

export type { PreviewRuntimeAdapter, PreviewRuntimeKind };

/**
 * Declarative description of a preview or execution engine.
 * Any engine — built-in or registered at runtime by the user or the agent —
 * must provide a manifest so the policy can resolve it without hardcoding.
 */
export const ZAVORTH_ENGINE_REGISTRY_CONTRACT_VERSION = CONTRACTS.ZAVORTH_ENGINE_REGISTRY;

export type EngineCostClass = 'free' | 'low' | 'medium' | 'high';

export type EngineSecurityLevel =
  | 'in-process'
  | 'local-process'
  | 'container'
  | 'browser-sandbox'
  | 'microvm';

export interface EngineManifest {
  readonly id: string;
  readonly kind: PreviewRuntimeKind;
  readonly name: string;
  readonly description: string;
  readonly capabilities: readonly string[];
  readonly costClass: EngineCostClass;
  readonly securityLevel: EngineSecurityLevel;
  readonly requiresUserSetup: boolean;
}

export interface EngineRegistration {
  readonly manifest: EngineManifest;
  readonly factory: (context: EngineContext) => PreviewRuntimeAdapter;
}

export interface EngineContext {
  readonly sessionId: string;
  readonly locale?: string;
}

export interface EngineRegistryQuery {
  readonly kind?: PreviewRuntimeKind;
  readonly requiredCapabilities?: readonly string[];
}

export interface EngineRegistrySnapshot {
  readonly engines: readonly EngineManifest[];
  readonly total: number;
}

export function selectBestEngine(
  engines: readonly EngineManifest[],
  requiredCapabilities: readonly string[],
): EngineManifest | null {
  if (engines.length === 0) return null;
  const matches = engines.filter((engine) =>
    requiredCapabilities.every((cap) => engine.capabilities.includes(cap)),
  );
  if (matches.length === 0) return null;
  const costOrder: Record<EngineCostClass, number> = { free: 0, low: 1, medium: 2, high: 3 };
  const securityOrder: Record<EngineSecurityLevel, number> = {
    'in-process': 0,
    'local-process': 1,
    'browser-sandbox': 2,
    container: 3,
    microvm: 4,
  };
  return [...matches].sort((a, b) => {
    const costDiff = costOrder[a.costClass] - costOrder[b.costClass];
    if (costDiff !== 0) return costDiff;
    return securityOrder[a.securityLevel] - securityOrder[b.securityLevel];
  })[0];
}
