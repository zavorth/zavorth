import {
  DEFAULT_POSTURES,
  RISK_POLICY_ENGINE_VERSION,
  decideAndroidRiskPolicy,
  decideBrowserRiskPolicy,
  decideDesktopAutomationPolicy,
  decideDesktopRiskPolicy,
  matchAndroidRisks,
  matchBrowserHostRisks,
  matchDesktopRisks,
  type RiskPolicyPostureSource,
} from '../../../src/domain/security/RiskPolicyEngine.js';

function postureSource(overrides: Partial<Record<string, string>>): RiskPolicyPostureSource {
  return {
    getPosture: (category) => (overrides[category] as never) || DEFAULT_POSTURES[category],
  };
}

describe('RiskPolicyEngine (unified policy motor)', () => {
  it('exposes the engine version', () => {
    expect(RISK_POLICY_ENGINE_VERSION).toBe('risk-policy-engine/v1');
  });

  describe('decideDesktopRiskPolicy', () => {
    it('blocks terminal windows under the factory posture', () => {
      const decision = decideDesktopRiskPolicy({
        match: matchDesktopRisks(['Windows PowerShell']),
        mutationRequested: false,
      });
      expect(decision).not.toBeNull();
      expect(decision!.action).toBe('deny');
      expect(decision!.allowed).toBe(false);
      expect(decision!.category).toBe('terminal');
    });

    it('requires approval for banking under the factory posture', () => {
      const decision = decideDesktopRiskPolicy({
        match: matchDesktopRisks(['bank payment checkout']),
        mutationRequested: false,
      });
      expect(decision!.action).toBe('deny');
    });

    it('lets banking-or-payment proceed when the operator sets the posture to allowed', () => {
      const decision = decideDesktopRiskPolicy({
        match: matchDesktopRisks(['bank payment checkout']),
        mutationRequested: true,
        postureSource: postureSource({ 'banking-or-payment': 'allowed' }),
      });
      expect(decision!.action).toBe('allow');
      expect(decision!.allowed).toBe(true);
    });

    it('returns null when no risk matched', () => {
      const decision = decideDesktopRiskPolicy({
        match: matchDesktopRisks(['Notepad']),
        mutationRequested: false,
      });
      expect(decision).toBeNull();
    });

    it('never lets agent-originated requests relax password-manager protection', () => {
      const decision = decideDesktopRiskPolicy({
        match: matchDesktopRisks(['Bitwarden vault']),
        mutationRequested: true,
        origin: 'agent',
        postureSource: postureSource({ 'password-manager': 'allowed' }),
      });
      expect(decision!.action).toBe('deny');
      expect(decision!.posture).toBe('blocked');
    });

    it('keeps operator-originated authority over sensitive categories', () => {
      const decision = decideDesktopRiskPolicy({
        match: matchDesktopRisks(['Bitwarden vault']),
        mutationRequested: true,
        origin: 'operator',
        postureSource: postureSource({ 'password-manager': 'approval' }),
      });
      expect(decision!.action).toBe('require_owner_approval');
    });
  });

  describe('decideAndroidRiskPolicy', () => {
    it('blocks banking patterns under the factory posture', () => {
      const decision = decideAndroidRiskPolicy({
        match: matchAndroidRisks(['banco pix pagamento']),
        mutationRequested: false,
      });
      expect(decision!.action).toBe('deny');
      expect(decision!.category).toBe('banking-or-payment');
    });

    it('respects operator approval posture for banking', () => {
      const decision = decideAndroidRiskPolicy({
        match: matchAndroidRisks(['banco pix pagamento']),
        mutationRequested: false,
        postureSource: postureSource({ 'banking-or-payment': 'approval' }),
      });
      expect(decision!.action).toBe('require_owner_approval');
    });

    it('lets the operator allow banking on Android', () => {
      const decision = decideAndroidRiskPolicy({
        match: matchAndroidRisks(['banco pix pagamento']),
        mutationRequested: true,
        postureSource: postureSource({ 'banking-or-payment': 'allowed' }),
      });
      expect(decision!.action).toBe('allow');
    });

    it('returns null for ordinary device evidence', () => {
      const decision = decideAndroidRiskPolicy({
        match: matchAndroidRisks(['App screen open']),
        mutationRequested: false,
      });
      expect(decision).toBeNull();
    });
  });

  describe('decideBrowserRiskPolicy', () => {
    it('denies sensitive hosts under the factory posture', () => {
      const decision = decideBrowserRiskPolicy({
        match: matchBrowserHostRisks('bank.example.com'),
        hostname: 'bank.example.com',
        mutationRequested: true,
      });
      expect(decision.action).toBe('deny');
      expect(decision.posture).toBe('blocked');
    });

    it('requires approval for sensitive hosts when the operator posture is approval', () => {
      const decision = decideBrowserRiskPolicy({
        match: matchBrowserHostRisks('bank.example.com'),
        hostname: 'bank.example.com',
        mutationRequested: true,
        postureSource: postureSource({ 'banking-or-payment': 'approval' }),
      });
      expect(decision.action).toBe('require_owner_approval');
      expect(decision.posture).toBe('approval');
    });

    it('denies sensitive hosts when the operator posture is blocked', () => {
      const decision = decideBrowserRiskPolicy({
        match: matchBrowserHostRisks('bank.example.com'),
        hostname: 'bank.example.com',
        mutationRequested: true,
        postureSource: postureSource({ 'banking-or-payment': 'blocked' }),
      });
      expect(decision.action).toBe('deny');
    });

    it('allows ordinary hosts as read-only', () => {
      const decision = decideBrowserRiskPolicy({
        match: matchBrowserHostRisks('docs.example.com'),
        hostname: 'docs.example.com',
        mutationRequested: false,
      });
      expect(decision.action).toBe('allow_readonly');
      expect(decision.allowed).toBe(true);
    });
  });

  describe('decideDesktopAutomationPolicy', () => {
    it('denies terminal window titles', () => {
      const decision = decideDesktopAutomationPolicy({
        windowTitle: 'windows powershell',
        pressKeyPayload: null,
        mutationRequested: true,
      });
      expect(decision.action).toBe('deny');
      expect(decision.category).toBe('terminal');
    });

    it('denies shell launcher shortcuts', () => {
      const decision = decideDesktopAutomationPolicy({
        windowTitle: 'Notepad',
        pressKeyPayload: 'win+r',
        mutationRequested: true,
      });
      expect(decision.action).toBe('deny');
      expect(decision.category).toBe('shell-launcher');
    });

    it('allows ordinary windows and keys', () => {
      const decision = decideDesktopAutomationPolicy({
        windowTitle: 'Blender',
        pressKeyPayload: '{ENTER}',
        mutationRequested: true,
      });
      expect(decision.action).toBe('allow');
      expect(decision.allowed).toBe(true);
    });
  });
});
