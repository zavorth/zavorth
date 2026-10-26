import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DesktopLifecycleActivityBridgeService } from '../../../../../../src/domain/surface/infrastructure/adapters/desktop-bridge/DesktopLifecycleActivityBridgeService.js';
import { GrantVaultSqliteStore } from '../../../../../../src/domain/governance/infrastructure/approvals/GrantVaultSqliteStore.js';

describe('DesktopLifecycleActivityBridgeService', () => {
  let tmp: string;
  let journalPath: string;

  beforeEach(() => {
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-lifecycle-bridge-'));
    journalPath = path.join(tmp, 'system-lifecycle.jsonl');
  });

  afterEach(() => {
    fs.rmSync(tmp, { recursive: true, force: true });
  });

  it('returns journal activity together with the active grants from the vault', () => {
    fs.writeFileSync(
      journalPath,
      `${JSON.stringify({
        recordedAt: '2026-09-26T00:00:01.000Z',
        event: 'grant:conceded',
        payload: { grantId: 'grant-x', namespace: 'config:routes', scope: 'always' },
      })}\n`,
      'utf8',
    );

    const vault = new GrantVaultSqliteStore({ dbPath: ':memory:' });
    vault.saveGrant({
      grantId: 'grant-x',
      namespace: 'config:routes',
      actionName: 'config:routes',
      scope: 'always',
      grantedBy: 'operator',
    });

    const bridge = new DesktopLifecycleActivityBridgeService({ vault, journalPath });
    const snapshot = bridge.getLifecycleActivity();

    expect(snapshot.events).toEqual([
      {
        event: 'grant:conceded',
        payload: { grantId: 'grant-x', namespace: 'config:routes', scope: 'always' },
        occurredAt: '2026-09-26T00:00:01.000Z',
      },
    ]);
    expect(snapshot.activeGrants).toEqual([
      {
        grantId: 'grant-x',
        namespace: 'config:routes',
        scope: 'always',
        grantedAt: expect.any(String),
        expiresAt: null,
      },
    ]);
    expect(snapshot.journalPath).toBe(journalPath);
  });

  it('degrades to empty activity when the journal is missing and the vault is closed', () => {
    const vault = new GrantVaultSqliteStore({ dbPath: ':memory:' });
    vault.close();

    const bridge = new DesktopLifecycleActivityBridgeService({
      vault,
      journalPath: path.join(tmp, 'missing.jsonl'),
    });

    expect(bridge.getLifecycleActivity()).toEqual({
      events: [],
      activeGrants: [],
      journalPath: path.join(tmp, 'missing.jsonl'),
    });
  });
});
