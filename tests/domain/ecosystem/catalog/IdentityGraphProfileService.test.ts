import {
  IdentityGraphProfileService,
  type ProfileDecisionNode,
  type PersonaPackage,
} from '../../../../src/domain/ecosystem/catalog/IdentityGraphProfileService.js';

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

  it('exports encrypted bundle with AES-256-GCM and decrypts successfully with passphrase', () => {
    const service = new IdentityGraphProfileService();
    service.setDecisionNode({ id: 'sec-1', type: 'policy_rule', key: 'secret.rule', value: 'confidential-data', origin: 'user_override' });

    const passphrase = 'OperatorSuperSecurePassphrase!2026';
    const encryptedBundle = service.exportProfileBundle({ passphrase });

    expect(encryptedBundle.encrypted).toBeDefined();
    expect(encryptedBundle.encrypted?.algorithm).toBe('aes-256-gcm');
    expect(encryptedBundle.snapshot).toBeUndefined(); // Plaintext not leaked

    const freshService = new IdentityGraphProfileService();
    // Decrypting with wrong passphrase fails
    expect(() => freshService.importProfileBundle(encryptedBundle, { passphrase: 'wrong-passphrase' })).toThrow(/decryption failed/i);

    // Decrypting without passphrase fails
    expect(() => freshService.importProfileBundle(encryptedBundle)).toThrow(/requires a passphrase/i);

    // Decrypting with correct passphrase restores the nodes
    freshService.importProfileBundle(encryptedBundle, { passphrase });
    expect(freshService.getNode('secret.rule')?.value).toBe('confidential-data');
  });

  it('verifies signatures during remote node synchronization and rejects forged nodes', () => {
    const sharedSecret = 'hmac-cluster-sync-secret-key-xyz';
    const service = new IdentityGraphProfileService({
      trustedPublicKeys: { 'agent:worker-1': sharedSecret },
    });

    const validNode: ProfileDecisionNode = {
      id: 'node-sync-1',
      type: 'policy_rule',
      key: 'sync.allowed',
      value: true,
      origin: 'org_base',
      version: 1,
      signerId: 'agent:worker-1',
      updatedAt: new Date().toISOString(),
    };
    const signedNode = service.signNode(validNode, sharedSecret);

    const forgedNode: ProfileDecisionNode = {
      id: 'node-sync-2',
      type: 'policy_rule',
      key: 'sync.compromised',
      value: true,
      origin: 'org_base',
      version: 1,
      signerId: 'agent:worker-1',
      signature: 'bad-signature-hex',
      updatedAt: new Date().toISOString(),
    };

    const syncResult = service.syncFromRemoteGraph([signedNode, forgedNode], { verifySignatures: true });
    expect(syncResult.appliedCount).toBe(1);
    expect(syncResult.rejectedSignaturesCount).toBe(1);
    expect(service.getNode('sync.allowed')).toBeDefined();
    expect(service.getNode('sync.compromised')).toBeNull();
  });

  it('rejects unsigned nodes when verifySignatures is enabled', () => {
    const service = new IdentityGraphProfileService();
    const unsignedNode: ProfileDecisionNode = {
      id: 'node-unsigned-1',
      type: 'policy_rule',
      key: 'sync.unsigned',
      value: true,
      origin: 'org_base',
      version: 1,
      updatedAt: new Date().toISOString(),
    };

    const result = service.syncFromRemoteGraph([unsignedNode], { verifySignatures: true });
    expect(result.appliedCount).toBe(0);
    expect(result.rejections).toHaveLength(1);
    expect(result.rejections[0].reason).toContain('Unsigned node rejected');
    expect(service.getNode('sync.unsigned')).toBeNull();
  });

  it('rejects nodes signed by signers without a registered verification key when verifySignatures is enabled', () => {
    const service = new IdentityGraphProfileService({
      trustedPublicKeys: { 'agent:worker-1': 'known-secret' },
    });
    const ghostSigned = service.signNode(
      {
        id: 'node-ghost-1',
        type: 'policy_rule',
        key: 'sync.ghost',
        value: true,
        origin: 'org_base',
        version: 1,
        signerId: 'agent:ghost',
        updatedAt: new Date().toISOString(),
      },
      'unregistered-secret',
    );

    const result = service.syncFromRemoteGraph([ghostSigned], { verifySignatures: true });
    expect(result.appliedCount).toBe(0);
    expect(result.rejections).toHaveLength(1);
    expect(result.rejections[0].reason).toContain('no registered verification key');
    expect(service.getNode('sync.ghost')).toBeNull();
  });

  it('keeps lenient behavior for unsigned local nodes when verifySignatures is not requested', () => {
    const service = new IdentityGraphProfileService();
    const localNode: ProfileDecisionNode = {
      id: 'node-local-1',
      type: 'trust_choice',
      key: 'local.preference',
      value: 'compact',
      origin: 'user_override',
      version: 1,
      updatedAt: new Date().toISOString(),
    };

    const result = service.syncFromRemoteGraph([localNode]);
    expect(result.appliedCount).toBe(1);
    expect(result.rejections).toHaveLength(0);
    expect(service.getNode('local.preference')).toBeDefined();
  });
});

