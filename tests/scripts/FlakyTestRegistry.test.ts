import { validateFlakyRegistry } from '../../scripts/check-flaky-test-registry.mjs';

const now = new Date('2026-11-21T12:00:00Z');
const activeEntry = {
  testPath: 'tests/runtime/agent/AgentRuntime.test.ts',
  owner: 'runtime',
  reason: 'Observed pass/fail transitions without a product change.',
  addedAt: '2026-11-01',
  expiresAt: '2026-12-15',
};

function registryWith(quarantined: unknown[]) {
  return { schemaVersion: 1, quarantined };
}

describe('flaky test registry', () => {
  it('accepts an empty registry', () => {
    expect(validateFlakyRegistry(registryWith([]), now)).toEqual([]);
  });

  it('accepts an active record with an owner and expiration', () => {
    expect(validateFlakyRegistry(registryWith([activeEntry]), now)).toEqual([]);
  });

  it('rejects expired quarantine instead of hiding the test', () => {
    const entry = { ...activeEntry, expiresAt: '2026-11-20' };

    expect(validateFlakyRegistry(registryWith([entry]), now)).toContain(
      'tests/runtime/agent/AgentRuntime.test.ts quarantine expired on 2026-11-20.',
    );
  });

  it('rejects duplicate test paths', () => {
    expect(validateFlakyRegistry(registryWith([activeEntry, activeEntry]), now)).toContain(
      'tests/runtime/agent/AgentRuntime.test.ts is registered more than once.',
    );
  });

  it('rejects missing ownership and invalid date ordering', () => {
    const entry = { ...activeEntry, owner: '', addedAt: '2026-12-16' };
    const errors = validateFlakyRegistry(registryWith([entry]), now);

    expect(errors).toContain('tests/runtime/agent/AgentRuntime.test.ts requires owner.');
    expect(errors).toContain('tests/runtime/agent/AgentRuntime.test.ts has addedAt after expiresAt.');
  });

  it('rejects an invalid registry shape', () => {
    expect(validateFlakyRegistry({ schemaVersion: 2, quarantined: null }, now)).toEqual([
      'Registry schemaVersion must be 1.',
      'Registry quarantined must be an array.',
    ]);
  });
});
