/**
 * TransportSelectionPolicy (Phase P1.a) — capability-aware transport
 * selection for external agents.
 *
 * Thin layer over the SelectionPlane (P0) and the existing negotiation
 * machinery: TransportNegotiationService/NegotiationPolicy own probing,
 * chain building and degradation notices — no duplication here. This
 * policy consumes DECLARED capabilities (supported transports plus health
 * verdicts) and turns them into a deterministic, audited preference order:
 * healthy declared transports first (richest first), unprobed declared
 * transports as fallback, known-unhealthy and undeclared transports
 * excluded fail-closed. Every decision carries a one-sentence reason.
 */
import { DeclarativeChain } from '../../domain/ecosystem/selection/DeclarativeChain.js';
import { compareTransportKinds } from '../../domain/ecosystem/domain/external-agents/TransportChain.js';
import type { TransportKind } from '../../domain/ecosystem/domain/external-agents/TransportKind.js';

export interface TransportCapabilityDeclaration {
  readonly kind: TransportKind;
  /** The agent explicitly declares support for this transport. */
  readonly supported: boolean;
  /** Live health verdict from probing/telemetry; undefined means unprobed. */
  readonly healthy?: boolean;
}

export interface TransportSelectionDecision {
  readonly selected: TransportKind | null;
  readonly fallbackOrder: readonly TransportKind[];
  readonly reason: string;
}

/** Rank: 0 = declared healthy, 1 = declared but unprobed. */
function rankOf(declaration: TransportCapabilityDeclaration): number {
  return declaration.healthy === true ? 0 : 1;
}

export class TransportSelectionPolicy {
  /**
   * Deterministic capability-aware selection. Ordering never depends on
   * time or randomness: healthy-first, then richness (acp > mcp > http >
   * cli via compareTransportKinds), ties impossible (kinds are unique).
   */
  public select(declarations: readonly TransportCapabilityDeclaration[]): TransportSelectionDecision {
    const usable = declarations.filter((declaration) => declaration.supported && declaration.healthy !== false);
    const excluded = declarations.filter((declaration) => !declaration.supported || declaration.healthy === false);
    if (usable.length === 0) {
      const detail = excluded.length > 0 ? ` ${excluded.length} transport(s) declared unusable.` : '';
      return {
        selected: null,
        fallbackOrder: [],
        reason: `No usable transport declared; fail-closed selection.${detail}`,
      };
    }
    // Richness positions (richest first) so DeclarativeChain's manual order
    // resolves health-rank ties by canonical transport richness, never
    // alphabetically.
    const richness = [...new Set(usable.map((declaration) => declaration.kind))].sort(compareTransportKinds);
    const positionOf = new Map(richness.map((kind, index) => [kind, index] as const));
    const chain = new DeclarativeChain<TransportKind>(
      usable.map((declaration) => ({
        candidate: declaration.kind,
        capabilityId: declaration.kind,
        order: rankOf(declaration) * (richness.length + 1) + (positionOf.get(declaration.kind) ?? richness.length),
      })),
      'manual',
    );
    const fallbackOrder = [...chain.orderedCapabilityIds as TransportKind[]];
    const selected = fallbackOrder[0] ?? null;
    const exclusions = excluded
      .map((declaration) => `${declaration.kind} (${declaration.supported ? 'unhealthy' : 'undeclared'})`)
      .join(', ');
    const reason =
      `Selected '${selected}' as the best declared-healthy transport; fallback order: ${fallbackOrder.join(' -> ')}.` +
      (exclusions ? ` Excluded fail-closed: ${exclusions}.` : '');
    return { selected, fallbackOrder, reason };
  }
}
