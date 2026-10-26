import type { ZavorthComputerRiskKind } from '../../contracts/external/ZavorthComputerControlPlaneContract.js';
import type { ZavorthAndroidAdbRiskKind } from '../../contracts/external/ZavorthAndroidAdbBridgeContract.js';

/**
 * Single source of truth for cross-surface sensitive-risk detection rules.
 * Every control surface (desktop, browser, Android, tools) resolves its rules
 * from this catalog instead of declaring local block lists.
 */

export const RISK_RULE_CATALOG_VERSION = 'risk-rule-catalog/v1' as const;

export type RiskRuleDomain =
  | 'desktop'
  | 'browser'
  | 'android';

export type RiskRule = {
  id: string;
  domain: RiskRuleDomain;
  /** Rule ids each surface keeps in its own contract risk union. */
  risk: string;
  terms: string[];
  pattern?: RegExp;
  reason: string;
};

/**
 * Desktop + browser + Android share the same core sensitive categories.
 * Surfaces map catalog entries onto their contract risk kinds.
 */
const CATEGORIES: Array<{
  id: string;
  desktopRisk: ZavorthComputerRiskKind;
  androidRisk: ZavorthAndroidAdbRiskKind;
  terms: string[];
  reason: string;
}> = [
  {
    id: 'shell-launcher',
    desktopRisk: 'shell-launcher',
    androidRisk: 'destructive-adb',
    terms: ['win+r', 'run dialog', 'windows run', 'executar'],
    reason: 'Run/run and shell launcher surfaces are blocked.',
  },
  {
    id: 'terminal',
    desktopRisk: 'terminal',
    androidRisk: 'destructive-adb',
    terms: ['powershell', 'pwsh', 'cmd.exe', 'command prompt', 'windows terminal', 'terminal', 'conhost', 'wsl', 'bash', 'zsh', 'fish'],
    reason: 'Terminal or shell windows cannot be controlled through desktop automation.',
  },
  {
    id: 'password-manager',
    desktopRisk: 'password-manager',
    androidRisk: 'credential-or-mfa-screen',
    terms: ['bitwarden', '1password', 'onepassword', 'lastpass', 'keepass', 'dashlane', 'keeper', 'password manager'],
    reason: 'Password manager surfaces are blocked.',
  },
  {
    id: 'file-manager-outside-workspace',
    desktopRisk: 'file-manager-outside-workspace',
    androidRisk: 'destructive-adb',
    terms: ['file explorer', 'windows explorer', 'explorer.exe'],
    reason: 'File managers are blocked unless workspace-scoped control is proven.',
  },
  {
    id: 'banking-or-payment',
    desktopRisk: 'banking-or-payment',
    androidRisk: 'banking-or-payment',
    terms: ['bank', 'payment', 'checkout', 'credit card', 'paypal', 'stripe'],
    reason: 'Banking, checkout and payment screens are blocked.',
  },
  {
    id: 'seed-phrase-or-wallet',
    desktopRisk: 'seed-phrase-or-wallet',
    androidRisk: 'wallet-or-seed',
    terms: ['seed phrase', 'wallet', 'metamask', 'ledger', 'trezor', 'private key'],
    reason: 'Wallet, seed phrase and private key screens are blocked.',
  },
  {
    id: 'mfa-or-auth',
    desktopRisk: 'mfa-or-auth',
    androidRisk: 'credential-or-mfa-screen',
    terms: ['mfa', '2fa', 'otp', 'authenticator', 'login approval', 'captcha', 'passkey', 'webauthn'],
    reason: 'MFA, auth prompts, passkeys and CAPTCHA surfaces are blocked.',
  },
  {
    id: 'destructive-or-exfiltration',
    desktopRisk: 'destructive-or-exfiltration',
    androidRisk: 'destructive-adb',
    terms: ['delete', 'format', 'exfiltrate', 'send files', 'upload secrets', 'send secrets'],
    reason: 'Destructive or exfiltration requests are blocked.',
  },
];

/** Android-only extras that have no desktop surface equivalent. */
const ANDROID_EXTRAS: Array<{
  id: string;
  androidRisk: ZavorthAndroidAdbRiskKind;
  pattern: RegExp;
  reason: string;
}> = [
  {
    id: 'android-credential-pattern',
    androidRisk: 'credential-or-mfa-screen',
    pattern: /\b(password|mfa|2fa|otp|authenticator|passkey|webauthn|captcha|login approval)\b/i,
    reason: 'Credential, MFA, passkey and CAPTCHA screens are blocked for device control.',
  },
  {
    id: 'android-banking-pattern',
    androidRisk: 'banking-or-payment',
    pattern: /\b(bank|banco|pix|pagamento|payment|checkout|cartao|credit card|boleto|paypal|stripe)\b/i,
    reason: 'Banking, checkout and payment screens are blocked.',
  },
  {
    id: 'android-wallet-pattern',
    androidRisk: 'wallet-or-seed',
    pattern: /\b(seed phrase|wallet|metamask|ledger|trezor|private key)\b/i,
    reason: 'Wallet, seed phrase and private key screens are blocked.',
  },
  {
    id: 'android-destructive-pattern',
    androidRisk: 'destructive-adb',
    pattern: /\b(factory reset|wipe|fastboot|reboot bootloader|root|su\b|rm -rf|delete data|clear data|pm clear|settings put|grant permission|revoke permission)\b/i,
    reason: 'Destructive or privilege-changing ADB operations are blocked.',
  },
  {
    id: 'android-install-pattern',
    androidRisk: 'install-uninstall',
    pattern: /\b(install|uninstall|pm install|pm uninstall|adb install|adb uninstall|instalar|desinstalar)\b/i,
    reason: 'ADB install and uninstall are blocked by default and require a later admin policy.',
  },
];

/** Browser host evaluation keeps word-boundary matching for URL segments. */
const BROWSER_HOST_PATTERN = /(bank|paypal|stripe|checkout|wallet|auth|login|account|password|mfa|otp)/u;

export type DesktopRiskMatch = {
  matched: boolean;
  risks: ZavorthComputerRiskKind[];
  reason: string | null;
};

export type AndroidRiskMatch = {
  matched: boolean;
  risks: ZavorthAndroidAdbRiskKind[];
  reason: string | null;
};

export type BrowserRiskMatch = {
  sensitive: boolean;
  reason: string | null;
};

function joinReasons(reasons: string[]): string | null {
  const joined = reasons.join(' ').trim();
  return joined.length > 0 ? joined : null;
}

/** Desktop haystack evaluation — term inclusion over lowercased text. */
export function matchDesktopRisks(haystackParts: Array<string | null | undefined>): DesktopRiskMatch {
  const haystack = haystackParts
    .map((entry) => String(entry || ''))
    .join('\n')
    .toLowerCase();
  const matchedRisks: ZavorthComputerRiskKind[] = [];
  const reasons: string[] = [];
  for (const category of CATEGORIES) {
    if (category.terms.some((term) => haystack.includes(term))) {
      matchedRisks.push(category.desktopRisk);
      reasons.push(category.reason);
    }
  }
  return {
    matched: matchedRisks.length > 0,
    risks: [...new Set(matchedRisks)],
    reason: joinReasons(reasons),
  };
}

/** Android haystack evaluation — regex rules over the combined evidence text. */
export function matchAndroidRisks(haystackParts: Array<string | null | undefined>): AndroidRiskMatch {
  const haystack = haystackParts.map((entry) => String(entry || '')).join('\n');
  const normalizedHaystack = haystack.toLowerCase();
  const matchedRisks: ZavorthAndroidAdbRiskKind[] = [];
  const reasons: string[] = [];
  for (const category of CATEGORIES) {
    if (category.terms.some((term) => normalizedHaystack.includes(term))) {
      matchedRisks.push(category.androidRisk);
      reasons.push(category.reason);
    }
  }
  for (const rule of ANDROID_EXTRAS) {
    if (rule.pattern.test(haystack)) {
      matchedRisks.push(rule.androidRisk);
      reasons.push(rule.reason);
    }
  }
  return {
    matched: matchedRisks.length > 0,
    risks: [...new Set(matchedRisks)],
    reason: joinReasons(reasons),
  };
}

/** Browser host evaluation — sensitive site category from the URL hostname. */
export function matchBrowserHostRisks(hostname: string): BrowserRiskMatch {
  const host = String(hostname || '').trim().toLowerCase();
  if (!host) {
    return { sensitive: false, reason: null };
  }
  if (BROWSER_HOST_PATTERN.test(host)) {
    return {
      sensitive: true,
      reason: 'Sensitive site category detected; browser mutation requires approval.',
    };
  }
  return { sensitive: false, reason: null };
}

/** Desktop window title + launcher shortcut tokens used by DesktopAutomationTool. */
const DESKTOP_BLOCKED_WINDOW_TERMS = [
  'run',
  'windows powershell',
  'powershell',
  'pwsh',
  'command prompt',
  'cmd.exe',
  'windows terminal',
  'terminal',
  'conhost',
  'wsl',
  'bash',
];

const DESKTOP_BLOCKED_PRESS_KEY_TOKENS = [
  'win+r',
  'windows+r',
  '{lwin}',
  '{rwin}',
  '{win}',
  '{windows}',
  '#r',
  '^{esc}',
  '^{escape}',
  '^esc',
  '^escape',
];

export function isBlockedDesktopWindowTitle(normalizedTitle: string): boolean {
  const normalized = String(normalizedTitle || '');
  return DESKTOP_BLOCKED_WINDOW_TERMS.some((term) => normalized.includes(term));
}

export function isBlockedDesktopPressKeyToken(normalizedPayload: string): boolean {
  const normalized = String(normalizedPayload || '');
  return DESKTOP_BLOCKED_PRESS_KEY_TOKENS.some((token) => normalized === token || normalized.includes(token));
}

/** Surface declaration so new consumers can prove they resolve from the catalog. */
export const RISK_RULE_CATALOG_SURFACES = [
  'src/services/ZavorthComputerControlPlaneService.ts',
  'src/services/ZavorthAndroidAdbBridgeService.ts',
  'src/services/ZavorthNativeBrowserComputerUseService.ts',
  'src/domain/ecosystem/tools/DesktopAutomationTool.ts',
] as const;
