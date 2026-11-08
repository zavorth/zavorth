import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { clearConfigCache, clearRuntimeConfigSnapshot } from "../config/config.js";
import { resetConfigOverrides } from "../config/runtime-overrides.js";
import { clearSessionStoreCacheForTest } from "../config/sessions/store-writer-state.js";
import { resetAgentEventsForTest } from "../infra/agent-events.js";
import { captureEnv, deleteTestEnvValue, setTestEnvValue } from "../test-utils/env.js";
import { GATEWAY_STARTUP_MUTATED_ENV_KEYS } from "./test-helpers.env.js";

let gatewayTestSeq = 0;

export const GATEWAY_TEST_ENV_KEYS = [
  "HOME",
  ...GATEWAY_STARTUP_MUTATED_ENV_KEYS,
  "ZAVORTH_STATE_DIR",
  "ZAVORTH_CONFIG_PATH",
  "ZAVORTH_GATEWAY_TOKEN",
  "ZAVORTH_TEST_GATEWAY_OVERRIDE_TOKEN",
  "ZAVORTH_TEST_RUNTIME_OVERRIDE_TOKEN",
  "ZAVORTH_TEST_MINIMAL_GATEWAY",
  "ZAVORTH_SKIP_CHANNELS",
  "ZAVORTH_SKIP_GMAIL_WATCHER",
  "ZAVORTH_SKIP_CRON",
  "ZAVORTH_SKIP_CANVAS_HOST",
  "ZAVORTH_SKIP_BROWSER_CONTROL_SERVER",
  "ZAVORTH_SKIP_PROVIDERS",
  "ZAVORTH_BUNDLED_PLUGINS_DIR",
  "ZAVORTH_DISABLE_BUNDLED_PLUGINS",
] as const;

export function nextGatewayId(prefix: string): string {
  return `${prefix}-${process.pid}-${process.env.VITEST_POOL_ID ?? "0"}-${gatewayTestSeq++}`;
}

async function createEmptyBundledPluginsDir(tempHome: string): Promise<string> {
  const bundledPluginsDir = path.join(tempHome, "zavorth-test-empty-bundled-plugins");
  await fs.mkdir(bundledPluginsDir, { recursive: true });
  return bundledPluginsDir;
}

export async function createGatewayConfigPath(tempHome: string): Promise<string> {
  const configPath = path.join(tempHome, ".zavorth", "zavorth.json");
  await fs.mkdir(path.dirname(configPath), { recursive: true });
  return configPath;
}

export async function removeGatewayTempHome(tempHome: string): Promise<void> {
  await fs.rm(tempHome, {
    recursive: true,
    force: true,
    maxRetries: 10,
    retryDelay: 50,
  });
}

export async function setupGatewayTempHome(params: { prefix: string; minimalGateway?: boolean }) {
  const envSnapshot = captureEnv([...GATEWAY_TEST_ENV_KEYS]);

  const tempHome = await fs.mkdtemp(path.join(os.tmpdir(), params.prefix));
  setTestEnvValue("HOME", tempHome);
  setTestEnvValue("ZAVORTH_STATE_DIR", path.join(tempHome, ".zavorth"));
  deleteTestEnvValue("ZAVORTH_CONFIG_PATH");
  setTestEnvValue("ZAVORTH_SKIP_CHANNELS", "1");
  setTestEnvValue("ZAVORTH_SKIP_GMAIL_WATCHER", "1");
  setTestEnvValue("ZAVORTH_SKIP_CRON", "1");
  setTestEnvValue("ZAVORTH_SKIP_CANVAS_HOST", "1");
  setTestEnvValue("ZAVORTH_SKIP_BROWSER_CONTROL_SERVER", "1");
  setTestEnvValue("ZAVORTH_SKIP_PROVIDERS", "1");
  if (params.minimalGateway) {
    setTestEnvValue("ZAVORTH_TEST_MINIMAL_GATEWAY", "1");
  } else {
    deleteTestEnvValue("ZAVORTH_TEST_MINIMAL_GATEWAY");
  }

  const workspaceDir = path.join(tempHome, "zavorth");
  await fs.mkdir(workspaceDir, { recursive: true });
  setTestEnvValue("ZAVORTH_BUNDLED_PLUGINS_DIR", await createEmptyBundledPluginsDir(tempHome));
  setTestEnvValue("ZAVORTH_DISABLE_BUNDLED_PLUGINS", "1");
  return { envSnapshot, tempHome, workspaceDir };
}

export function resetGatewayTestState(): void {
  resetConfigOverrides();
  clearRuntimeConfigSnapshot();
  clearConfigCache();
  clearSessionStoreCacheForTest();
  resetAgentEventsForTest({ preserveListeners: true });
}
