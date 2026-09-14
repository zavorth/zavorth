import open from "open";
import { QWEN_CONFIG } from "../constants/oauth";
import { getServerCredentials } from "../config/index";
import { generatePKCE } from "../utils/pkce";
import { spinner as createSpinner } from "../utils/ui";
import { asErrorLike } from '../../../../utils/errorLike.js';
import { logger } from "@/shared/utils/logger";

type JsonRecord = Record<string, unknown>;

interface QwenDeviceData {
  deviceCode: string;
  userCode: string;
  verificationUri: string;
  verificationUriComplete: string | null;
  interval: number;
}

function asRecord(value: unknown): JsonRecord {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as JsonRecord) : {};
}

function toStringOrNull(value: unknown): string | null {
  return typeof value === "string" && value.trim().length > 0 ? value.trim() : null;
}

function toNumberOrNull(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim().length > 0) {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

function toQwenDeviceData(value: unknown): QwenDeviceData {
  const record = asRecord(value);
  const deviceCode = toStringOrNull(record.device_code);
  const userCode = toStringOrNull(record.user_code);
  const verificationUri = toStringOrNull(record.verification_uri);

  if (!deviceCode) {
    throw new Error("Qwen device code response is missing device_code");
  }
  if (!userCode) {
    throw new Error("Qwen device code response is missing user_code");
  }
  if (!verificationUri) {
    throw new Error("Qwen device code response is missing verification_uri");
  }

  return {
    deviceCode,
    userCode,
    verificationUri,
    verificationUriComplete: toStringOrNull(record.verification_uri_complete),
    interval: toNumberOrNull(record.interval) ?? 5,
  };
}

/**
 * Qwen OAuth Service
 * Uses Device Code Flow with PKCE
 */
export class QwenService {
  config = QWEN_CONFIG;

  /**
   * Request device code
   */
  async requestDeviceCode(codeChallenge: string): Promise<QwenDeviceData> {
    const response = await fetch(this.config.deviceCodeUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        Accept: "application/json",
      },
      body: new URLSearchParams({
        client_id: this.config.clientId,
        scope: this.config.scope,
        code_challenge: codeChallenge,
        code_challenge_method: this.config.codeChallengeMethod,
      }),
    });

    if (!response.ok) {
      const error = await response.text();
      throw new Error(`Device code request failed: ${error}`);
    }

    return toQwenDeviceData(await response.json());
  }

  /**
   * Poll for token
   */
  async pollForToken(deviceCode: string, codeVerifier: string, interval = 5): Promise<JsonRecord> {
    const maxAttempts = 60; // 5 minutes
    const pollInterval = interval * 1000;

    for (let attempt = 0; attempt < maxAttempts; attempt++) {
      await new Promise((resolve) => setTimeout(resolve, pollInterval));

      const response = await fetch(this.config.tokenUrl, {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded",
          Accept: "application/json",
        },
        body: new URLSearchParams({
          grant_type: "urn:ietf:params:oauth:grant-type:device_code",
          client_id: this.config.clientId,
          device_code: deviceCode,
          code_verifier: codeVerifier,
        }),
      });

      if (response.ok) {
        return asRecord(await response.json());
      }

      const error = asRecord(await response.json());
      const errorCode = toStringOrNull(error.error);
      const errorDescription = toStringOrNull(error.error_description);

      if (errorCode === "authorization_pending") {
        continue;
      } else if (errorCode === "slow_down") {
        await new Promise((resolve) => setTimeout(resolve, 5000));
        continue;
      } else if (errorCode === "expired_token") {
        throw new Error("Device code expired");
      } else if (errorCode === "access_denied") {
        throw new Error("Access denied");
      } else {
        throw new Error(errorDescription || errorCode || "Qwen token polling failed");
      }
    }

    throw new Error("Authorization timeout");
  }

  /**
   * Save Qwen tokens to server
   */
  async saveTokens(tokens: JsonRecord): Promise<JsonRecord> {
    const { server, token, userId } = getServerCredentials();

    const response = await fetch(`${server}/api/cli/providers/qwen`, {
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
        resourceUrl: tokens.resource_url,
      }),
    });

    if (!response.ok) {
      const error = asRecord(await response.json());
      throw new Error(toStringOrNull(error.error) ?? "Failed to save tokens");
    }

    return asRecord(await response.json());
  }

  /**
   * Complete Qwen OAuth flow
   */
  async connect(): Promise<boolean> {
    const spinner = createSpinner("Starting Qwen OAuth...").start();

    try {
      spinner.text = "Generating PKCE...";

      const { codeVerifier, codeChallenge } = generatePKCE();

      spinner.text = "Requesting device code...";

      const deviceData = await this.requestDeviceCode(codeChallenge);

      spinner.stop();

      logger.info("\nPlease visit the following URL and enter the code:\n");
      logger.info(`   ${deviceData.verificationUri}\n`);
      logger.info(`   Code: ${deviceData.userCode}\n`);

      if (deviceData.verificationUriComplete) {
        await open(deviceData.verificationUriComplete);
      } else {
        await open(deviceData.verificationUri);
      }

      spinner.start("Waiting for authorization...");

      const tokens = await this.pollForToken(
        deviceData.deviceCode,
        codeVerifier,
        deviceData.interval
      );

      spinner.text = "Saving tokens to server...";

      await this.saveTokens(tokens);

      spinner.succeed("Qwen connected successfully!");
      return true;
    } catch (error: unknown) {
      const err = asErrorLike(error);
      spinner.fail(`Failed: ${err.message}`);
      throw error;
    }
  }
}
