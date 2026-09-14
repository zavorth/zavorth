import open from "open";
import { startLocalServer } from "../utils/server";
import { generatePKCE } from "../utils/pkce";
import { spinner as createSpinner } from "../utils/ui";
import { OAUTH_TIMEOUT } from "../constants/oauth";
import { logger } from "@/shared/utils/logger";

type JsonRecord = Record<string, unknown>;

interface OAuthServiceConfig extends JsonRecord {
  clientId?: string;
  authorizeUrl?: string;
  tokenUrl?: string;
  codeChallengeMethod?: string;
}

function asRecord(value: unknown): JsonRecord {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as JsonRecord) : {};
}

function toStringOrNull(value: unknown): string | null {
  return typeof value === "string" && value.trim().length > 0 ? value.trim() : null;
}

function requireString(value: unknown, field: string): string {
  const parsed = toStringOrNull(value);
  if (!parsed) {
    throw new Error(`OAuth config is missing ${field}`);
  }
  return parsed;
}

/**
 * Generic OAuth Authorization Code Flow with PKCE
 */
export class OAuthService {
  config: OAuthServiceConfig;

  constructor(config: unknown) {
    this.config = asRecord(config) as OAuthServiceConfig;
  }

  /**
   * Build authorization URL
   */
  buildAuthUrl(
    redirectUri: string,
    state: string,
    codeChallenge: string,
    extraParams: Record<string, string> = {}
  ) {
    const params = new URLSearchParams({
      client_id: requireString(this.config.clientId, "clientId"),
      response_type: "code",
      redirect_uri: redirectUri,
      state: state,
      code_challenge: codeChallenge,
      code_challenge_method: requireString(this.config.codeChallengeMethod, "codeChallengeMethod"),
      ...extraParams,
    });

    const authorizeUrl = requireString(this.config.authorizeUrl, "authorizeUrl");
    return `${authorizeUrl}...${params.toString()}`;
  }

  /**
   * Start local server and wait for callback
   */
  async startAuthFlow(authUrl: string | null, providerName: string) {
    const spinner = createSpinner("Starting local server...").start();

    let callbackParams: Record<string, string> | null = null;
    const { port, close } = await startLocalServer((params) => {
      callbackParams = params;
    });

    const redirectUri = `http://localhost:${port}/callback`;
    spinner.succeed(`local server started on port ${port}`);

    return {
      redirectUri,
      port,
      close,
      waitForCallback: async (): Promise<Record<string, string>> => {
        spinner.start(`Waiting for ${providerName} authorization...`);

        await new Promise<void>((resolve, reject) => {
          const timeout = setTimeout(() => {
            reject(new Error("Authentication timeout (5 minutes)"));
          }, OAUTH_TIMEOUT);

          const checkInterval = setInterval(() => {
            if (callbackParams) {
              clearInterval(checkInterval);
              clearTimeout(timeout);
              resolve();
            }
          }, 100);
        });

        spinner.stop();
        close();

        const params = callbackParams;
        if (!params) {
          throw new Error("No OAuth callback received");
        }

        if (params.error) {
          throw new Error(params.error_description || params.error);
        }

        if (!params.code) {
          throw new Error("No authorization code received");
        }

        return params;
      },
    };
  }

  /**
   * Exchange authorization code for tokens
   */
  async exchangeCode(
    code: string,
    redirectUri: string,
    codeVerifier: string,
    contentType = "application/x-www-form-urlencoded"
  ): Promise<JsonRecord> {
    const clientId = requireString(this.config.clientId, "clientId");
    const body =
      contentType === "application/json"
        ? JSON.stringify({
            grant_type: "authorization_code",
            client_id: clientId,
            code: code,
            redirect_uri: redirectUri,
            code_verifier: codeVerifier,
          })
        : new URLSearchParams({
            grant_type: "authorization_code",
            client_id: clientId,
            code: code,
            redirect_uri: redirectUri,
            code_verifier: codeVerifier,
          });

    const response = await fetch(requireString(this.config.tokenUrl, "tokenUrl"), {
      method: "POST",
      headers: {
        "Content-Type": contentType,
        Accept: "application/json",
      },
      body: body,
    });

    if (!response.ok) {
      const error = await response.text();
      throw new Error(`Token exchange failed: ${error}`);
    }

    return asRecord(await response.json());
  }

  /**
   * Complete OAuth flow
   */
  async authenticate(
    providerName: string,
    buildAuthUrlFn: (redirectUri: string, state: string, codeChallenge: string) => string
  ) {
    const { codeVerifier, codeChallenge, state } = generatePKCE();
    const { redirectUri, waitForCallback } = await this.startAuthFlow(null, providerName);
    const resolvedAuthUrl = buildAuthUrlFn(redirectUri, state, codeChallenge);

    logger.info(`\nOpening browser for ${providerName} authentication...`);
    logger.info(`If browser doesn't open, visit:\n${resolvedAuthUrl}\n`);

    await open(resolvedAuthUrl);

    const callbackParams = await waitForCallback();

    if (callbackParams.state !== state) {
      throw new Error("Invalid state parameter");
    }

    return {
      code: callbackParams.code,
      state: callbackParams.state,
      codeVerifier,
      redirectUri,
    };
  }
}
