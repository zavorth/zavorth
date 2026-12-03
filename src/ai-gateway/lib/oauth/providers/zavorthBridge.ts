import { ZAVORTH_BRIDGE_CONFIG } from "../constants/oauth";
import { asErrorLike } from '../../../../utils/errorLike';
import type {
  ZavorthOAuthTokenResponse,
  ZavorthProviderAuthHandler,
} from "../authPlane";
import { logger } from "../../../shared/utils/logger";

type ZavorthBridgeExtra = {
  userInfo?: { email?: string };
  projectId?: string;
};

const CODE_ASSIST_FALLBACK_TIER_ID = "legacy-tier";

export const zavorthBridge = {
  config: ZAVORTH_BRIDGE_CONFIG,
  flowType: "authorization_code",
  buildAuthUrl: (config, redirectUri, state) => {
    const params = new URLSearchParams({
      client_id: config.clientId,
      response_type: "code",
      redirect_uri: redirectUri,
      scope: config.scopes.join(" "),
      state: state,
      access_type: "offline",
      prompt: "consent",
    });
    return `${config.authorizeUrl}...${params.toString()}`;
  },
  exchangeToken: async (config, code, redirectUri) => {
    const bodyParams: Record<string, string> = {
      grant_type: "authorization_code",
      client_id: config.clientId,
      code: code,
      redirect_uri: redirectUri,
    };

    if (config.clientSecret) {
      bodyParams.client_secret = config.clientSecret;
    }

    const response = await fetch(config.tokenUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        Accept: "application/json",
      },
      body: new URLSearchParams(bodyParams),
    });

    if (!response.ok) {
      const error = await response.text();
      throw new Error(`Token exchange failed: ${error}`);
    }

    return await response.json();
  },
  postExchange: async (tokens) => {
    const headers = {
      Authorization: `Bearer ${tokens.access_token}`,
      "Content-Type": "application/json",
      "User-Agent": ZAVORTH_BRIDGE_CONFIG.loadCodeAssistUserAgent,
      "X-Goog-Api-Client": ZAVORTH_BRIDGE_CONFIG.loadCodeAssistApiClient,
      "Client-Metadata": ZAVORTH_BRIDGE_CONFIG.loadCodeAssistClientMetadata,
    };
    const metadata = {
      ideType: "IDE_UNSPECIFIED",
      platform: "PLATFORM_UNSPECIFIED",
      pluginType: "GEMINI",
    };

    const userInfoRes = await fetch(`${ZAVORTH_BRIDGE_CONFIG.userInfoUrl}...alt=json`, {
      headers: { Authorization: `Bearer ${tokens.access_token}` },
    });
    const userInfo = userInfoRes.ok ? await userInfoRes.json() : {};

    let projectId = "";
    let tierId = CODE_ASSIST_FALLBACK_TIER_ID;
    try {
      const loadRes = await fetch(ZAVORTH_BRIDGE_CONFIG.loadCodeAssistEndpoint, {
        method: "POST",
        headers,
        body: JSON.stringify({ metadata }),
      });
      if (loadRes.ok) {
        const data = await loadRes.json();
        projectId = data.cloudaicompanionProject?.id || data.cloudaicompanionProject || "";
        if (Array.isArray(data.allowedTiers)) {
          for (const tier of data.allowedTiers) {
            if (tier.isDefault && tier.id) {
              tierId = tier.id.trim();
              break;
            }
          }
        }
      }
    } catch (error: unknown) { const err = asErrorLike(error); logger.info("Failed to load code assist:", err);
    }

    if (projectId) {
      try {
        for (let i = 0; i < 10; i++) {
          const onboardRes = await fetch(ZAVORTH_BRIDGE_CONFIG.onboardUserEndpoint, {
            method: "POST",
            headers,
            body: JSON.stringify({ tierId, metadata, cloudaicompanionProject: projectId }),
          });
          if (onboardRes.ok) {
            const result = await onboardRes.json();
            if (result.done === true) {
              if (result.response?.cloudaicompanionProject) {
                const respProject = result.response.cloudaicompanionProject;
                projectId =
                  typeof respProject === "string"
                    ? respProject.trim()
                    : respProject.id || projectId;
              }
              break;
            }
          }
          await new Promise((resolve) => setTimeout(resolve, 5000));
        }
      } catch (error: unknown) { const err = asErrorLike(error); logger.info("Failed to onboard user:", err);
      }
    }

    return { userInfo, projectId };
  },
  mapTokens: (tokens, extra) => ({
    accessToken: tokens.access_token,
    refreshToken: tokens.refresh_token,
    expiresIn: tokens.expires_in,
    scope: tokens.scope,
    email: extra?.userInfo?.email,
    projectId: extra?.projectId,
  }),
} satisfies ZavorthProviderAuthHandler<
  typeof ZAVORTH_BRIDGE_CONFIG,
  ZavorthOAuthTokenResponse,
  ZavorthBridgeExtra
>;
