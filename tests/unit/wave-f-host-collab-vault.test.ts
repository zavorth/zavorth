import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import DatabaseLib from 'better-sqlite3';
import { afterEach, describe, expect, it } from 'vitest';
import { DesktopRoomCollaborationBridgeService } from '../../src/domain/surface/infrastructure/adapters/desktop-bridge/DesktopRoomCollaborationBridgeService.js';
import {
  AccessDeniedError,
  UserCredentialVaultService,
} from '../../src/domain/security/vault/UserCredentialVaultService.js';

describe('Wave F — SQLite Host Room Sync & Runtime Vault Per-Agent Policy Enforcement', () => {
  const tempDirs: string[] = [];

  afterEach(() => {
    for (const dir of tempDirs.splice(0)) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('persists room shared tables, pinned files, and agent vault policies in SQLite', () => {
    const db = new DatabaseLib(':memory:');
    const bridge = new DesktopRoomCollaborationBridgeService(db);

    bridge.saveRoomTables('ch-general', [
      {
        id: 'tbl-1',
        name: 'Sprint Q3',
        columns: [{ id: 'c1', label: 'Task' }],
        rows: [{ id: 'r1', cells: { c1: 'Ship Wave F' } }],
        updatedAt: 1700000000000,
      },
    ]);
    expect(bridge.getRoomTables('ch-general')).toHaveLength(1);
    expect(bridge.getRoomTables('ch-general')[0]?.name).toBe('Sprint Q3');

    bridge.saveRoomFiles('ch-general', [
      {
        id: 'f-1',
        name: 'architecture.md',
        mimeType: 'text/markdown',
        sizeBytes: 2048,
        source: 'upload',
        createdAt: 1700000000000,
      },
    ]);
    expect(bridge.getRoomFiles('ch-general')).toHaveLength(1);
    expect(bridge.getRoomFiles('ch-general')[0]?.name).toBe('architecture.md');

    expect(bridge.evaluateAgentVaultAccess('agent-new').policy).toBe('ask');
    bridge.setVaultAgentPolicy('agent-coder', 'allow');
    bridge.setVaultAgentPolicy('agent-guest', 'deny');

    expect(bridge.evaluateAgentVaultAccess('agent-coder')).toEqual({
      agentId: 'agent-coder',
      policy: 'allow',
      allowed: true,
      requiresApproval: false,
    });
    expect(bridge.evaluateAgentVaultAccess('agent-guest')).toEqual({
      agentId: 'agent-guest',
      policy: 'deny',
      allowed: false,
      requiresApproval: false,
    });

    db.close();
  });

  it('enforces deny, ask, and allow policies inside UserCredentialVaultService.resolveSecret', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-vault-policy-test-'));
    tempDirs.push(tmpDir);

    const db = new DatabaseLib(':memory:');
    const bridge = new DesktopRoomCollaborationBridgeService(db);
    bridge.setVaultAgentPolicy('agent-blocked', 'deny');
    bridge.setVaultAgentPolicy('agent-ask', 'ask');
    bridge.setVaultAgentPolicy('agent-trusted', 'allow');

    const vault = new UserCredentialVaultService({
      storagePath: path.join(tmpDir, 'vault.enc.json'),
      auditPath: path.join(tmpDir, 'audit.jsonl'),
    });
    vault.unlock('test-master-passphrase-123!');
    vault.setAgentPolicyEvaluator((agentId) => bridge.evaluateAgentVaultAccess(agentId));

    const ref = vault.store({
      kind: 'api_key',
      domain: 'openai.com',
      key: 'sk-test-secret-value',
    });

    // 1. Denied agent is always blocked even if doubleConfirmationConfirmed is passed
    expect(() =>
      vault.resolveSecret(ref.id, { actorId: 'agent-blocked', doubleConfirmationConfirmed: true }),
    ).toThrow(AccessDeniedError);

    // 2. Ask-first agent is blocked until explicit operator confirmation
    expect(() => vault.resolveSecret(ref.id, { actorId: 'agent-ask' })).toThrow(AccessDeniedError);
    const approved = vault.resolveSecret(ref.id, {
      actorId: 'agent-ask',
      doubleConfirmationConfirmed: true,
    });
    expect(approved.kind).toBe('api_key');

    // 3. Allowed agent resolves directly
    const direct = vault.resolveSecret(ref.id, { actorId: 'agent-trusted' });
    expect(direct.kind).toBe('api_key');

    db.close();
  });
});
