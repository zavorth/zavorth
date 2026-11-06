import { SubsystemRegistry } from '../../../../src/domain/governance/infrastructure/self-modification/SubsystemRegistry';
import { type SelfConfigSubsystem } from '../../../../src/domain/ecosystem/application/contracts/SelfConfigSubsystemContract.js';

function makeSubsystem(id: string): SelfConfigSubsystem {
  return {
    id,
    sensitivity: 'normal',
    describe: () => ({
      summary: `Probe subsystem ${id}`,
      state: { id },
      changeSchema: { type: 'object', properties: { value: { type: 'string' } } },
    }),
    validate: (change) =>
      typeof change.value === 'string'
        ? { ok: true }
        : { ok: false, errors: ['Field "value" must be a string.'] },
    apply: (change) => ({ status: 'applied', value: change.value }),
  };
}

describe('SubsystemRegistry', () => {
  it('registers, retrieves, and lists subsystems', () => {
    const registry = new SubsystemRegistry();
    registry.register(makeSubsystem('alpha'));
    registry.register(makeSubsystem('beta'));

    expect(registry.get('alpha')?.id).toBe('alpha');
    expect(registry.get('beta')?.id).toBe('beta');
    expect(registry.list().map((entry) => entry.id)).toEqual(['alpha', 'beta']);
  });

  it('returns undefined for unknown ids', () => {
    const registry = new SubsystemRegistry();
    expect(registry.get('missing')).toBeUndefined();
    expect(registry.get('')).toBeUndefined();
  });

  it('rejects duplicate ids', () => {
    const registry = new SubsystemRegistry();
    registry.register(makeSubsystem('alpha'));
    expect(() => registry.register(makeSubsystem('alpha'))).toThrow(
      'Subsystem "alpha" is already registered.',
    );
  });

  it('rejects empty ids', () => {
    const registry = new SubsystemRegistry();
    expect(() => registry.register(makeSubsystem('  '))).toThrow('Subsystem id is required.');
  });
});
