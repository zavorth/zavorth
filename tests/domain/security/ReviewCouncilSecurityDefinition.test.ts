import { AgentSecurityPolicyEngine } from '../../../src/domain/security/AgentSecurityPolicyEngine.js';
import { resolveDefaultAgentToolSecurityDefinition } from '../../../src/domain/security/AgentToolSecurityCatalog.js';

describe('review_council security definition', () => {
  it('is an advisory read-only tool without confirmation', () => {
    const definition = resolveDefaultAgentToolSecurityDefinition('review_council');

    expect(definition).toEqual(expect.objectContaining({
      toolName: 'review_council',
      capabilities: ['local-observation'],
      defaultRisk: 'safe',
      requiresConfirmation: false,
    }));

    const engine = AgentSecurityPolicyEngine.fromDefinitions([definition]);
    const decision = engine.evaluateToolInvocation({
      toolName: 'review_council',
      operation: 'execute',
      sourceTrust: 'trusted-user',
      userConfirmed: false,
      securityProfile: 'professional',
      metadata: { argKeys: ['request'] },
    });

    expect(decision.action).not.toBe('require_confirmation');
    expect(decision.risk).toBe('safe');
  });
});
