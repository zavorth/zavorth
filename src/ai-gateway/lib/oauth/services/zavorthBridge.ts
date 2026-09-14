import crypto from "crypto";
import open from "open";
import { ZAVORTH_BRIDGE_CONFIG } from "../constants/oauth";
import { getServerCredentials } from "../config/index";
import { startLocalServer } from "../utils/server";
import { spinner as createSpinner } from "../utils/ui";
import { asErrorLike } from '../../../../utils/errorLike.js';
import { logger } from "@/shared/utils/logger";

const CODE_ASSIST_FALLBACK_TIER_ID = "legacy-tier";

type JsonRecord = Record<string, unknown>;

function asRecord(value: unknown): JsonRecord {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as JsonRecord) : {};
}

function toStringOrNull(value: unknown): string | null {
  return typeof value === "string" && value.trim().length > 0 ? value.trim() : null;
}

function extractProjectId(data: JsonRecord): string | null {
  const rawProject = data.cloudaicompanionProject;
  if (typeof rawProject === "string") {
    return toStringOrNull(rawProject);
  }

  return toStringOrNull(asRecord(rawProject).id);
}

/**
 * ZavorthBridge OAuth Service
 * Uses standard OAuth2 Authorization Code flow (similar to Gemini)
 */
export class ZavorthBridgeService {
  config = ZAVORTH_BRIDGE_CONFIG;

  /**
   * Build ZavorthBridge authorization URL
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
   * Get common headers for ZavorthBridge API calls
   */
  getApiHeaders(accessToken: string): Record<string, string> {
    return {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
      "User-Agent": this.config.loadCodeAssistUserAgent,
      "X-Goog-Api-Client": this.config.loadCodeAssistApiClient,
      "Client-Metadata": this.config.loadCodeAssistClientMetadata,
    };
  }

  /**
   * Get metadata object for API calls
   */
  getMetadata() {
    return {
      ideType: "IDE_UNSPECIFIED",
      platform: "PLATFORM_UNSPECIFIED",
      pluginType: "GEMINI",
    };
  }

  /**
   * Fetch Project ID and Tier from loadCodeAssist API
   */
  async loadCodeAssist(accessToken: string): Promise<{
    projectId: string | null;
    tierId: string;
    raw: JsonRecord;
  }> {
    const response = await fetch(this.config.loadCodeAssistEndpoint, {
      method: "POST",
      headers: this.getApiHeaders(accessToken),
      body: JSON.stringify({ metadata: this.getMetadata() }),
    });

    if (!response.ok) {
      const errorText = await response.text();
      throw new Error(`Failed to load code assist: ${errorText}`);
    }

    const data = asRecord(await response.json());
    const projectId = extractProjectId(data);

    let tierId = CODE_ASSIST_FALLBACK_TIER_ID;
    const allowedTiers = Array.isArray(data.allowedTiers) ? data.allowedTiers : [];
    for (const rawTier of allowedTiers) {
      const tier = asRecord(rawTier);
      const id = toStringOrNull(tier.id);
      if (tier.isDefault && id) {
        tierId = id;
        break;
      }
    }

    return { projectId, tierId, raw: data };
  }

  /**
   * Onboard user to enable Gemini Code Assist for the project
   */
  async onboardUser(accessToken: string, projectId: string, tierId: string): Promise<JsonRecord> {
    const response = await fetch(this.config.onboardUserEndpoint, {
      method: "POST",
      headers: this.getApiHeaders(accessToken),
      body: JSON.stringify({
        tierId,
        metadata: this.getMetadata(),
        cloudaicompanionProject: projectId,
      }),
    });

    if (!response.ok) {
      const errorText = await response.text();
      throw new Error(`Failed to onboard user: ${errorText}`);
    }

    return asRecord(await response.json());
  }

  /**
   * Complete onboarding flow with retry
   */
  async completeOnboarding(
    accessToken: string,
    projectId: string,
    tierId: string,
    maxRetries = 10
  ): Promise<{ success: true; projectId: string }> {
    for (let i = 0; i < maxRetries; i++) {
      const result = await this.onboardUser(accessToken, projectId, tierId);

      if (result.done === true) {
        const finalProjectId = extractProjectId(asRecord(result.response)) ?? projectId;
        return { success: true, projectId: finalProjectId };
      }

      await new Promise<void>((resolve) => setTimeout(resolve, 5000));
    }

    throw new Error("Onboarding timeout - please try again");
  }

  /**
   * Fetch Project ID from loadCodeAssist API for older callers.
   */
  async fetchProjectId(accessToken: string): Promise<string> {
    const { projectId } = await this.loadCodeAssist(accessToken);
    if (!projectId) {
      throw new Error("No cloudaicompanionProject found in response");
    }
    return projectId;
  }

  /**
   * Save ZavorthBridge tokens to server
   */
  async saveTokens(
    tokens: JsonRecord,
    userInfo: JsonRecord,
    projectId: string
  ): Promise<JsonRecord> {
    const { server, token, userId } = getServerCredentials();

    const response = await fetch(`${server}/api/cli/providers/zavorthBridge`, {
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
   * Complete ZavorthBridge OAuth flow
   */
  async connect(): Promise<boolean> {
    const spinner = createSpinner("Starting ZavorthBridge OAuth...").start();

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

      logger.info("\nOpening browser for ZavorthBridge authentication...");
      logger.info(`If browser doesn't open, visit:\n${authUrl}\n`);

      await open(authUrl);

      spinner.start("Waiting for ZavorthBridge authorization...");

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
        throw new Error("ZavorthBridge token response is missing access_token");
      }

      spinner.text = "Fetching user info...";

      const userInfo = await this.getUserInfo(accessToken);

      spinner.text = "Loading Code Assist configuration...";

      const { projectId, tierId } = await this.loadCodeAssist(accessToken);

      if (!projectId) {
        throw new Error(
          "No Google Cloud Project found. Please ensure you have a GCP project with Gemini Code Assist enabled."
        );
      }

      spinner.text = "Onboarding to Gemini Code Assist...";

      const onboardResult = await this.completeOnboarding(accessToken, projectId, tierId);
      const finalProjectId = onboardResult.projectId || projectId;

      spinner.text = "Saving tokens to server...";

      await this.saveTokens(tokens, userInfo, finalProjectId);

      const email = toStringOrNull(userInfo.email) ?? "unknown";
      spinner.succeed(
        `ZavorthBridge connected successfully! (${email}, Project: ${finalProjectId})`
      );
      return true;
    } catch (error: unknown) {
      const err = asErrorLike(error);
      spinner.fail(`Failed: ${err.message}`);
      throw error;
    }
  }
}
