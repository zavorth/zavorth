import crypto from "crypto";
import open from "open";
import { QODER_CONFIG } from "../constants/oauth";
import { getServerCredentials } from "../config/index";
import { startLocalServer } from "../utils/server";
import { spinner as createSpinner } from "../utils/ui";
import { asErrorLike } from '../../../../utils/errorLike.js';
import { logger } from "@/shared/utils/logger";

type JsonRecord = Record<string, unknown>;

function asRecord(value: unknown): JsonRecord {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as JsonRecord) : {};
}

function toStringOrNull(value: unknown): string | null {
  return typeof value === "string" && value.trim().length > 0 ? value : null;
}

/**
 * Qoder OAuth Service
 * Uses Authorization Code flow with Basic Auth
 */
export class QoderService {
  config = QODER_CONFIG;

  /**
   * Build Qoder authorization URL
   */
  buildAuthUrl(redirectUri: string, state: string) {
    if (!this.config.enabled || !this.config.authorizeUrl) {
      throw new Error(
        "Qoder browser OAuth is experimental and disabled by default. Configure QODER_OAUTH_* environment variables or use a Personal Access Token."
      );
    }

    const params = new URLSearchParams({
      loginMethod: this.config.extraParams.loginMethod,
      type: this.config.extraParams.type,
      redirect: redirectUri,
      state: state,
      client_id: this.config.clientId,
    });

    return `${this.config.authorizeUrl}...${params.toString()}`;
  }

  /**
   * Exchange authorization code for tokens
   */
  async exchangeCode(code: string, redirectUri: string): Promise<JsonRecord> {
    if (!this.config.enabled || !this.config.tokenUrl) {
      throw new Error(
        "Qoder browser OAuth is experimental and disabled by default. Configure QODER_OAUTH_* environment variables or use a Personal Access Token."
      );
    }

    const basicAuth = Buffer.from(`${this.config.clientId}:${this.config.clientSecret}`).toString(
      "base64"
    );

    const response = await fetch(this.config.tokenUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        Accept: "application/json",
        Authorization: `Basic ${basicAuth}`,
      },
      body: new URLSearchParams({
        grant_type: "authorization_code",
        code: code,
        redirect_uri: redirectUri,
        client_id: this.config.clientId,
        client_secret: this.config.clientSecret,
      }),
    });

    if (!response.ok) {
      const error = await response.text();
      throw new Error(`Token exchange failed: ${error}`);
    }

    return asRecord(await response.json());
  }

  /**
   * Get user info from Qoder
   */
  async getUserInfo(accessToken: string): Promise<JsonRecord> {
    if (!this.config.enabled || !this.config.userInfoUrl) {
      throw new Error(
        "Qoder browser OAuth is experimental and disabled by default. Configure QODER_OAUTH_* environment variables or use a Personal Access Token."
      );
    }

    const response = await fetch(
      `${this.config.userInfoUrl}...accessToken=${encodeURIComponent(accessToken)}`,
      {
        headers: {
          Accept: "application/json",
        },
      }
    );

    if (!response.ok) {
      const error = await response.text();
      throw new Error(`Failed to get user info: ${error}`);
    }

    const result = asRecord(await response.json());

    if (!result.success) {
      throw new Error("Failed to get user info");
    }

    const data = asRecord(result.data);
    if (Object.keys(data).length === 0) {
      throw new Error("Qoder user info response is missing data");
    }

    return data;
  }

  /**
   * Save Qoder tokens to server
   */
  async saveTokens(tokens: JsonRecord, userInfo: JsonRecord): Promise<JsonRecord> {
    const { server, token, userId } = getServerCredentials();

    const response = await fetch(`${server}/api/cli/providers/qoder`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
        "X-User-Id": userId,
      },
      body: JSON.stringify({
        accessToken: tokens.access_token,
        refreshToken: tokens.refresh_token,
        expiresIn: tokens.expires_in,
        apiKey: userInfo.apiKey,
        email: userInfo.email ?? userInfo.phone,
      }),
    });

    if (!response.ok) {
      const error = asRecord(await response.json());
      throw new Error(toStringOrNull(error.error) ?? "Failed to save tokens");
    }

    return asRecord(await response.json());
  }

  /**
   * Complete Qoder OAuth flow
   */
  async connect(): Promise<boolean> {
    const spinner = createSpinner("Starting Qoder OAuth...").start();

    try {
      spinner.text = "Starting local server...";

      let callbackParams: Record<string, string> | null = null;
      const { port, close } = await startLocalServer((params) => {
        callbackParams = params;
      });

      const redirectUri = `http://localhost:${port}/callback`;
      spinner.succeed(`local server started on port ${port}`);

      const state = crypto.randomBytes(32).toString("base64url");
      const authUrl = this.buildAuthUrl(redirectUri, state);

      logger.info("\nOpening browser for Qoder authentication...");
      logger.info(`If browser doesn't open, visit:\n${authUrl}\n`);

      await open(authUrl);

      spinner.start("Waiting for Qoder authorization...");

      await new Promise<void>((resolve, reject) => {
        const timeout = setTimeout(() => {
          reject(new Error("Authentication timeout (5 minutes)"));
        }, 300000);

        const checkInterval = setInterval(() => {
          if (callbackParams) {
            clearInterval(checkInterval);
            clearTimeout(timeout);
            resolve();
          }
        }, 100);
      });

      close();

      const params = callbackParams;
      if (!params) {
        throw new Error("No OAuth callback received");
      }

      if (params.error) {
        throw new Error(params.error_description || params.error);
      }

      const code = toStringOrNull(params.code);
      if (!code) {
        throw new Error("No authorization code received");
      }

      spinner.start("Exchanging code for tokens...");

      const tokens = await this.exchangeCode(code, redirectUri);
      const accessToken = toStringOrNull(tokens.access_token);
      if (!accessToken) {
        throw new Error("Qoder token response is missing access_token");
      }

      spinner.text = "Fetching user info...";

      const userInfo = await this.getUserInfo(accessToken);

      spinner.text = "Saving tokens to server...";

      await this.saveTokens(tokens, userInfo);

      const displayName = toStringOrNull(userInfo.email) ?? toStringOrNull(userInfo.phone) ?? "unknown";
      spinner.succeed(`Qoder connected successfully! (${displayName})`);
      return true;
    } catch (error: unknown) {
      const err = asErrorLike(error);
      spinner.fail(`Failed: ${err.message}`);
      throw error;
    }
  }
}
