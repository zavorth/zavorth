import { formatExperienceAgentSession } from '../../src/presentation/cli/ZavorthCliExperienceRenderer.js';

type AnyAsPartial = {
  /** Wraps a structural mock that satisfies a subset of a service contract. */
  <T>(input: unknown): T;
};
const asPartial = ((input: unknown) => input) as AnyAsPartial;


describe('Zavorth CLI agent session', () => {
  it('renders a minimal interactive agent welcome instead of the home dashboard', () => {
    const output = formatExperienceAgentSession(asPartial({
      sessionId: 'main',
      workspace: 'C:/workspace',
      agent: {
        providerLabel: 'not configured',
        modelLabel: 'not configured',
      },
      health: {
        status: 'warning',
      },
      daily: {
        pendingApprovals: 2,
      },
      approvals: [],
      learning: {
        pending: 0,
      },
      actionCards: [],
      receipts: [],
    }));

    expect(output).toContain("Hi, I'm Zavorth.");
    expect(output).toContain('I can start by helping you choose a model.');
    expect(output).toContain('quick actions');
    expect(output).toContain('live state');
    expect(output).toContain('approvals 2 pending -> zavorth approve');
    expect(output).not.toContain('Start Here');
    expect(output).not.toContain('Native Power');
  });
});
