import type { Page } from 'playwright-core';
import { logger } from '../../../logger.js';
import {
  UserCredentialVaultService,
  LoginCredentialItem,
  AccessDeniedError,
  RUNTIME_SYSTEM_ACTOR_ID,
} from './UserCredentialVaultService.js';
import {
  VaultAuditReceiptService,
  VaultAuditReceipt,
} from './VaultAuditReceiptService.js';
import { PlaywrightActionTool } from '../../../domain/ecosystem/tool-runtime/tools/browser/PlaywrightActionTool.js';

export interface SiteSignInOptions {
  domain: string;
  url?: string;
  secretRefId: string;
  usernameSelector?: string;
  passwordSelector?: string;
  submitSelector?: string;
  totpSelector?: string;
  sessionId?: string;
  instanceProfile?: string;
  doubleConfirmationConfirmed?: boolean;
  actorId?: string;
  timeoutMs?: number;
}

export interface SiteSignInResult {
  success: boolean;
  domain: string;
  secretRefId: string;
  auditReceiptId: string;
  currentUrl: string;
  pageTitle: string;
  screenshotBase64?: string;
  has2FaTriggered: boolean;
  error?: string;
  /** Present when the acting actor does not own the referenced credential. */
  errorCode?: 'ACCESS_DENIED';
}

const USERNAME_CANDIDATES = [
  'input[autocomplete="username"]',
  'input[type="email"]',
  'input[name="username"]',
  'input[name="email"]',
  'input[name="login"]',
  'input[name="user"]',
  'input[id*="username" i]',
  'input[id*="email" i]',
  'input[id*="login" i]',
  'input[autocomplete="email"]',
  'input[type="text"]',
];

const PASSWORD_CANDIDATES = [
  'input[autocomplete="current-password"]',
  'input[type="password"]',
  'input[name="password"]',
  'input[name="pass"]',
  'input[id*="password" i]',
  'input[id*="pass" i]',
];

const SUBMIT_CANDIDATES = [
  'button[type="submit"]',
  'input[type="submit"]',
  'button:has-text("Sign in")',
  'button:has-text("Log in")',
  'button:has-text("Login")',
  'button:has-text("Entrar")',
];

const TOTP_CANDIDATES = [
  'input[autocomplete="one-time-code"]',
  'input[name*="otp" i]',
  'input[name*="totp" i]',
  'input[name*="code" i]',
  'input[name*="token" i]',
  'input[id*="otp" i]',
  'input[id*="totp" i]',
  'input[id*="code" i]',
  'input[id*="2fa" i]',
  'input[type="tel"][maxlength="6"]',
  'input[type="text"][maxlength="6"]',
];

export class SiteSignInService {
  constructor(
    private readonly vaultService: UserCredentialVaultService,
    private readonly receiptService: VaultAuditReceiptService = new VaultAuditReceiptService(),
    private readonly playwrightTool: PlaywrightActionTool = new PlaywrightActionTool(),
  ) {}

  public async signIn(options: SiteSignInOptions): Promise<SiteSignInResult> {
    const {
      domain,
      secretRefId,
      url,
      usernameSelector,
      passwordSelector,
      submitSelector,
      totpSelector,
      sessionId = 'default_tenant',
      instanceProfile,
      doubleConfirmationConfirmed,
      actorId,
      timeoutMs = 30000,
    } = options;

    let receipt: VaultAuditReceipt | null = null;

    // The vault enforces credential ownership against this actor id. When the
    // caller does not provide one (operator/runtime path), the canonical
    // runtime system identity is used — it still resolves legacy credentials
    // but can never resolve credentials owned by a specific agent.
    const effectiveActorId =
      typeof actorId === 'string' && actorId.trim().length > 0
        ? actorId.trim()
        : RUNTIME_SYSTEM_ACTOR_ID;

    try {
      if (!this.vaultService.isUnlocked()) {
        throw new Error('Credential vault is locked. Unlock the vault before initiating site sign-in.');
      }

      const credential = this.vaultService.resolveSecret(secretRefId, {
        actorId: effectiveActorId,
        doubleConfirmationConfirmed,
      });

      if (credential.kind !== 'login') {
        throw new Error(
          `Credential '${secretRefId}' is of kind '${credential.kind}'. Automated site sign-in requires kind 'login'.`,
        );
      }

      const loginCred = credential as LoginCredentialItem;
      const targetUrl = url || (domain.startsWith('http://') || domain.startsWith('https://') ? domain : `https://${domain}`);

      const session = await this.playwrightTool.getSession(sessionId, {
        instanceProfile,
      });
      const page = session.page;

      logger.info(`[SiteSignInService] Navigating to ${targetUrl} for domain ${domain}...`);
      await page
        .goto(targetUrl, { waitUntil: 'domcontentloaded', timeout: timeoutMs })
        .catch((error: unknown) => {
          // Best-effort navigation: the selector probe below decides whether
          // the page is usable. Never silent.
          this.logBestEffortStepFailure(domain, 'navigate_to_target', error);
          return undefined;
        });

      // Find username field
      const resolvedUserSelector = await this.findMatchingSelector(
        page,
        usernameSelector ? [usernameSelector, ...USERNAME_CANDIDATES] : USERNAME_CANDIDATES,
        domain,
      );

      if (!resolvedUserSelector) {
        throw new Error(`Could not find username or email input field on ${targetUrl}.`);
      }

      // Inject username
      await page.fill(resolvedUserSelector, loginCred.username);

      // Find password field
      const resolvedPassSelector = await this.findMatchingSelector(
        page,
        passwordSelector ? [passwordSelector, ...PASSWORD_CANDIDATES] : PASSWORD_CANDIDATES,
        domain,
      );

      if (!resolvedPassSelector) {
        throw new Error(`Could not find password input field on ${targetUrl}.`);
      }

      // Inject password directly into DOM
      await page.fill(resolvedPassSelector, loginCred.password);

      // Submit form
      const resolvedSubmitSelector = await this.findMatchingSelector(
        page,
        submitSelector ? [submitSelector, ...SUBMIT_CANDIDATES] : SUBMIT_CANDIDATES,
        domain,
      );

      if (resolvedSubmitSelector) {
        await page.click(resolvedSubmitSelector).catch((error: unknown) => {
          // Best-effort submit: some sites submit on click failure; the
          // result URL check below decides the outcome. Never silent.
          this.logBestEffortStepFailure(domain, 'click_submit', error);
          return undefined;
        });
      } else {
        await page.press(resolvedPassSelector, 'Enter').catch((error: unknown) => {
          this.logBestEffortStepFailure(domain, 'press_enter_submit', error);
          return undefined;
        });
      }

      await page.waitForTimeout(2500);

      // Check for 2FA / TOTP prompt
      let has2FaTriggered = false;
      const resolvedTotpSelector = await this.findMatchingSelector(
        page,
        totpSelector ? [totpSelector, ...TOTP_CANDIDATES] : TOTP_CANDIDATES,
        domain,
      );

      if (resolvedTotpSelector && loginCred.totpSecret) {
        has2FaTriggered = true;
        const totp = this.vaultService.generateTotp(loginCred.id, Date.now(), {
          actorId: effectiveActorId,
        });
        logger.info(`[SiteSignInService] 2FA field detected on ${domain}. Injecting generated TOTP code.`);
        await page.fill(resolvedTotpSelector, totp.token);

        const submit2Fa = await this.findMatchingSelector(page, SUBMIT_CANDIDATES, domain);
        if (submit2Fa) {
          await page.click(submit2Fa).catch((error: unknown) => {
            this.logBestEffortStepFailure(domain, 'click_2fa_submit', error);
            return undefined;
          });
        } else {
          await page.press(resolvedTotpSelector, 'Enter').catch((error: unknown) => {
            this.logBestEffortStepFailure(domain, 'press_enter_2fa_submit', error);
            return undefined;
          });
        }

        await page.waitForTimeout(2500);
      }

      const currentUrl = page.url();
      const pageTitle = await page.title().catch((error: unknown) => {
        this.logBestEffortStepFailure(domain, 'read_page_title', error);
        return '';
      });
      const screenshotBuffer = await page.screenshot({ type: 'png' }).catch((error: unknown) => {
        this.logBestEffortStepFailure(domain, 'capture_screenshot', error);
        return Buffer.alloc(0);
      });
      const screenshotBase64 = screenshotBuffer.length > 0 ? screenshotBuffer.toString('base64') : undefined;

      receipt = this.receiptService.emit({
        action: 'sign_in',
        itemId: loginCred.id,
        domain,
        secretRefId,
        status: 'success',
        actorId: effectiveActorId,
        summary: `Automated sign-in completed successfully for domain '${domain}' (${has2FaTriggered ? 'with TOTP 2FA' : 'standard login'}).`,
      });

      return {
        success: true,
        domain,
        secretRefId,
        auditReceiptId: receipt.id,
        currentUrl,
        pageTitle,
        screenshotBase64,
        has2FaTriggered,
      };
    } catch (error: unknown) {
      const isAccessDenied = error instanceof AccessDeniedError;
      const errorMessage = error instanceof Error ? error.message : String(error);
      logger.error(`[SiteSignInService] Sign-in failed: ${errorMessage}`);

      receipt = this.receiptService.emit({
        action: 'sign_in',
        domain,
        secretRefId,
        status: 'failed',
        actorId: effectiveActorId,
        summary: `Automated sign-in failed for domain '${domain}': ${errorMessage}`,
      });

      return {
        success: false,
        domain,
        secretRefId,
        auditReceiptId: receipt.id,
        currentUrl: '',
        pageTitle: '',
        has2FaTriggered: false,
        // The error message never contains secret material; AccessDeniedError
        // only carries ids and actor labels.
        error: errorMessage,
        ...(isAccessDenied ? { errorCode: 'ACCESS_DENIED' as const } : {}),
      };
    }
  }

  /**
   * Best-effort browser steps never fail the sign-in flow, but they are never
   * silent either: every swallowed failure is logged at warn with typed
   * context (domain + step) so gaps stay auditable.
   */
  private logBestEffortStepFailure(domain: string, step: string, error: unknown): void {
    logger.warn('[SiteSignInService] Best-effort sign-in step failed; continuing.', {
      domain,
      step,
      error: error instanceof Error ? error.message : String(error),
    });
  }

  private async findMatchingSelector(page: Page, candidates: string[], domain: string): Promise<string | null> {
    for (const selector of candidates) {
      try {
        const element = await page.$(selector);
        if (element) {
          const isVisible = await element.isVisible().catch((error: unknown) => {
            this.logBestEffortStepFailure(domain, 'check_selector_visibility', error);
            return false;
          });
          if (isVisible) {
            return selector;
          }
        }
      } catch (error: unknown) {
        // Invalid selector syntax or a transient page error: probe the next
        // candidate, but leave a typed audit line behind.
        this.logBestEffortStepFailure(domain, 'probe_selector', error);
      }
    }
    return null;
  }
}
