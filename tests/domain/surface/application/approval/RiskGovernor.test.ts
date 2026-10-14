import {
  ApprovalIntent,
  IRiskGovernor,
  RiskGovernor,
  RiskLevel,
} from '../../../../../src/domain/surface/application/approval/RiskGovernor.js';

describe('RiskGovernor', () => {
  let governor: IRiskGovernor;

  beforeEach(() => {
    governor = new RiskGovernor();
  });

  describe('LOW/MEDIUM risk: bounded free-text inference', () => {
    it('allows a confident APPROVE at LOW risk and clamps the scope to once', () => {
      const decision = governor.evaluate({
        riskLevel: 'LOW',
        proposedIntent: 'APPROVE',
        confidence: 0.9,
        proposedScope: 'session',
      });

      expect(decision.allowed).toBe(true);
      expect(decision.requiredScope).toBe('once');
    });

    it('allows a confident REJECT at MEDIUM risk', () => {
      const decision = governor.evaluate({
        riskLevel: 'MEDIUM',
        proposedIntent: 'REJECT',
        confidence: 0.9,
        proposedScope: 'once',
      });

      expect(decision.allowed).toBe(true);
      // Denying grants no scope: the rejection executes directly.
      expect(decision.requiredScope).toBeNull();
    });

    it('accepts the exact confidence boundary 0.85', () => {
      const decision = governor.evaluate({
        riskLevel: 'LOW',
        proposedIntent: 'APPROVE',
        confidence: 0.85,
        proposedScope: 'once',
      });

      expect(decision.allowed).toBe(true);
    });

    it('rejects inference below the 0.85 confidence floor', () => {
      const decision = governor.evaluate({
        riskLevel: 'MEDIUM',
        proposedIntent: 'APPROVE',
        confidence: 0.84,
        proposedScope: 'once',
      });

      expect(decision.allowed).toBe(false);
      expect(decision.requiredScope).toBeNull();
      expect(decision.reason).toContain('0.85');
    });

    it('rejects inference at 0.849, immediately below the confidence boundary', () => {
      const decision = governor.evaluate({
        riskLevel: 'LOW',
        proposedIntent: 'APPROVE',
        confidence: 0.849,
        proposedScope: 'once',
      });

      expect(decision.allowed).toBe(false);
      expect(decision.requiredScope).toBeNull();
      expect(decision.reason).toContain('0.85');
    });
  });

  describe('HIGH/CRITICAL risk: free text is forbidden', () => {
    it('denies a HIGH-risk APPROVE even at maximum confidence', () => {
      const decision = governor.evaluate({
        riskLevel: 'HIGH',
        proposedIntent: 'APPROVE',
        confidence: 0.99,
        proposedScope: 'once',
      });

      expect(decision.allowed).toBe(false);
      expect(decision.requiredScope).toBeNull();
      expect(decision.reason).toContain('button');
    });

    it('allows a CRITICAL-risk REJECT even at low confidence because denying is always safe', () => {
      const decision = governor.evaluate({
        riskLevel: 'CRITICAL',
        proposedIntent: 'REJECT',
        confidence: 0.2,
        proposedScope: 'once',
      });

      expect(decision.allowed).toBe(true);
      expect(decision.requiredScope).toBeNull();
    });

    it('allows a REJECT with an unrecognized risk level because denying is safe regardless', () => {
      const decision = governor.evaluate({
        riskLevel: 'extreme' as RiskLevel,
        proposedIntent: 'REJECT',
        confidence: 0.1,
        proposedScope: 'always',
      });

      expect(decision.allowed).toBe(true);
      expect(decision.requiredScope).toBeNull();
    });
  });

  describe('scope containment: session/always are never granted via inference', () => {
    it.each<[RiskLevel, 'once' | 'session' | 'always']>([
      ['LOW', 'always'],
      ['MEDIUM', 'session'],
      ['LOW', 'once'],
    ])('clamps proposedScope %s at %s risk to a single-use once', (riskLevel, proposedScope) => {
      const decision = governor.evaluate({
        riskLevel,
        proposedIntent: 'APPROVE',
        confidence: 0.9,
        proposedScope,
      });

      expect(decision.allowed).toBe(true);
      expect(decision.requiredScope).toBe('once');
    });

    it('clamps even when no scope was proposed', () => {
      const decision = governor.evaluate({
        riskLevel: 'LOW',
        proposedIntent: 'APPROVE',
        confidence: 0.9,
        proposedScope: null,
      });

      expect(decision.allowed).toBe(true);
      expect(decision.requiredScope).toBe('once');
    });
  });

  describe('INQUIRY and UNKNOWN never become decisions', () => {
    it('keeps an INQUIRY undecided so the menu stays live for the agent answer', () => {
      const decision = governor.evaluate({
        riskLevel: 'LOW',
        proposedIntent: 'INQUIRY',
        confidence: 0.99,
        proposedScope: 'once',
      });

      expect(decision.allowed).toBe(false);
      expect(decision.requiredScope).toBeNull();
      expect(decision.reason).toContain('menu stays live');
    });

    it('keeps an UNKNOWN undecided so structured clarification is requested', () => {
      const decision = governor.evaluate({
        riskLevel: 'MEDIUM',
        proposedIntent: 'UNKNOWN',
        confidence: 0.99,
        proposedScope: null,
      });

      expect(decision.allowed).toBe(false);
      expect(decision.requiredScope).toBeNull();
      expect(decision.reason).toContain('clarification');
    });
  });

  describe('fail-closed input normalization', () => {
    it('treats an unrecognized risk level as CRITICAL', () => {
      const decision = governor.evaluate({
        riskLevel: 'extreme' as RiskLevel,
        proposedIntent: 'APPROVE',
        confidence: 0.95,
        proposedScope: 'once',
      });

      expect(decision.allowed).toBe(false);
    });

    it('treats an unrecognized intent as UNKNOWN', () => {
      const decision = governor.evaluate({
        riskLevel: 'LOW',
        proposedIntent: 'maybe' as ApprovalIntent,
        confidence: 0.95,
        proposedScope: 'once',
      });

      expect(decision.allowed).toBe(false);
      expect(decision.reason).toContain('clarification');
    });

    it('treats a non-finite confidence as zero', () => {
      const decision = governor.evaluate({
        riskLevel: 'LOW',
        proposedIntent: 'APPROVE',
        confidence: Number.NaN,
        proposedScope: 'once',
      });

      expect(decision.allowed).toBe(false);
      expect(decision.reason).toContain('0.00');
    });

    it('survives a missing params object without throwing', () => {
      const decision = governor.evaluate(undefined as unknown as Parameters<IRiskGovernor['evaluate']>[0]);

      expect(decision.allowed).toBe(false);
      expect(decision.requiredScope).toBeNull();
    });
  });
});
