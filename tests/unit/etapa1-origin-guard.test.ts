import { describe, expect, it } from '@jest/globals';
import {
  canMutateOperatorAuthority,
  evaluateOutsideFedWriteGuard,
  isOwnTypedOrigin,
} from '../../src/domain/security/MessageOriginAuthorityGuard.js';

describe('Etapa 1 — MessageOrigin Authority Split & Outside-Fed Write Guard (#2267)', () => {
  it('only grants operator authority to direct first-party app or verified non-forwarded owner DMs', () => {
    expect(isOwnTypedOrigin({ origin: 'app' })).toBe(true);
    expect(isOwnTypedOrigin({ origin: 'channel', verifiedOwnerDirectDm: true })).toBe(true);
    expect(isOwnTypedOrigin({ origin: 'channel', verifiedOwnerDirectDm: true, isForwarded: true })).toBe(false);
    expect(isOwnTypedOrigin({ origin: 'webhook' })).toBe(false);
    expect(isOwnTypedOrigin({ origin: 'mcp' })).toBe(false);

    expect(canMutateOperatorAuthority({ origin: 'app' })).toBe(true);
    expect(canMutateOperatorAuthority({ origin: 'webhook' })).toBe(false);
  });

  it('never lets outside-fed runs write silently even under always-approve or never-ask', () => {
    const webhookAlways = evaluateOutsideFedWriteGuard({
      context: { origin: 'webhook' },
      isWriteAction: true,
      approvalMode: 'always-approve',
    });
    expect(webhookAlways.decision).toBe('require-human-approval');
    expect(webhookAlways.allowAlwaysRule).toBe(false);

    const webhookNeverAsk = evaluateOutsideFedWriteGuard({
      context: { origin: 'webhook' },
      isWriteAction: true,
      approvalMode: 'never-ask',
    });
    expect(webhookNeverAsk.decision).toBe('deny');
    expect(webhookNeverAsk.allowAlwaysRule).toBe(false);

    const ownerAlways = evaluateOutsideFedWriteGuard({
      context: { origin: 'app' },
      isWriteAction: true,
      approvalMode: 'always-approve',
    });
    expect(ownerAlways.decision).toBe('allow');
    expect(ownerAlways.allowAlwaysRule).toBe(true);

    const webhookRead = evaluateOutsideFedWriteGuard({
      context: { origin: 'webhook' },
      isWriteAction: false,
      approvalMode: 'never-ask',
    });
    expect(webhookRead.decision).toBe('allow');
  });
});
