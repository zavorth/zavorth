import path from "node:path";

// Gateway startup rewrites these process-wide values. Manual in-process test
// owners must snapshot them so later files never inherit a closed server or stale PATH.
export const GATEWAY_STARTUP_MUTATED_ENV_KEYS = [
  "PATH",
  "ZAVORTH_GATEWAY_PORT",
  "ZAVORTH_PATH_BOOTSTRAPPED",
] as const;

export const GATEWAY_TEST_ENV_KEYS = [
  "HOME",
  "USERPROFILE",
  ...GATEWAY_STARTUP_MUTATED_ENV_KEYS,
  "ZAVORTH_STATE_DIR",
  "ZAVORTH_CONFIG_PATH",
  "ZAVORTH_AGENT_DIR",
  "ZAVORTH_GATEWAY_TOKEN",
  "ZAVORTH_SKIP_BROWSER_CONTROL_SERVER",
  "ZAVORTH_SKIP_GMAIL_WATCHER",
  "ZAVORTH_SKIP_CANVAS_HOST",
  "ZAVORTH_BUNDLED_PLUGINS_DIR",
  "ZAVORTH_DISABLE_BUNDLED_PLUGINS",
  "ZAVORTH_SKIP_CHANNELS",
  "ZAVORTH_SKIP_PROVIDERS",
  "ZAVORTH_SKIP_CRON",
  "ZAVORTH_TEST_MINIMAL_GATEWAY",
] as const;

export const KERNEL_TEST_ENV = {
  ZAVORTH_GATEWAY_PASSWORD: undefined,
  ZAVORTH_GATEWAY_TOKEN: undefined,
  ZAVORTH_SKIP_BROWSER_CONTROL_SERVER: "1",
  ZAVORTH_SKIP_CANVAS_HOST: "1",
  ZAVORTH_SKIP_CHANNELS: "1",
  ZAVORTH_SKIP_CRON: "1",
  ZAVORTH_SKIP_GMAIL_WATCHER: "1",
  ZAVORTH_SKIP_PROVIDERS: "1",
  ZAVORTH_TEST_MINIMAL_GATEWAY: "1",
  VITEST: "1",
};

export function kernelGatewayTestStateOptions(label: string) {
  return {
    label,
    env: {
      ...KERNEL_TEST_ENV,
      VITEST: process.env.VITEST,
      ZAVORTH_TEST_MINIMAL_GATEWAY: undefined,
      ZAVORTH_DISABLE_BUNDLED_PLUGINS: "1",
    },
  };
}

export function createGatewayBackgroundTestEnv(token: string) {
  return {
    ZAVORTH_GATEWAY_TOKEN: token,
    ZAVORTH_SKIP_CHANNELS: "1",
    ZAVORTH_SKIP_GMAIL_WATCHER: "1",
    ZAVORTH_SKIP_CRON: "1",
    ZAVORTH_SKIP_CANVAS_HOST: "1",
    ZAVORTH_SKIP_BROWSER_CONTROL_SERVER: "1",
    ZAVORTH_SKIP_PROVIDERS: "1",
    ZAVORTH_DISABLE_BUNDLED_PLUGINS: "1",
  };
}

export function createPluginEnabledGatewayTestEnv() {
  return {
    ZAVORTH_TEST_MINIMAL_GATEWAY: undefined,
    ZAVORTH_SKIP_CHANNELS: "1",
    ZAVORTH_SKIP_GMAIL_WATCHER: "1",
    ZAVORTH_SKIP_CRON: "1",
    ZAVORTH_SKIP_CANVAS_HOST: "1",
    ZAVORTH_SKIP_BROWSER_CONTROL_SERVER: "1",
    ZAVORTH_DISABLE_BUNDLED_PLUGINS: undefined,
  };
}

export function createAuthorityGatewayTestEnv() {
  return {
    ZAVORTH_TEST_MINIMAL_GATEWAY: undefined,
    ZAVORTH_SKIP_CHANNELS: "1",
    ZAVORTH_SKIP_CRON: "1",
    ZAVORTH_DISABLE_BONJOUR: "1",
    ZAVORTH_SKIP_GMAIL_WATCHER: "1",
    ZAVORTH_SKIP_CANVAS_HOST: "1",
    ZAVORTH_SKIP_BROWSER_CONTROL_SERVER: "1",
    ZAVORTH_DISABLE_BUNDLED_PLUGINS: "1",
  };
}

/** Captures values that in-process Gateway startup can mutate. */
export function snapshotGatewayStartupEnv(): Record<string, string | undefined> {
  return Object.fromEntries(GATEWAY_STARTUP_MUTATED_ENV_KEYS.map((key) => [key, process.env[key]]));
}

export function createGatewayArtifactTestEnv(root: string, state: string, configPath: string) {
  return {
    ZAVORTH_HOME: root,
    ZAVORTH_STATE_DIR: state,
    ZAVORTH_CONFIG_PATH: configPath,
    ZAVORTH_SKIP_CHANNELS: "1",
    ZAVORTH_SKIP_GMAIL_WATCHER: "1",
    ZAVORTH_SKIP_CRON: "1",
    ZAVORTH_SKIP_CANVAS_HOST: "1",
    ZAVORTH_SKIP_BROWSER_CONTROL_SERVER: "1",
    ZAVORTH_SKIP_PROVIDERS: "1",
    ZAVORTH_DISABLE_BUNDLED_PLUGINS: "0",
    ZAVORTH_BUNDLED_PLUGINS_DIR: path.resolve("dist/extensions"),
  };
}

export const PROVIDER_AUTH_INTEGRATION_ENV = {
  ZAVORTH_DISABLE_BUNDLED_PLUGINS: "1",
  ZAVORTH_BUNDLED_PLUGINS_DIR: undefined,
  ZAVORTH_OAUTH_DIR: undefined,
  ZAVORTH_GATEWAY_URL: undefined,
  ZAVORTH_GATEWAY_PORT: undefined,
  ZAVORTH_GATEWAY_TOKEN: undefined,
  ZAVORTH_GATEWAY_PASSWORD: undefined,
};

export const MODELS_AUTH_INTEGRATION_ENV = {
  ZAVORTH_TEST_MINIMAL_GATEWAY: "0",
  ZAVORTH_SKIP_CHANNELS: "1",
  ZAVORTH_SKIP_GMAIL_WATCHER: "1",
  ZAVORTH_SKIP_CRON: "1",
  ZAVORTH_SKIP_CANVAS_HOST: "1",
  ZAVORTH_SKIP_BROWSER_CONTROL_SERVER: "1",
  ZAVORTH_DISABLE_BUNDLED_PLUGINS: "1",
};

export const WITHOUT_OPENAI_ENV_AUTH = {
  CODEX_API_KEY: undefined,
  CODEX_HOME: "/__zavorth_models_list_test__/codex",
  OPENAI_API_KEY: undefined,
  OPENAI_BASE_URL: undefined,
  OPENAI_OAUTH_TOKEN: undefined,
  CHATGPT_OAUTH_TOKEN: undefined,
} as const;
