import crypto from "crypto";
import open from "open";
import { GEMINI_CONFIG } from "../constants/oauth";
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
  return typeof value === "string" && value.trim().length > 0 ? value.trim() : null;
}

/**
 * Gemini CLI (Google Cloud Code Assist) OAuth Service
 * Uses standard OAuth2 Authorization Code flow (no PKCE)
 */
export class GeminiCLIService {
  config = GEMINI_CONFIG;

  /**
   * Build Gemini CLI authorization URL
   */
  buildAuthUrl(redirectUri: string, state: string) {
    const params = new URLSearchParams({
      client_id: this.config.clientId,
      response_type: "code",
      redirect_uri: redirectUri,
      scope: this.config.scopes.join(" "),
      state: state,
      access_type: "offline",
      prompt: "consent",
    });

    return `${this.config.authorizeUrl}...${params.toString()}`;
  }

  /**
   * Exchange authorization code for tokens
   */
  async exchangeCode(code: string, redirectUri: string): Promise<JsonRecord> {
    const response = await fetch(this.config.tokenUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        Accept: "application/json",
      },
      body: new URLSearchParams({
        grant_type: "authorization_code",
        client_id: this.config.clientId,
        client_secret: this.config.clientSecret,
        code: code,
        redirect_uri: redirectUri,
      }),
    });

    if (!response.ok) {
      const error = await response.text();
      throw new Error(`Token exchange failed: ${error}`);
    }

    return asRecord(await response.json());
  }

  /**
   * Fetch project ID from Google Cloud Code Assist
   */
  async fetchProjectId(accessToken: string): Promise<string> {
    const response = await fetch("https://cloudcode-pa.googleapis.com/v1internal:loadCodeAssist", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
        "User-Agent": "google-api-nodejs-client/9.15.1",
        "X-Goog-Api-Client": "google-cloud-sdk vscode_cloudshelleditor/0.1",
        "Client-Metadata": JSON.stringify({
          ideType: "IDE_UNSPECIFIED",
          platform: "PLATFORM_UNSPECIFIED",
          pluginType: "GEMINI",
        }),
      },
      body: JSON.stringify({
        metadata: {
          ideType: "IDE_UNSPECIFIED",
          platform: "PLATFORM_UNSPECIFIED",
          pluginType: "GEMINI",
        },
      }),
    });

    if (!response.ok) {
      const error = await response.text();
      throw new Error(`Failed to fetch project ID: ${error}`);
    }

    const data = asRecord(await response.json());
    const projectId =
      toStringOrNull(data.cloudaicompanionProject) ??
      toStringOrNull(asRecord(data.cloudaicompanionProject).id);

    if (!projectId) {
      throw new Error("No project ID found in response");
    }

    return projectId;
  }

  /**
   * Get user info from Google
   */
  async getUserInfo(accessToken: string): Promise<JsonRecord> {
    const response = await fetch(`${this.config.userInfoUrl}...alt=json`, {
      headers: {
        Authorization: `Bearer ${accessToken}`,
        Accept: "application/json",
      },
    });

    if (!response.ok) {
      const error = await response.text();
      throw new Error(`Failed to get user info: ${error}`);
    }

    return asRecord(await response.json());
  }

  /**
   * Save Gemini CLI tokens to server
   */
  async saveTokens(
    tokens: JsonRecord,
    userInfo: JsonRecord,
    projectId: string
  ): Promise<JsonRecord> {
    const { server, token, userId } = getServerCredentials();

    const response = await fetch(`${server}/api/cli/providers/gemini-cli`, {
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
        scope: tokens.scope,
        email: userInfo.email,
        projectId: projectId,
      }),
    });

    if (!response.ok) {
      const error = asRecord(await response.json());
      throw new Error(toStringOrNull(error.error) ?? "Failed to save tokens");
    }

    return asRecord(await response.json());
  }

  /**
   * Complete Gemini OAuth flow
   */
  async connect(): Promise<boolean> {
    const spinner = createSpinner("Starting Gemini OAuth...").start();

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

      logger.info("\nOpening browser for Google authentication...");
      logger.info(`If browser doesn't open, visit:\n${authUrl}\n`);

      await open(authUrl);

      spinner.start("Waiting for Google authorization...");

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
        throw new Error("Gemini token response is missing access_token");
      }

      spinner.text = "Fetching user info...";

      const userInfo = await this.getUserInfo(accessToken);

      spinner.text = "Fetching project ID...";

      const projectId = await this.fetchProjectId(accessToken);

      spinner.text = "Saving tokens to server...";

      await this.saveTokens(tokens, userInfo, projectId);

      const email = toStringOrNull(userInfo.email) ?? "unknown";
      spinner.succeed(
        `Gemini CLI connected successfully! (${email}, Project: ${projectId})`
      );
      return true;
    } catch (error: unknown) {
      const err = asErrorLike(error);
      spinner.fail(`Failed: ${err.message}`);
      throw error;
    }
  }
}
