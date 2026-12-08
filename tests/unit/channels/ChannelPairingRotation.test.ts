import { describe, expect, it, beforeEach } from 'vitest';
import { ZavorthChannelPairingService } from '../../../src/domain/channels/infrastructure/security/ZavorthChannelPairingService.js';

describe('ZavorthChannelPairingService — Rotating 60s Challenge & Approval Queue', () => {
  let service: ZavorthChannelPairingService;

  beforeEach(() => {
    service = new ZavorthChannelPairingService();
    service.clearPairings();
  });

  it('rotates pairing codes, invalidates prior codes, and approves real inbound requests', () => {
    const first = service.issuePairingChallenge(60_000);
    expect(first.ttlSeconds).toBe(60);
    expect(first.code.length).toBeGreaterThanOrEqual(6);

    // Issuing a new challenge immediately invalidates the previous code
    const second = service.issuePairingChallenge(60_000);
    expect(second.code).not.toBe(first.code);
    expect(
      service.submitPairingRequest({
        channelId: 'telegram',
        userId: 'user-99',
        senderLabel: '@intruder',
        code: first.code,
      }),
    ).toBeNull();

    // Real user presenting the active code creates a pending approval request
    const req = service.submitPairingRequest({
      channelId: 'telegram',
      userId: 'user-42',
      senderLabel: '@ermys',
      code: second.code,
    });
    expect(req).not.toBeNull();
    expect(req?.status).toBe('pending');
    expect(service.listPendingRequests('telegram')).toHaveLength(1);
    expect(service.isUserPaired('telegram', 'user-42')).toBe(false);

    // Approving persists the operator in the paired set
    const decided = service.decidePendingRequest(req!.id, 'approved');
    expect(decided?.status).toBe('approved');
    expect(service.isUserPaired('telegram', 'user-42')).toBe(true);
  });
});
