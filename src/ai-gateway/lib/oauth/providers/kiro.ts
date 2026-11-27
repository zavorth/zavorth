import { KIRO_CONFIG } from "../constants/oauth";
import type {
  ZavorthOAuthTokenResponse,
  ZavorthProviderAuthHandler,
} from "../authPlane";
import { logger } from "../../../shared/utils/logger";

interface KiroTokenResponse extends ZavorthOAuthTokenResponse {
  _clientId?: string;
  _clientSecret?: string;
}

interface KiroDeviceRegistration {
  _clientId?: string;
  _clientSecret?: string;
}

function readKiroDeviceRegistration(value: unknown): KiroDeviceRegistration {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  return {
    ...('_clientId' in value && typeof value._clientId === 'string'
      ? { _clientId: value._clientId }
      : {}),
    ...('_clientSecret' in value && typeof value._clientSecret === 'string'
      ? { _clientSecret: value._clientSecret }
      : {}),
  };
}

export const kiro = {
  config: KIRO_CONFIG,
  flowType: "device_code",
  requestDeviceCode: async (config) => {
    // Register client with AWS SSO OIDC
    const registerRes = await fetch(config.registerClientUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify({
        clientName: config.clientName,
        clientType: config.clientType,
        scopes: config.scopes,
        grantTypes: config.grantTypes,
        issuerUrl: config.issuerUrl,
      }),
    });

    if (!registerRes.ok) {
      const error = await registerRes.text();
      throw new Error(`Client registration failed: ${error}`);
    }

    const clientInfo = await registerRes.json();

    // Request device authorization
    const deviceRes = await fetch(config.deviceAuthUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify({
        clientId: clientInfo.clientId,
        clientSecret: clientInfo.clientSecret,
        startUrl: config.startUrl,
      }),
    });

    if (!deviceRes.ok) {
      const error = await deviceRes.text();
      throw new Error(`Device authorization failed: ${error}`);
    }

    const deviceData = await deviceRes.json();

    return {
      device_code: deviceData.deviceCode,
      user_code: deviceData.userCode,
      verification_uri: deviceData.verificationUri,
      verification_uri_complete: deviceData.verificationUriComplete,
      expires_in: deviceData.expiresIn,
      interval: deviceData.interval || 5,
      _clientId: clientInfo.clientId,
      _clientSecret: clientInfo.clientSecret,
    };
  },
  pollToken: async (config, deviceCode, codeVerifier, extraData) => {
    const registration = readKiroDeviceRegistration(extraData);
    const response = await fetch(config.tokenUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify({
        clientId: registration._clientId,
        clientSecret: registration._clientSecret,
        deviceCode: deviceCode,
        grantType: "urn:ietf:params:oauth:grant-type:device_code",
      }),
    });

    let data;
    try {
      data = await response.json();
    } catch (error: unknown) {logger.warn('[kiro] serialization failed', error);
    const text = await response.text();
      data = { error: "invalid_response", error_description: text };
  }

    if (data.accessToken) {
      return {
        ok: true,
        data: {
          access_token: data.accessToken,
          refresh_token: data.refreshToken,
          expires_in: data.expiresIn,
          _clientId: registration._clientId,
          _clientSecret: registration._clientSecret,
        },
      };
    }

    return {
      ok: false,
      data: {
        error: data.error || "authorization_pending",
        error_description: data.error_description || data.message,
      },
    };
  },
  mapTokens: (tokens) => ({
    accessToken: tokens.access_token,
    refreshToken: tokens.refresh_token,
    expiresIn: tokens.expires_in,
    providerSpecificData: {
      clientId: tokens._clientId,
      clientSecret: tokens._clientSecret,
    },
  }),
} satisfies ZavorthProviderAuthHandler<typeof KIRO_CONFIG, KiroTokenResponse>;
