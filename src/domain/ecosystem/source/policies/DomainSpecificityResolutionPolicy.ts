import type {
  ResolutionPolicyPort,
  SourceTransportPort,
} from '../../../../contracts/capability/source/SourceTransportContract.js';

export class DomainSpecificityResolutionPolicy implements ResolutionPolicyPort {
  public readonly id = 'domain-specificity-policy';

  public prioritize(transports: readonly SourceTransportPort[], uri: string): SourceTransportPort[] {
    const list = [...transports];

    return list.sort((a, b) => {
      const aSpecificity = this.computeSpecificityScore(a, uri);
      const bSpecificity = this.computeSpecificityScore(b, uri);
      return bSpecificity - aSpecificity;
    });
  }

  private computeSpecificityScore(transport: SourceTransportPort, uri: string): number {
    let score = 0;
    const lower = uri.toLowerCase();

    for (const scheme of transport.supportedSchemes) {
      if (lower.startsWith(`${scheme}://`) || lower.startsWith(`${scheme}@`)) {
        score += 10;
      }
    }

    if (transport.id === 'git' && (lower.endsWith('.git') || lower.startsWith('git@'))) {
      score += 15;
    }

    if (transport.id === 'local-fs' && !lower.includes('://') && !lower.startsWith('git@')) {
      score += 10;
    }

    return score;
  }
}
