import type { ExternalAgentHarnessAdapter } from './ExternalAgentHarnessAdapter.js';

/**
 * Open/Closed Registry for External Agent Harness Adapters.
 * Allows runtime extensibility: developers or automated systems can register
 * new transport/protocol adapters without modifying core execution logic.
 */
export class ExternalAgentHarnessAdapterRegistry {
  private readonly adapters = new Map<string, ExternalAgentHarnessAdapter>();

  public register(adapter: ExternalAgentHarnessAdapter): void {
    const key = adapter.protocolKind.trim().toLowerCase();
    this.adapters.set(key, adapter);
  }

  public get(protocolKind: string): ExternalAgentHarnessAdapter | undefined {
    return this.adapters.get(protocolKind.trim().toLowerCase());
  }

  public has(protocolKind: string): boolean {
    return this.adapters.has(protocolKind.trim().toLowerCase());
  }

  public list(): ExternalAgentHarnessAdapter[] {
    return Array.from(this.adapters.values());
  }

  public listProtocols(): string[] {
    return Array.from(this.adapters.keys());
  }
}

// Global default singleton registry instance
export const globalHarnessAdapterRegistry = new ExternalAgentHarnessAdapterRegistry();
