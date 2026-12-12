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

  it('accepts structured decision and universal tokens without language bias', () => {
    const service = new VoiceSensitiveActionAuthorizationService({
      postureSource: { getPosture: () => 'approval' },
    });
    const prepared1 = service.prepare({
      category: 'banking-or-payment',
      actionSummary: 'confirm the purchase',
      target: 'Example Store',
    });
    const structuredResult = service.confirm({
      challengeId: prepared1.challenge!.challengeId,
      decision: 'accept',
      actorId: 'operator',
      sourceSurface: 'voice',
    });
    expect(structuredResult.ok).toBe(true);
    expect(structuredResult.status).toBe('accepted');
    expect(structuredResult.authorizationToken).toBeTruthy();

    const prepared2 = service.prepare({
      category: 'banking-or-payment',
      actionSummary: 'confirm the purchase',
      target: 'Example Store',
    });
    const tokenResult = service.confirm({
      challengeId: prepared2.challenge!.challengeId,
      confirmationText: 'confirm',
    });
    expect(tokenResult.status).toBe('accepted');
  });

  it('evaluates multilingual natural-language confirmations via injected semantic classifier', async () => {
    const multilingualMap = new Map<string, 'accepted' | 'rejected' | 'ambiguous'>([
      ['pode seguir', 'accepted'],
      ['sí, adelante', 'accepted'],
      ['oui, confirmer', 'accepted'],
      ['はい、お願いします', 'accepted'],
      ['non, annuler', 'rejected'],
      ['talvez depois', 'ambiguous'],
    ]);
    const service = new VoiceSensitiveActionAuthorizationService({
      postureSource: { getPosture: () => 'approval' },
      asyncSemanticClassifier: async ({ confirmationText }) =>
        multilingualMap.get(confirmationText.trim().toLowerCase()) ?? 'ambiguous',
    });

    for (const phrase of ['pode seguir', 'sí, adelante', 'oui, confirmer', 'はい、お願いします']) {
      const prepared = service.prepare({
        category: 'banking-or-payment',
        actionSummary: 'confirm the purchase',
        target: 'Example Store',
      });
      const result = await service.confirmAsync({
        challengeId: prepared.challenge!.challengeId,
        confirmationText: phrase,
      });
      expect(result.status).toBe('accepted');
    }

    const preparedReject = service.prepare({
      category: 'banking-or-payment',
      actionSummary: 'confirm the purchase',
      target: 'Example Store',
    });
    const rejected = await service.confirmAsync({
      challengeId: preparedReject.challenge!.challengeId,
      confirmationText: 'non, annuler',
    });
    expect(rejected.status).toBe('rejected');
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
      confirmationText: 'cancel',
    });
    expect(rejected.status).toBe('rejected');
    const replay = service.confirm({
      challengeId: prepared.challenge!.challengeId,
      confirmationText: 'confirm',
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
      confirmationText: 'confirm',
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
      confirmationText: 'confirm',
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
