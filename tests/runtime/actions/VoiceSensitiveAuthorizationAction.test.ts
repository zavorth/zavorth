import { ZavorthActionGateway } from '../../../src/domain/execution/infrastructure/actions/ZavorthActionGateway.js';
import { RiskPolicyPostureService } from '../../../src/domain/security/RiskPolicyPostureService.js';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

function root(): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-voice-auth-action-'));
}

describe('voice.sensitive-authorization action', () => {
  it('prepares then accepts an exact voice authorization without a generic trusted flag', async () => {
    const projectRoot = root();
    new RiskPolicyPostureService({ projectRoot }).setPosture({ category: 'banking-or-payment', posture: 'approval' });
    const gateway = new ZavorthActionGateway({ root: projectRoot });
    const prepared = await gateway.preview('voice.sensitive-authorization', {
      category: 'banking-or-payment',
      actionSummary: 'confirm the purchase',
      target: 'Example Store',
      amount: 'R$ 150',
    });
    expect(prepared.ok).toBe(true);
    const challengeId = String((prepared.data?.challenge as { challengeId: string }).challengeId);

    const accepted = await gateway.apply('voice.sensitive-authorization', {
      challengeId,
      confirmationText: 'pode seguir',
    }, { sourceSurface: 'voice', actorId: 'operator' });

    expect(accepted.ok).toBe(true);
    expect(accepted.status).toBe('applied');
    expect(accepted.data?.authorizationToken).toBeTruthy();
  });

  it('does not let ambiguous voice input pass through the gateway', async () => {
    const projectRoot = root();
    new RiskPolicyPostureService({ projectRoot }).setPosture({ category: 'banking-or-payment', posture: 'approval' });
    const gateway = new ZavorthActionGateway({ root: projectRoot });
    const prepared = await gateway.preview('voice.sensitive-authorization', {
      category: 'banking-or-payment',
      actionSummary: 'confirm the purchase',
      target: 'Example Store',
    });
    const challengeId = String((prepared.data?.challenge as { challengeId: string }).challengeId);
    const ambiguous = await gateway.apply('voice.sensitive-authorization', {
      challengeId,
      confirmationText: 'maybe later',
    }, { sourceSurface: 'voice' });
    expect(ambiguous.ok).toBe(false);
    expect(ambiguous.status).toBe('approval_required');
  });
});
