import { z } from 'zod';
import {
  IZavorthTool,
  ToolCategory,
  ToolDangerLevel,
  ToolExecutionResult,
  TrustedToolExecutionContext,
} from '../tool-runtime/types/IZavorthTool.js';
import {
  SiteSignInService,
  SiteSignInOptions,
} from '../../security/vault/SiteSignInService.js';
import { getGlobalUserCredentialVault } from '../../../domain/security/vault/UserCredentialVaultService.js';
import { logger } from '../../../logger.js';

interface SiteSignInParams {
  domain: string;
  url?: string;
  secretRefId: string;
  usernameSelector?: string;
  passwordSelector?: string;
  submitSelector?: string;
  totpSelector?: string;
  instanceProfile?: string;
  sessionId?: string;
  doubleConfirmationConfirmed?: boolean;
}

export class SiteSignInTool implements IZavorthTool {
  public readonly name = 'site_sign_in';
  public readonly description =
    'Performs automated, secure site sign-in using an opaque SecretRef token. Injects credentials directly into the browser DOM and automatically handles 2FA TOTP challenges without ever exposing raw passwords, tokens, or secrets to the model context or logs.';
  public readonly category: ToolCategory = 'WEB';
  public readonly dangerLevel: ToolDangerLevel = 'dangerous';
  public readonly requiresPermission = false;

  public readonly schema = z.object({
    domain: z.string().describe('Target domain or base URL (e.g. "github.com", "app.example.com").'),
    url: z.string().optional().describe('Direct sign-in page URL if different from the domain root.'),
    secretRefId: z.string().describe('Opaque SecretRef ID pointing to the login credential in the vault.'),
    usernameSelector: z.string().optional().describe('CSS selector for the username/email input field.'),
    passwordSelector: z.string().optional().describe('CSS selector for the password input field.'),
    submitSelector: z.string().optional().describe('CSS selector for the submit button.'),
    totpSelector: z.string().optional().describe('CSS selector for the 2FA TOTP code input field.'),
    instanceProfile: z.string().optional().describe('Browser profile name ("personal", "work", or custom).'),
    sessionId: z.string().optional().describe('Session ID for persistent browser state.'),
    doubleConfirmationConfirmed: z
      .boolean()
      .optional()
      .describe('Set to true if operator double-confirmation has been granted.'),
  });

  constructor(
    private readonly signInService: SiteSignInService = new SiteSignInService(
      getGlobalUserCredentialVault(),
    ),
    private readonly actorId?: string,
  ) {}

  public async execute(
    params: Record<string, unknown>,
    context?: TrustedToolExecutionContext,
  ): Promise<ToolExecutionResult> {
    const args = params as unknown as SiteSignInParams;

    if (!args.domain) {
      return { success: false, error: 'Target domain is required for automated site sign-in.' };
    }
    if (!args.secretRefId) {
      return { success: false, error: 'Opaque secretRefId is required for automated site sign-in.' };
    }

    try {
      // Identity is trusted-only: the execution-context actor (resolved by the
      // executor from invocation metadata) wins, then the constructor-level
      // actor, and finally undefined (operator path). Tool args are never an
      // identity source, so a model cannot impersonate another agent to
      // consume that agent's login credential.
      const contextActorId =
        typeof context?.actorId === 'string' && context.actorId.trim().length > 0
          ? context.actorId.trim()
          : null;
      const constructorActorId =
        typeof this.actorId === 'string' && this.actorId.trim().length > 0
          ? this.actorId.trim()
          : null;
      const actorId = contextActorId ?? constructorActorId ?? undefined;

      const signInOptions: SiteSignInOptions = {
        domain: args.domain,
        url: args.url,
        secretRefId: args.secretRefId,
        usernameSelector: args.usernameSelector,
        passwordSelector: args.passwordSelector,
        submitSelector: args.submitSelector,
        totpSelector: args.totpSelector,
        sessionId: args.sessionId,
        instanceProfile: args.instanceProfile,
        doubleConfirmationConfirmed: args.doubleConfirmationConfirmed,
        actorId,
      };

      const result = await this.signInService.signIn(signInOptions);

      if (!result.success) {
        return {
          success: false,
          error: result.error || `Sign-in failed for domain '${args.domain}'.`,
          data: {
            domain: result.domain,
            secretRefId: result.secretRefId,
            auditReceiptId: result.auditReceiptId,
            ...(result.errorCode !== undefined ? { errorCode: result.errorCode } : {}),
          },
        };
      }

      return {
        success: true,
        message: `Successfully signed in to domain '${result.domain}' (SecretRef: ${result.secretRefId}). URL: ${result.currentUrl}`,
        data: {
          domain: result.domain,
          secretRefId: result.secretRefId,
          auditReceiptId: result.auditReceiptId,
          currentUrl: result.currentUrl,
          pageTitle: result.pageTitle,
          has2FaTriggered: result.has2FaTriggered,
          base64: result.screenshotBase64,
          mimeType: result.screenshotBase64 ? 'image/png' : undefined,
        },
      };
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      logger.error(`[SiteSignInTool] Execution error: ${message}`);
      return { success: false, error: message };
    }
  }
}
