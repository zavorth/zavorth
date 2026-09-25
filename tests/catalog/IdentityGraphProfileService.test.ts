import {
  IdentityGraphProfileService,
  type ProfileDecisionNode,
  type PersonaPackage,
} from '../../src/services/catalog/IdentityGraphProfileService.js';

describe('IdentityGraphProfileService', () => {
  it('manages decision nodes, increments version, and generates override receipt on origin change', () => {
    const service = new IdentityGraphProfileService();

    // 1. Org base policy
    const orgNode = service.setDecisionNode({
      id: 'node-1',
      type: 'policy_rule',
      key: 'trust.allow_lan_peers',
      value: false,
      origin: 'org_base',
    });
    expect(orgNode.node.version).toBe(1);
    expect(orgNode.overrideReceipt).toBeUndefined();

    // 2. User overrides org policy
    const userOverride = service.setDecisionNode({
      id: 'node-1',
      type: 'policy_rule',
      key: 'trust.allow_lan_peers',
      value: true,
      origin: 'user_override',
    });
    expect(userOverride.node.version).toBe(2);
    expect(userOverride.overrideReceipt).toBeDefined();
    expect(userOverride.overrideReceipt?.previousOrigin).toBe('org_base');
    expect(userOverride.overrideReceipt?.newOrigin).toBe('user_override');

    expect(service.listOverrideReceipts().length).toBe(1);
  });

  it('registers signed personas, enforces signatures, and handles revocation', () => {
    const service = new IdentityGraphProfileService();

    const unsignedPersona: PersonaPackage = {
      id: 'persona-dev',
      name: 'Developer Persona',
      description: 'Standard tools for engineering',
      version: '1.0.0',
      curatedCapabilities: ['tool-git', 'tool-terminal'],
      policyRules: [],
      signerId: 'lead:bob',
      signature: '',
    };
    expect(() => service.registerPersona(unsignedPersona)).toThrow(/signature is required/);

    const signedPersona: PersonaPackage = {
      ...unsignedPersona,
      signature: 'sig-detached-ed25519-valid',
    };
    service.registerPersona(signedPersona);
    expect(service.getEffectivePersona('persona-dev')).toBeDefined();

    service.revokePersona('persona-dev', 'Security key rotation');
    expect(() => service.getEffectivePersona('persona-dev')).toThrow(/is revoked/);
  });

  it('computes semantic drift queries between profiles cleanly', () => {
    const service = new IdentityGraphProfileService();
    service.setDecisionNode({
      id: 'd-1',
      type: 'pinned_capability',
      key: 'cap:whatsapp',
      value: { pinned: true },
      origin: 'user_override',
    });
    service.setDecisionNode({
      id: 'd-2',
      type: 'trust_choice',
      key: 'trust:partner-x',
      value: { score: 0.9 },
      origin: 'org_base',
    });

    const remoteNodes: ProfileDecisionNode[] = [
      {
        id: 'd-2',
        type: 'trust_choice',
        key: 'trust:partner-x',
        value: { score: 0.9 },
        origin: 'org_base',
        version: 1,
        updatedAt: new Date().toISOString(),
      },
      {
        id: 'd-3',
        type: 'pinned_capability',
        key: 'cap:telegram-bridge',
        value: { pinned: true },
        origin: 'user_override',
        version: 1,
        updatedAt: new Date().toISOString(),
      },
    ];

    const drift = service.computeSemanticDrift(remoteNodes);
    expect(drift.inSync).toBe(false);
    expect(drift.differingDecisionsCount).toBe(2);
    expect(drift.removedInTarget).toContain('cap:whatsapp');
    expect(drift.addedInTarget).toContain('cap:telegram-bridge');
  });

  it('creates snapshots, retains max 4 historical levels, and supports surgical rollback', () => {
    const service = new IdentityGraphProfileService({ maxSnapshots: 4 });

    service.setDecisionNode({ id: 's-1', type: 'trust_choice', key: 'rule-1', value: 10, origin: 'user_override' });
    const snap1 = service.createSnapshot();

    service.setDecisionNode({ id: 's-1', type: 'trust_choice', key: 'rule-1', value: 20, origin: 'user_override' });
    service.createSnapshot();

    expect(service.getNode('rule-1')?.value).toBe(20);

    service.rollbackToSnapshot(snap1.snapshotId);
    expect(service.getNode('rule-1')?.value).toBe(10);
  });

  it('exports and imports profile bundle with cryptographic checksum verification', () => {
    const service = new IdentityGraphProfileService();
    service.setDecisionNode({ id: 'e-1', type: 'trust_choice', key: 'setting-a', value: 'alpha', origin: 'org_base' });

    const bundle = service.exportProfileBundle();
    expect(bundle.checksum).toHaveLength(64);

    const freshService = new IdentityGraphProfileService();
    freshService.importProfileBundle(bundle);
    expect(freshService.getNode('setting-a')?.value).toBe('alpha');

    const tampered = { ...bundle, checksum: 'bad-checksum-123' };
    expect(() => freshService.importProfileBundle(tampered)).toThrow(/checksum verification failed/);
  });
});
