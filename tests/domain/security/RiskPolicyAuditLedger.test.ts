import fs from 'node:fs';
import os from 'os';
import path from 'node:path';
import { RiskPolicyAuditLedger } from '../../../src/domain/security/RiskPolicyAuditLedger';

function tempRoot(): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-risk-audit-'));
}

describe('RiskPolicyAuditLedger (tamper-evident)', () => {
  it('starts empty and verifies as intact', () => {
    const ledger = new RiskPolicyAuditLedger({ projectRoot: tempRoot() });
    const verification = ledger.verify();
    expect(verification.valid).toBe(true);
    expect(verification.entryCount).toBe(0);
  });

  it('chains every entry to the previous hash', () => {
    const root = tempRoot();
    const ledger = new RiskPolicyAuditLedger({ projectRoot: root });

    const first = ledger.append({ eventType: 'posture.set', category: 'banking-or-payment', posture: 'approval' });
    const second = ledger.append({ eventType: 'concession.grant', category: 'terminal', posture: 'allowed', expiresAt: '2026-01-01T10:10:00Z' });
    const third = ledger.append({ eventType: 'posture.reset', category: 'banking-or-payment' });

    expect(first.sequence).toBe(1);
    expect(second.sequence).toBe(2);
    expect(third.sequence).toBe(3);
    expect(second.previousHash).toBe(first.entryHash);
    expect(third.previousHash).toBe(second.entryHash);

    const verification = ledger.verify();
    expect(verification.valid).toBe(true);
    expect(verification.entryCount).toBe(3);
    expect(verification.reason).toContain('intact');
  });

  it('detects after-the-fact entry modification', () => {
    const root = tempRoot();
    const ledger = new RiskPolicyAuditLedger({ projectRoot: root });
    ledger.append({ eventType: 'posture.set', category: 'banking-or-payment', posture: 'approval', actorId: 'operator' });
    ledger.append({ eventType: 'concession.grant', category: 'terminal', posture: 'allowed' });

    // Tamper: edit the first entry in the persisted file.
    const ledgerPath = ledger.getLedgerPath();
    const raw = JSON.parse(fs.readFileSync(ledgerPath, 'utf8')) as Array<{ posture?: string }>;
    raw[0].posture = 'allowed';
    fs.writeFileSync(ledgerPath, JSON.stringify(raw, null, 2));

    const verification = ledger.verify();
    expect(verification.valid).toBe(false);
    expect(verification.brokenAtSequence).toBe(1);
    expect(verification.reason).toContain('modified');
  });

  it('detects removed entries through the hash chain break', () => {
    const root = tempRoot();
    const ledger = new RiskPolicyAuditLedger({ projectRoot: root });
    ledger.append({ eventType: 'posture.set', category: 'banking-or-payment', posture: 'approval' });
    ledger.append({ eventType: 'concession.grant', category: 'terminal', posture: 'allowed' });
    ledger.append({ eventType: 'posture.reset', category: 'terminal' });

    // Tamper: silently delete the middle entry.
    const ledgerPath = ledger.getLedgerPath();
    const raw = JSON.parse(fs.readFileSync(ledgerPath, 'utf8')) as unknown[];
    raw.splice(1, 1);
    fs.writeFileSync(ledgerPath, JSON.stringify(raw, null, 2));

    const verification = ledger.verify();
    expect(verification.valid).toBe(false);
  });

  it('redacts secrets from audit entries', () => {
    const ledger = new RiskPolicyAuditLedger({ projectRoot: tempRoot() });
    const entry = ledger.append({
      eventType: 'posture.set',
      category: 'banking-or-payment',
      posture: 'approval',
      reason: 'operator token sk-secret0123456789abcdef0123 said yes',
      actorId: 'sk-actor0123456789abcdef0123',
    });
    const serialized = JSON.stringify(entry);
    expect(serialized).not.toContain('sk-secret0123456789abcdef0123');
    expect(serialized).not.toContain('sk-actor0123456789abcdef0123');
    expect(serialized).toContain('[redacted');
  });

  it('tail returns the most recent entries', () => {
    const ledger = new RiskPolicyAuditLedger({ projectRoot: tempRoot() });
    for (let i = 0; i < 30; i += 1) {
      ledger.append({ eventType: 'posture.set', category: 'terminal', posture: 'approval', reason: `entry-${i}` });
    }
    const tail = ledger.tail(5);
    expect(tail).toHaveLength(5);
    expect(tail[0].reason).toBe('entry-25');
    expect(tail[4].reason).toBe('entry-29');
    expect(ledger.tail(50)).toHaveLength(30);
  });
});
