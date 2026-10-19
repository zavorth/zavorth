import {
  FABRIC_ROUTING_ENV_KEY,
  describeFabricRouting,
  fabricRoutingEnvValue,
  isFabricRoutingEnabled,
  parseFabricRoutingFlag,
} from '../../../src/domain/providers/infrastructure/fabric/FabricRoutingActivation.js';

describe('FabricRoutingActivation', () => {
  it('is disabled by default and for unknown values', () => {
    expect(isFabricRoutingEnabled({})).toBe(false);
    expect(isFabricRoutingEnabled({ [FABRIC_ROUTING_ENV_KEY]: '' })).toBe(false);
    expect(isFabricRoutingEnabled({ [FABRIC_ROUTING_ENV_KEY]: 'disabled' })).toBe(false);
    expect(isFabricRoutingEnabled({ [FABRIC_ROUTING_ENV_KEY]: 'maybe' })).toBe(false);
  });

  it('accepts tolerant enabled values', () => {
    expect(parseFabricRoutingFlag('enabled')).toBe(true);
    expect(parseFabricRoutingFlag(' ON ')).toBe(true);
    expect(parseFabricRoutingFlag('True')).toBe(true);
    expect(parseFabricRoutingFlag('1')).toBe(true);
    expect(parseFabricRoutingFlag('yes')).toBe(true);
    expect(parseFabricRoutingFlag(undefined)).toBe(false);
  });

  it('describes the activation path, staying advisory even when enabled', () => {
    const disabled = describeFabricRouting({});
    expect(disabled.key).toBe(FABRIC_ROUTING_ENV_KEY);
    expect(disabled.enabled).toBe(false);
    expect(disabled.defaultState).toBe('disabled');
    expect(disabled.activation.tool).toBe('configure_llm_profile');
    expect(disabled.activation.actions).toEqual([
      'routing_status',
      'routing_enable',
      'routing_disable',
    ]);
    expect(disabled.notes.join(' ')).toMatch(/advisory/i);

    const enabled = describeFabricRouting({ [FABRIC_ROUTING_ENV_KEY]: 'enabled' });
    expect(enabled.enabled).toBe(true);
  });

  it('maps boolean state to canonical env values', () => {
    expect(fabricRoutingEnvValue(true)).toBe('enabled');
    expect(fabricRoutingEnvValue(false)).toBe('disabled');
  });
});
