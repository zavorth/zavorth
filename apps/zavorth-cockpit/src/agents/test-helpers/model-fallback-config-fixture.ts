/** Model-selection config fixtures for fallback and off-catalog routes. */
import type { ZavorthConfig } from "../../config/types.zavorth.js";

export function createFixtureRouteModels(): ZavorthConfig["models"] {
  return {
    providers: {
      "fixture-route": {
        api: "openai-responses",
        baseUrl: "https://fixture.invalid/v1",
        models: [],
      },
    },
  };
}

export function makeModelFallbackCfg(overrides: Partial<ZavorthConfig> = {}): ZavorthConfig {
  return {
    agents: {
      defaults: {
        model: {
          primary: "openai/gpt-4.1-mini",
          fallbacks: ["anthropic/claude-haiku-3-5"],
        },
      },
    },
    ...overrides,
  } as ZavorthConfig;
}

export function createModelFallbackConfig(primary: string, fallbacks: string[]): ZavorthConfig {
  return {
    agents: {
      defaults: {
        model: { primary, fallbacks },
      },
    },
  };
}

export function createFixtureProviderModels(baseUrl: string): ZavorthConfig["models"] {
  return { providers: { fixture: { api: "openai-completions", baseUrl, models: [] } } };
}
