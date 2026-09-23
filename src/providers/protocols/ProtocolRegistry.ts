import type { ProtocolAdapter } from './ProtocolAdapter.js';

export class ProtocolRegistry {
  private static adapters = new Map<string, ProtocolAdapter>();

  static register(adapter: ProtocolAdapter): void {
    const key = adapter.protocolId.toLowerCase().trim();
    if (this.adapters.has(key)) {
      return;
    }
    this.adapters.set(key, adapter);
  }

  static get(protocolId: string): ProtocolAdapter | undefined {
    return this.adapters.get(protocolId.toLowerCase().trim());
  }

  static has(protocolId: string): boolean {
    return this.adapters.has(protocolId.toLowerCase().trim());
  }

  static list(): string[] {
    return Array.from(this.adapters.values()).map((adapter) => adapter.protocolId);
  }

  static clearForTesting(): void {
    this.adapters.clear();
  }
}
