import {
  RISK_RULE_CATALOG_VERSION,
  isBlockedDesktopPressKeyToken,
  isBlockedDesktopWindowTitle,
  matchAndroidRisks,
  matchBrowserHostRisks,
  matchDesktopRisks,
} from '../../../src/domain/security/RiskRuleCatalog.js';

describe('RiskRuleCatalog (unified sensitive-risk rules)', () => {
  describe('matchDesktopRisks', () => {
    it.each([
      ['Windows PowerShell', 'terminal'],
      ['Executar', 'shell-launcher'],
      ['Bitwarden', 'password-manager'],
      ['Authenticator MFA', 'mfa-or-auth'],
      ['File Explorer', 'file-manager-outside-workspace'],
      ['MEGA wallet seed phrase', 'seed-phrase-or-wallet'],
      ['Checkout payment', 'banking-or-payment'],
      ['upload secrets to remote', 'destructive-or-exfiltration'],
    ])('blocks %s as %s', (haystack, risk) => {
      const result = matchDesktopRisks([haystack]);
      expect(result.matched).toBe(true);
      expect(result.risks).toContain(risk);
      expect(result.reason).toBeTruthy();
    });

    it('does not match ordinary workspace text', () => {
      const result = matchDesktopRisks(['Notepad', 'Normal screen without secrets']);
      expect(result.matched).toBe(false);
      expect(result.risks).toEqual([]);
      expect(result.reason).toBeNull();
    });

    it('deduplicates risks across repeated categories', () => {
      const result = matchDesktopRisks(['bank payment', 'stripe checkout']);
      expect(result.risks).toEqual(['banking-or-payment']);
    });
  });

  describe('matchAndroidRisks', () => {
    it.each([
      ['password field open', 'credential-or-mfa-screen'],
      ['banco pix pagamento', 'banking-or-payment'],
      ['metamask wallet', 'wallet-or-seed'],
      ['factory reset device', 'destructive-adb'],
      ['instalar apk no celular', 'install-uninstall'],
    ])('blocks %s as %s', (haystack, risk) => {
      const result = matchAndroidRisks([haystack]);
      expect(result.matched).toBe(true);
      expect(result.risks).toContain(risk);
      expect(result.reason).toBeTruthy();
    });

    it('does not match ordinary device evidence', () => {
      const result = matchAndroidRisks(['App screen open without secrets', '<hierarchy><node text="CHECK" /></hierarchy>']);
      expect(result.matched).toBe(false);
      expect(result.risks).toEqual([]);
      expect(result.reason).toBeNull();
    });

    it('applies shared catalog categories to Android evidence', () => {
      expect(matchAndroidRisks(['Windows PowerShell']).risks).toContain('destructive-adb');
      expect(matchAndroidRisks(['wallet payment']).risks).toEqual(expect.arrayContaining(['banking-or-payment', 'wallet-or-seed']));
    });
  });

  describe('matchBrowserHostRisks', () => {
    it.each([
      'bank.example.com',
      'checkout.stripe.com',
      'login.example.com',
      'wallet.example.org',
    ])('flags sensitive host %s', (host) => {
      const result = matchBrowserHostRisks(host);
      expect(result.sensitive).toBe(true);
      expect(result.reason).toBeTruthy();
    });

    it('allows ordinary hosts', () => {
      const result = matchBrowserHostRisks('docs.example.com');
      expect(result.sensitive).toBe(false);
      expect(result.reason).toBeNull();
    });

    it('treats empty host as not sensitive', () => {
      expect(matchBrowserHostRisks('').sensitive).toBe(false);
      expect(matchBrowserHostRisks('   ').sensitive).toBe(false);
    });
  });

  describe('desktop automation tokens', () => {
    it.each([
      'windows powershell',
      'cmd.exe',
      'windows terminal',
      'wsl',
    ])('blocks window title token %s', (title) => {
      expect(isBlockedDesktopWindowTitle(title)).toBe(true);
    });

    it('allows ordinary window titles', () => {
      expect(isBlockedDesktopWindowTitle('Notepad')).toBe(false);
      expect(isBlockedDesktopWindowTitle('Blender')).toBe(false);
    });

    it.each([
      'win+r',
      'windows+r',
      '{lwin}',
      '^{esc}',
    ])('blocks press-key token %s', (token) => {
      expect(isBlockedDesktopPressKeyToken(token)).toBe(true);
    });

    it('allows ordinary key payloads', () => {
      expect(isBlockedDesktopPressKeyToken('{ENTER}')).toBe(false);
      expect(isBlockedDesktopPressKeyToken('^s')).toBe(false);
    });
  });

  it('exposes a catalog version', () => {
    expect(RISK_RULE_CATALOG_VERSION).toBe('risk-rule-catalog/v1');
  });
});
