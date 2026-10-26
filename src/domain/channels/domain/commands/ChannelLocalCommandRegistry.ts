/**
 * Central channel-local command registry (P8/S2 residual closure).
 *
 * Direction: plugin -> center. Each channel plugin registers its own local
 * command bindings here at self-registration time; the shared surface
 * command contract reads the registry instead of importing any channel's
 * binding tables. No channel package is privileged — whatever a plugin
 * declares, the shared contract surfaces for the whole agent.
 *
 * Layering: this registry lives in the domain layer so both the plugin
 * packages (infrastructure) and the shared command contract (domain) depend
 * on it, never on each other.
 */

export interface ChannelLocalCommandBinding {
  command: string;
  description: string;
}

export interface ChannelLocalCommandDeclaration {
  /** Owning surface id (e.g. 'telegram'). */
  surface: string;
  privateBindings: readonly ChannelLocalCommandBinding[];
  groupAdminBindings: readonly ChannelLocalCommandBinding[];
  bareCommands: readonly string[];
  bareCommandDescription: string;
}

const declarationsBySurface = new Map<string, ChannelLocalCommandDeclaration>();

/** Register (or replace) a surface's channel-local command declaration. */
export function declareChannelLocalCommands(declaration: ChannelLocalCommandDeclaration): void {
  declarationsBySurface.set(declaration.surface, declaration);
}

/** Every declaration registered so far, in registration order. */
export function listChannelLocalCommandDeclarations(): ChannelLocalCommandDeclaration[] {
  return Array.from(declarationsBySurface.values());
}

export function getChannelLocalCommandDeclaration(surface: string): ChannelLocalCommandDeclaration | null {
  return declarationsBySurface.get(surface) ?? null;
}

/** Test seam: discard registered declarations between suites. */
export function resetChannelLocalCommandDeclarations(): void {
  declarationsBySurface.clear();
}
