import { SupervisedSecretsReadAdapter } from '../../../src/domain/execution/infrastructure/adapters/SupervisedSecretsReadAdapter.js';

type AnyAsPartial = {
  /** Wraps a structural mock that satisfies a subset of a service contract. */
  <T>(input: unknown): T;
};
const asPartial = ((input: unknown) => input) as AnyAsPartial;


describe('SupervisedSecretsReadAdapter', () => {
  it('returns masked env secret metadata instead of raw value', async () => {
    const adapter = new SupervisedSecretsReadAdapter({
      env: asPartial({
        TEST_SECRET: 'abcdef123456',
      }),
    });

    const result = await adapter.execute(
      {
        capability: 'secrets.read',
        command: JSON.stringify({
          secretName: 'TEST_SECRET',
        }),
      },
      asPartial({
        runtimeTarget: 'host',
      }),
    );

    expect(result.ok).toBe(true);
    expect(result.stdout).toContain('"present": true');
    expect(result.stdout).toContain('"maskedPreview": "ab********56"');
    expect(result.stdout).not.toContain('abcdef123456');
  });

  it('supports masked reads from node secret storage', async () => {
    const adapter = new SupervisedSecretsReadAdapter({
      env: asPartial({}),
      nodeRegistryService: asPartial({
        getSecretValue: jest.fn(() => 'pairing-secret'),
      }),
    });

    const result = await adapter.execute(
      {
        capability: 'secrets.read',
        command: JSON.stringify({
          source: 'node',
          nodeId: 'node-1',
          secretName: 'sharedSecret',
        }),
      },
      asPartial({
        runtimeTarget: 'host',
      }),
    );

    expect(result.ok).toBe(true);
    expect(result.stdout).toContain('"source": "node"');
    expect(result.stdout).toContain('"nodeId": "node-1"');
  });
});
