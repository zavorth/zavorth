/**
 * OAuth Provider Configurations and Handlers
 *
 * This file re-exports from the modular providers/ directory.
 * Each provider is now in its own file for maintainability.
 *
 * @see ./providers/index.js for the registry
 */

import { generatePKCE } from "./utils/pkce";
import { PROVIDERS } from "./providers/index";
import {
  createZavorthProviderAuthPlane,
  type ZavorthProviderAuthDescriptor,
  type ZavorthProviderAuthHandler,
} from "./authPlane";

const AUTH_PLANE = createZavorthProviderAuthPlane(PROVIDERS);

/**
 * Get provider handler
 */
export function getProvider(name: string): ZavorthProviderAuthHandler {
  return AUTH_PLANE.getProvider(name);
}

/**
 * Get all provider names
 */
export function getProviderNames(): string[] {
  return AUTH_PLANE.getProviderNames();
}

/**
 * Describe a provider through the Zavorth auth plane.
 */
export function getProviderAuthDescriptor(name: string): ZavorthProviderAuthDescriptor {
  return AUTH_PLANE.describeProvider(name);
}

/**
 * Describe every registered provider through the Zavorth auth plane.
 */
export function getProviderAuthDescriptors(): ZavorthProviderAuthDescriptor[] {
  return AUTH_PLANE.describeAllProviders();
}

/**
 * Generate auth data for a provider
 */
export function generateAuthData(providerName: string, redirectUri: string | null) {
  const provider = getProvider(providerName);
  const { codeVerifier, codeChallenge, state } = generatePKCE();

  let authUrl: string | null;
  if (provider.flowType === "device_code") {
    authUrl = null;
  } else {
    const buildAuthUrl = provider.buildAuthUrl;
    if (!buildAuthUrl) {
      throw new TypeError(`Provider ${providerName} does not implement buildAuthUrl.`);
    }
    const browserRedirectUri = redirectUri ?? "";
    authUrl = provider.flowType === "authorization_code_pkce"
      ? buildAuthUrl(provider.config, browserRedirectUri, state, codeChallenge)
      : buildAuthUrl(provider.config, browserRedirectUri, state);
  }

  return {
    authUrl,
    state,
    codeVerifier,
    codeChallenge,
    redirectUri,
    flowType: provider.flowType,
    fixedPort: provider.fixedPort,
    callbackPath: provider.callbackPath || "/callback",
  };
}

/**
 * Exchange code for tokens
 */
export async function exchangeTokens(
  providerName: string,
  code: string,
  redirectUri: string,
  codeVerifier?: string | null,
  state?: string | null
) {
  const provider = getProvider(providerName);
  const exchangeToken = provider.exchangeToken;
  if (!exchangeToken) {
    throw new TypeError(`Provider ${providerName} does not implement exchangeToken.`);
  }
  const tokens = await exchangeToken(
    provider.config,
    code,
    redirectUri,
    codeVerifier,
    state
  );

  let extra: Record<string, unknown> | null = null;
  if (provider.postExchange) {
    extra = await provider.postExchange(tokens);
  }

  return provider.mapTokens(tokens, extra);
}

/**
 * Request device code (for device_code flow)
 */
export async function requestDeviceCode(providerName: string, codeChallenge?: string) {
  const provider = getProvider(providerName);
  if (provider.flowType !== "device_code") {
    throw new Error(`Provider ${providerName} does not support device code flow`);
  }
  const requestDeviceCode = provider.requestDeviceCode;
  if (!requestDeviceCode) {
    throw new TypeError(`Provider ${providerName} does not implement requestDeviceCode.`);
  }
  return await requestDeviceCode(provider.config, codeChallenge);
}

/**
 * Poll for token (for device_code flow)
 * @param {string} providerName - Provider name
 * @param {string} deviceCode - Device code from requestDeviceCode
 * @param {string} codeVerifier - PKCE code verifier (optional for some providers)
 * @param {object} extraData - Extra data from device code response (e.g. clientId/clientSecret for Kiro)
 */
export async function pollForToken(
  providerName: string,
  deviceCode: string,
  codeVerifier?: string | null,
  extraData?: unknown
) {
  const provider = getProvider(providerName);
  if (provider.flowType !== "device_code") {
    throw new Error(`Provider ${providerName} does not support device code flow`);
  }

  const pollToken = provider.pollToken;
  if (!pollToken) {
    throw new TypeError(`Provider ${providerName} does not implement pollToken.`);
  }
  const result = await pollToken(provider.config, deviceCode, codeVerifier, extraData);

  if (result.ok) {
    if (result.data.access_token) {
      let extra: Record<string, unknown> | null = null;
      if (provider.postExchange) {
        extra = await provider.postExchange(result.data);
      }
      return { success: true, tokens: provider.mapTokens(result.data, extra) };
    } else {
      if (result.data.error === "authorization_pending" || result.data.error === "slow_down") {
        return {
          success: false,
          error: result.data.error,
          errorDescription: result.data.error_description || result.data.message,
          pending: result.data.error === "authorization_pending",
        };
      } else {
        return {
          success: false,
          error: result.data.error || "no_access_token",
          errorDescription:
            result.data.error_description || result.data.message || "No access token received",
        };
      }
    }
  }

  return {
    success: false,
    error: result.data.error,
    errorDescription: result.data.error_description,
  };
}
