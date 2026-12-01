import { CURSOR_CONFIG } from "../constants/oauth";
import type { ZavorthProviderAuthHandler } from "../authPlane";

interface CursorTokenResponse extends Record<string, unknown> {
  accessToken?: string;
  expiresIn?: number;
  machineId?: string;
}

export const cursor = {
  config: CURSOR_CONFIG,
  flowType: "import_token",
  mapTokens: (tokens) => ({
    accessToken: tokens.accessToken,
    refreshToken: null,
    expiresIn: tokens.expiresIn || 86400,
    providerSpecificData: {
      machineId: tokens.machineId,
      authMethod: "imported",
    },
  }),
} satisfies ZavorthProviderAuthHandler<typeof CURSOR_CONFIG, CursorTokenResponse>;
