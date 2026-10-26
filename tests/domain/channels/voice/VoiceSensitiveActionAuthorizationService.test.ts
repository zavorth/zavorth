import { VoiceSensitiveActionAuthorizationService } from '../../../../src/domain/channels/voice/VoiceSensitiveActionAuthorizationService.js';

describe('VoiceSensitiveActionAuthorizationService', () => {
  it('prepares a spoken challenge with exact action details', () => {
    const service = new VoiceSensitiveActionAuthorizationService({
      postureSource: { getPosture: () => 'approval' },
    });
    const result = service.prepare({
      category: 'banking-or-payment',
      actionSummary: 'confirm the purchase',
      target: 'Example Store',
      amount: 'R$ 150',
      actorId: 'operator',
      sourceSurface: 'voice',
    });
    expect(result.ok).toBe(true);
    expect(result.status).toBe('prepared');
    expect(result.challenge?.prompt).toContain('R$ 150');
    expect(result.challenge?.prompt).toContain('Example Store');
    expect(result.challenge?.actionDigest).toHaveLength(64);
  });

  it('blocks preparation when the unified policy blocks the category', () => {
    const service = new VoiceSensitiveActionAuthorizationService({
      postureSource: { getPosture: () => 'blocked' },
    });
    const result = service.prepare({
      category: 'banking-or-payment',
      actionSummary: 'confirm the purchase',
      target: 'Example Store',
    });
    expect(result.ok).toBe(false);
    expect(result.status).toBe('blocked');
    expect(result.challenge).toBeNull();
  });

  it('accepts affirmative confirmations without forcing one exact phrase', () => {
    const service = new VoiceSensitiveActionAuthorizationService({
      postureSource: { getPosture: () => 'approval' },
    });
    const prepared = service.prepare({
      category: 'banking-or-payment',
      actionSummary: 'confirm the purchase',
      target: 'Example Store',
    });
    const result = service.confirm({
      challengeId: prepared.challenge!.challengeId,
      confirmationText: 'pode seguir',
      actorId: 'operator',
      sourceSurface: 'voice',
    });
    expect(result.ok).toBe(true);
    expect(result.status).toBe('accepted');
    expect(result.authorizationToken).toBeTruthy();
  });

  it('accepts English confirmation too', () => {
    const service = new VoiceSensitiveActionAuthorizationService({
      postureSource: { getPosture: () => 'approval' },
    });
    const prepared = service.prepare({
      category: 'banking-or-payment',
      actionSummary: 'confirm the purchase',
      target: 'Example Store',
    });
    const result = service.confirm({
      challengeId: prepared.challenge!.challengeId,
      confirmationText: 'yes, go ahead',
    });
    expect(result.status).toBe('accepted');
  });

  it('rejects ambiguous confirmations instead of guessing', () => {
    const service = new VoiceSensitiveActionAuthorizationService({
      postureSource: { getPosture: () => 'approval' },
    });
    const prepared = service.prepare({
      category: 'banking-or-payment',
      actionSummary: 'confirm the purchase',
      target: 'Example Store',
    });
    const result = service.confirm({
      challengeId: prepared.challenge!.challengeId,
      confirmationText: 'maybe later',
    });
    expect(result.ok).toBe(false);
    expect(result.status).toBe('ambiguous');
  });

  it('rejects negative confirmations and prevents replay', () => {
    const service = new VoiceSensitiveActionAuthorizationService({
      postureSource: { getPosture: () => 'approval' },
    });
    const prepared = service.prepare({
      category: 'banking-or-payment',
      actionSummary: 'confirm the purchase',
      target: 'Example Store',
    });
    const rejected = service.confirm({
      challengeId: prepared.challenge!.challengeId,
      confirmationText: 'não, cancele',
    });
    expect(rejected.status).toBe('rejected');
    const replay = service.confirm({
      challengeId: prepared.challenge!.challengeId,
      confirmationText: 'sim',
    });
    expect(replay.status).toBe('rejected');
    expect(replay.reason).toBe('challenge_not_found');
  });

  it('expires challenges and does not accept them after the deadline', () => {
    let clock = new Date('2026-01-01T10:00:00Z').getTime();
    const service = new VoiceSensitiveActionAuthorizationService({
      now: () => new Date(clock),
      ttlMs: 10_000,
      postureSource: { getPosture: () => 'approval' },
    });
    const prepared = service.prepare({
      category: 'banking-or-payment',
      actionSummary: 'confirm the purchase',
      target: 'Example Store',
    });
    clock += 11_000;
    const result = service.confirm({
      challengeId: prepared.challenge!.challengeId,
      confirmationText: 'sim',
    });
    expect(result.status).toBe('expired');
    expect(service.listPending()).toHaveLength(0);
  });

  it('consumes a token only for the exact action and prevents replay', () => {
    const service = new VoiceSensitiveActionAuthorizationService({
      postureSource: { getPosture: () => 'approval' },
    });
    const prepared = service.prepare({
      category: 'banking-or-payment',
      actionSummary: 'confirm the purchase',
      target: 'Example Store',
      amount: 'R$ 150',
    });
    const confirmed = service.confirm({
      challengeId: prepared.challenge!.challengeId,
      confirmationText: 'sim',
    });
    expect(confirmed.authorizationToken).toBeTruthy();

    const mismatch = service.consumeAuthorization({
      token: confirmed.authorizationToken!,
      category: 'banking-or-payment',
      actionSummary: 'confirm a different purchase',
      target: 'Example Store',
      amount: 'R$ 150',
    });
    expect(mismatch.ok).toBe(false);
    expect(mismatch.reason).toBe('authorization_token_scope_mismatch');

    const consumed = service.consumeAuthorization({
      token: confirmed.authorizationToken!,
      category: 'banking-or-payment',
      actionSummary: 'confirm the purchase',
      target: 'Example Store',
      amount: 'R$ 150',
    });
    expect(consumed.ok).toBe(true);

    const replay = service.consumeAuthorization({
      token: confirmed.authorizationToken!,
      category: 'banking-or-payment',
      actionSummary: 'confirm the purchase',
      target: 'Example Store',
      amount: 'R$ 150',
    });
    expect(replay.ok).toBe(false);
    expect(replay.reason).toContain('not_found');
  });
});
