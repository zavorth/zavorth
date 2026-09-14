import { matchSemanticDescriptors } from '../../../../src/runtime/agent/tools/SemanticIntentMatcher.js';

function embed(text: string): number[] | null {
  // Deterministic 3-d toy vectors keyed by token presence.
  const lower = text.toLowerCase();
  return [
    lower.includes('hermes') || lower.includes('delegat') ? 1 : 0,
    lower.includes('swarm') || lower.includes('parallel') ? 1 : 0,
    lower.includes('memory') || lower.includes('recall') ? 1 : 0,
  ];
}

const DESCRIPTORS = [
  {
    id: 'external-agent.delegation',
    label: 'External Agent Delegation',
    description: 'Delegate tasks to governed subagents and external agents hermes openclaw gateway',
    toolIds: ['zavorth_delegate'],
  },
  {
    id: 'swarm.escalation',
    label: 'Swarm Escalation',
    description: 'Swarm parallel subagents spawn structured escalation',
    toolIds: ['swarm.run'],
  },
  {
    id: 'mnemos.memory',
    label: 'Mnemos Memory Plane',
    description: 'Memory recall cold hot context signals',
    toolIds: ['memory.read'],
  },
];

describe('matchSemanticDescriptors', () => {
  it('matches delegation intent without keywords or tool names', () => {
    const matches = matchSemanticDescriptors('chame o hermes via gateway para responder', DESCRIPTORS, embed);
    expect(matches.map((match) => match.descriptor.id)).toContain('external-agent.delegation');
  });

  it('matches swarm intent in another language', () => {
    const matches = matchSemanticDescriptors('spawn dois agentes em paralelo via swarm', DESCRIPTORS, embed);
    expect(matches.map((match) => match.descriptor.id)).toContain('swarm.escalation');
  });

  it('returns empty below threshold and honors maxMatches', () => {
    expect(matchSemanticDescriptors('total unrelated weather chat', DESCRIPTORS, embed)).toEqual([]);
    const matches = matchSemanticDescriptors('hermes swarm gateway memory parallel', DESCRIPTORS, embed, { maxMatches: 1 });
    expect(matches).toHaveLength(1);
    expect(
      matchSemanticDescriptors('swarm memory', DESCRIPTORS, embed, { threshold: 0.99 }),
    ).toEqual([]);
  });

  it('never throws when the embedder fails', () => {
    expect(
      matchSemanticDescriptors('hermes', DESCRIPTORS, () => {
        throw new Error('no backend');
      }),
    ).toEqual([]);
    expect(matchSemanticDescriptors('', DESCRIPTORS, embed)).toEqual([]);
  });
});
