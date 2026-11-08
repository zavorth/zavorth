import path from "node:path";
import { setTestEnvValue } from "../test-utils/env.js";
import { GATEWAY_STARTUP_MUTATED_ENV_KEYS } from "./test-helpers.env.js";

const MANUAL_GATEWAY_BACKGROUND_ENV_KEYS = [
  "ZAVORTH_SKIP_BROWSER_CONTROL_SERVER",
  "ZAVORTH_SKIP_GMAIL_WATCHER",
  "ZAVORTH_SKIP_CANVAS_HOST",
  "ZAVORTH_SKIP_CHANNELS",
  "ZAVORTH_SKIP_PROVIDERS",
  "ZAVORTH_SKIP_CRON",
  "ZAVORTH_DISABLE_BUNDLED_PLUGINS",
  "ZAVORTH_BUNDLED_PLUGINS_DIR",
] as const;

export const MANUAL_GATEWAY_ENV_KEYS = [
  ...GATEWAY_STARTUP_MUTATED_ENV_KEYS,
  ...MANUAL_GATEWAY_BACKGROUND_ENV_KEYS,
] as const;

/** Keeps manual RPC suites on the real core Gateway without unrelated startup work. */
export function configureManualGatewayBackgroundEnv(tempHome: string): void {
  setTestEnvValue("ZAVORTH_SKIP_BROWSER_CONTROL_SERVER", "1");
  setTestEnvValue("ZAVORTH_SKIP_GMAIL_WATCHER", "1");
  setTestEnvValue("ZAVORTH_SKIP_CANVAS_HOST", "1");
  setTestEnvValue("ZAVORTH_SKIP_CHANNELS", "1");
  setTestEnvValue("ZAVORTH_SKIP_PROVIDERS", "1");
  setTestEnvValue("ZAVORTH_SKIP_CRON", "1");
  setTestEnvValue("ZAVORTH_DISABLE_BUNDLED_PLUGINS", "1");
  setTestEnvValue("ZAVORTH_BUNDLED_PLUGINS_DIR", path.join(tempHome, "no-plugins"));
}
