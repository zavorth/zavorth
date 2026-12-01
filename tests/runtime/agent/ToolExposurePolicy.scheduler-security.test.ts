import { ToolExposurePolicy } from '../../../src/domain/execution/infrastructure/agent/ToolExposurePolicy.js';
import { resolveDefaultAgentToolSecurityDefinition } from '../../../src/domain/security/AgentToolSecurityCatalog.js';

describe('zavorth_scheduler security regression', () => {
  it('keeps the explicit native catalog definition review-gated', () => {
    const definition = resolveDefaultAgentToolSecurityDefinition('zavorth_scheduler');

    expect(definition).toEqual(
      expect.objectContaining({
        toolName: 'zavorth_scheduler',
        surface: 'native-tool',
        defaultRisk: 'review',
        requiresConfirmation: true,
        source: 'explicit',
      }),
    );
  });

  it('does not classify the scheduler as safe through the default safe-tool list', () => {
    const policy = new ToolExposurePolicy();
    const profile = policy.buildProfile({
      requestedTools: ['zavorth_scheduler'],
      metadata: {
        channelUserIdAllowed: true,
      },
    });

    expect(profile.tools).toEqual([
      expect.objectContaining({
        id: 'zavorth_scheduler',
        risk: 'unknown',
      }),
    ]);
    expect(profile.mode).toBe('confirm');
  });
});
