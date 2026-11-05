import fs from 'fs';
import os from 'os';
import path from 'path';

import { ZavorthActionCatalog } from '../../../src/domain/execution/infrastructure/actions/ZavorthActionCatalog.js';
import { ZavorthActionGateway } from '../../../src/domain/execution/infrastructure/actions/ZavorthActionGateway.js';
import { DEFAULT_POSTURES } from '../../../src/domain/security/RiskPolicyEngine';
import { RiskPolicyPostureService } from '../../../src/domain/security/RiskPolicyPostureService';
function makeRoot(): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-risk-policy-actions-'));
}

describe('Risk policy actions (policy.risk.*)', () => {
  const roots: string[] = [];

  afterEach(() => {
    while (roots.length > 0) {
      const root = roots.pop();
      if (root) fs.rmSync(root, { recursive: true, force: true });
    }
  });

  it('registers status, set and reset actions across every surface', () => {
    const actions = new ZavorthActionCatalog().list();
    const byId = new Map(actions.map((action) => [action.id, action]));

    expect(byId.get('policy.risk.status')).toEqual(expect.objectContaining({
      risk: 'safe',
      requiresPreview: false,
      requiresApproval: false,
      surface: expect.arrayContaining(['cli', 'zavorthControl', 'tui', 'api', 'channel', 'llm']),
    }));
    expect(byId.get('policy.risk.set')).toEqual(expect.objectContaining({
      risk: 'attention',
      requiresPreview: true,
      requiresApproval: true,
      mutationDomain: 'policy',
      mutationRisk: 'high',
    }));
    expect(byId.get('policy.risk.reset')).toEqual(expect.objectContaining({
      risk: 'attention',
      requiresPreview: true,
      requiresApproval: true,
      mutationDomain: 'policy',
      mutationRisk: 'medium',
    }));
  });

  it('status lists every category with its effective posture', async () => {
    const root = makeRoot();
    roots.push(root);
    const gateway = new ZavorthActionGateway({ root });

    const status = await gateway.status('policy.risk.status');
    expect(status.ok).toBe(true);
    expect(status.summary).toContain('factory posture');
    const categoryLines = status.lines.filter((line) => /^[a-z-]+: (blocked|approval|allowed) — /.test(line));
    expect(categoryLines).toHaveLength(Object.keys(DEFAULT_POSTURES).length);
    for (const line of categoryLines) {
      const category = line.split(':')[0];
      expect(Object.keys(DEFAULT_POSTURES)).toContain(category);
    }
  });

  it('set previews and applies a posture change end to end', async () => {
    const root = makeRoot();
    roots.push(root);
    const gateway = new ZavorthActionGateway({ root });

    const preview = await gateway.preview('policy.risk.set', {
      category: 'banking-or-payment',
      posture: 'approval',
    });
    expect(preview.ok).toBe(true);
    expect(preview.status).toBe('preview');
    expect(preview.summary).toContain('banking-or-payment');
    expect(preview.summary).toContain('-> approval');

    const blockedApply = await gateway.apply('policy.risk.set', {
      category: 'banking-or-payment',
      posture: 'approval',
    });
    expect(blockedApply.status).toBe('approval_required');

    const applied = await gateway.apply('policy.risk.set', {
      category: 'banking-or-payment',
      posture: 'approval',
    }, { trustedOperatorConfirmation: true, actorId: 'operator' });
    expect(applied.ok).toBe(true);
    expect(applied.status).toBe('applied');
    expect(applied.receipt?.summary).toContain('banking-or-payment=approval');

    const persisted = new RiskPolicyPostureService({ projectRoot: root }).getPosture('banking-or-payment');
    expect(persisted).toBe('approval');

    const receiptsPath = path.join(root, '.zavorth', 'receipts', 'risk-policy.json');
    expect(fs.existsSync(receiptsPath)).toBe(true);
    const receipts = JSON.parse(fs.readFileSync(receiptsPath, 'utf8')) as Array<{ summary: string }>;
    expect(receipts.some((entry) => entry.summary.includes('banking-or-payment=approval'))).toBe(true);
  });

  it('set accepts human spellings without forcing a specific language', async () => {
    const root = makeRoot();
    roots.push(root);
    const gateway = new ZavorthActionGateway({ root });

    const applied = await gateway.apply('policy.risk.set', {
      category: 'banco',
      posture: 'liberar',
    }, { trustedOperatorConfirmation: true });
    expect(applied.ok).toBe(true);
    expect(new RiskPolicyPostureService({ projectRoot: root }).getPosture('banking-or-payment')).toBe('allowed');

    const english = await gateway.apply('policy.risk.set', {
      category: 'wallet',
      posture: 'ask me first',
    }, { trustedOperatorConfirmation: true });
    expect(english.ok).toBe(true);
    expect(new RiskPolicyPostureService({ projectRoot: root }).getPosture('seed-phrase-or-wallet')).toBe('approval');
  });

  it('set rejects unknown categories and postures at the boundary', async () => {
    const root = makeRoot();
    roots.push(root);
    const gateway = new ZavorthActionGateway({ root });

    const badCategory = await gateway.apply('policy.risk.set', {
      category: 'not-a-category',
      posture: 'allowed',
    }, { trustedOperatorConfirmation: true });
    expect(badCategory.ok).toBe(false);
    expect(badCategory.status).toBe('blocked');
    expect(badCategory.data?.acceptedCategories).toEqual(Object.keys(DEFAULT_POSTURES));

    const badPosture = await gateway.apply('policy.risk.set', {
      category: 'terminal',
      posture: 'maybe',
    }, { trustedOperatorConfirmation: true });
    expect(badPosture.ok).toBe(false);
    expect(badPosture.status).toBe('blocked');
  });

  it('reset restores the factory posture for one category and for all', async () => {
    const root = makeRoot();
    roots.push(root);
    const gateway = new ZavorthActionGateway({ root });

    await gateway.apply('policy.risk.set', {
      category: 'banking-or-payment',
      posture: 'approval',
    }, { trustedOperatorConfirmation: true });
    await gateway.apply('policy.risk.set', {
      category: 'terminal',
      posture: 'allowed',
    }, { trustedOperatorConfirmation: true });

    const one = await gateway.apply('policy.risk.reset', {
      category: 'banking-or-payment',
    }, { trustedOperatorConfirmation: true });
    expect(one.ok).toBe(true);
    const postures = new RiskPolicyPostureService({ projectRoot: root }).getAllPostures();
    expect(postures['banking-or-payment']).toBe(DEFAULT_POSTURES['banking-or-payment']);
    expect(postures.terminal).toBe('allowed');

    const all = await gateway.apply('policy.risk.reset', {
      category: 'all',
    }, { trustedOperatorConfirmation: true });
    expect(all.ok).toBe(true);
    const after = new RiskPolicyPostureService({ projectRoot: root }).getAllPostures();
    for (const [category, posture] of Object.entries(after)) {
      expect(posture).toBe(DEFAULT_POSTURES[category as keyof typeof DEFAULT_POSTURES]);
    }
  });

  it('reset reports nothing-to-reset when already at factory', async () => {
    const root = makeRoot();
    roots.push(root);
    const gateway = new ZavorthActionGateway({ root });

    const reset = await gateway.apply('policy.risk.reset', {
      category: 'all',
    }, { trustedOperatorConfirmation: true });
    expect(reset.ok).toBe(true);
    expect(reset.summary).toContain('Nothing to reset');
  });

  it('set with a duration grants a temporary concession that expires on its own', async () => {
    const root = makeRoot();
    roots.push(root);
    const gateway = new ZavorthActionGateway({ root });

    const preview = await gateway.preview('policy.risk.set', {
      category: 'banking-or-payment',
      posture: 'approval',
      durationMs: '10 minutes',
    });
    expect(preview.ok).toBe(true);
    expect(preview.status).toBe('preview');
    expect(preview.summary).toContain('temporary concession');
    expect(preview.summary).toContain('10 minute');

    const applied = await gateway.apply('policy.risk.set', {
      category: 'banking-or-payment',
      posture: 'approval',
      durationMs: '10 minutes',
    }, { trustedOperatorConfirmation: true });
    expect(applied.ok).toBe(true);
    expect(applied.status).toBe('applied');
    expect(applied.summary).toContain('until');
    expect(applied.receipt?.summary).toContain('temporary risk concession');

    const postures = new RiskPolicyPostureService({ projectRoot: root });
    expect(postures.getPosture('banking-or-payment')).toBe('approval');
    expect(postures.getActiveConcessions()['banking-or-payment']).toBeDefined();

    const status = await gateway.status('policy.risk.status');
    expect(JSON.stringify(status.data?.activeConcessions)).toContain('banking-or-payment');
  });

  it('set rejects concessions above the relaxation caps', async () => {
    const root = makeRoot();
    roots.push(root);
    const gateway = new ZavorthActionGateway({ root });

    const tooLong = await gateway.apply('policy.risk.set', {
      category: 'banking-or-payment',
      posture: 'allowed',
      durationMs: '2 hours',
    }, { trustedOperatorConfirmation: true });
    expect(tooLong.ok).toBe(false);
    expect(tooLong.status).toBe('blocked');
    expect(tooLong.summary).toContain('capped');

    const approvalWithinCap = await gateway.apply('policy.risk.set', {
      category: 'banking-or-payment',
      posture: 'approval',
      durationMs: '2 hours',
    }, { trustedOperatorConfirmation: true });
    expect(approvalWithinCap.ok).toBe(true);
  });

  it('reset ends an active concession early', async () => {
    const root = makeRoot();
    roots.push(root);
    const gateway = new ZavorthActionGateway({ root });

    await gateway.apply('policy.risk.set', {
      category: 'banking-or-payment',
      posture: 'approval',
      durationMs: '30 minutes',
    }, { trustedOperatorConfirmation: true });

    const reset = await gateway.apply('policy.risk.reset', {
      category: 'banking-or-payment',
    }, { trustedOperatorConfirmation: true });
    expect(reset.ok).toBe(true);

    const postures = new RiskPolicyPostureService({ projectRoot: root });
    expect(postures.getActiveConcessions()['banking-or-payment']).toBeUndefined();
    expect(postures.getPosture('banking-or-payment')).toBe(DEFAULT_POSTURES['banking-or-payment']);
  });

  it('audit verifies the tamper-evident ledger and lists every change', async () => {
    const root = makeRoot();
    roots.push(root);
    const gateway = new ZavorthActionGateway({ root });

    await gateway.apply('policy.risk.set', {
      category: 'banking-or-payment',
      posture: 'approval',
    }, { trustedOperatorConfirmation: true, actorId: 'operator-1' });
    await gateway.apply('policy.risk.set', {
      category: 'banking-or-payment',
      posture: 'allowed',
      durationMs: '10 minutes',
    }, { trustedOperatorConfirmation: true, actorId: 'operator-1' });
    await gateway.apply('policy.risk.reset', {
      category: 'banking-or-payment',
    }, { trustedOperatorConfirmation: true, actorId: 'operator-1' });

    const audit = await gateway.status('policy.risk.audit');
    expect(audit.ok).toBe(true);
    expect(audit.summary).toContain('intact');
    const entries = audit.data?.entries as Array<{ eventType: string; category: string; actorId: string | null }>;
    expect(entries).toHaveLength(3);
    expect(entries[0]).toEqual(expect.objectContaining({ eventType: 'posture.set', actorId: 'operator-1' }));
    expect(entries[1].eventType).toBe('concession.grant');
    expect(entries[2].eventType).toBe('posture.reset');

    // Ledger lives under data/runtime/policy and is hash-chained.
    const ledgerPath = path.join(root, 'data', 'runtime', 'policy', 'risk-policy-audit.json');
    expect(fs.existsSync(ledgerPath)).toBe(true);
    const persisted = JSON.parse(fs.readFileSync(ledgerPath, 'utf8')) as Array<{ previousHash: string; entryHash: string }>;
    expect(persisted[1].previousHash).toBe(persisted[0].entryHash);
  });

  it('audit detects ledger tampering', async () => {
    const root = makeRoot();
    roots.push(root);
    const gateway = new ZavorthActionGateway({ root });

    await gateway.apply('policy.risk.set', {
      category: 'terminal',
      posture: 'approval',
    }, { trustedOperatorConfirmation: true });

    const ledgerPath = path.join(root, 'data', 'runtime', 'policy', 'risk-policy-audit.json');
    const raw = JSON.parse(fs.readFileSync(ledgerPath, 'utf8')) as Array<{ posture?: string }>;
    raw[0].posture = 'allowed';
    fs.writeFileSync(ledgerPath, JSON.stringify(raw, null, 2));

    const audit = await gateway.status('policy.risk.audit');
    expect(audit.ok).toBe(false);
    expect(audit.summary).toContain('TAMPERED');
  });
});
