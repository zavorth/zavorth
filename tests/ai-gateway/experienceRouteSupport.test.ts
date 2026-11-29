jest.mock('@/shared/utils/logger', () => ({
  logger: { warn: jest.fn() },
}), { virtual: true });

import { buildExperienceCommand } from '../../src/ai-gateway/app/api/experience/experienceRouteSupport';

describe('experience route metadata binding', () => {
  it('preserves desktop metadata while protecting route-owned provenance', () => {
    const command = buildExperienceCommand({
      text: 'Analise este workspace',
      actorId: 'local-operator',
      responseProfile: 'dev',
      metadata: {
        client: 'zavorth-desktop',
        model: 'gemini-pro',
        effort: 'high',
        profileConfig: { systemPrompt: 'Seja rigoroso.' },
        source: 'untrusted-source',
        requestedBy: 'untrusted-user',
        responseProfile: 'short',
      },
    });

    expect(command.metadata).toMatchObject({
      client: 'zavorth-desktop',
      model: 'gemini-pro',
      effort: 'high',
      profileConfig: { systemPrompt: 'Seja rigoroso.' },
      source: 'api/experience',
      actorId: 'local-operator',
      responseProfile: 'dev',
    });

    // The command carries the boundary-resolved principal, never a value the
    // request body claimed for itself. A body field can only *repeat* the
    // authenticated principal, so the descriptor keeps `command.actorId` and
    // drops any client-supplied `requestedBy` from the metadata envelope.
    expect(command.actorId).toBe('local-operator');
    expect(command.metadata).not.toHaveProperty('requestedBy');
  });

  it('ignores non-object metadata', () => {
    const command = buildExperienceCommand({
      text: 'Ola',
      actorId: 'local-operator',
      metadata: ['invalid'] as unknown as Record<string, unknown>,
    });

    expect(command.metadata).toEqual({
      actorId: 'local-operator',
      source: 'api/experience',
      responseProfile: undefined,
    });
  });
});
