import { createZavorthTestState } from "../test-utils/zavorth-test-state.js";
import type { GatewayServerOptions } from "./server-public.js";

export async function createStartupTestState(
  label: string,
  env: Record<string, string | undefined> = {
    ZAVORTH_GATEWAY_PASSWORD: undefined,
    ZAVORTH_GATEWAY_TOKEN: undefined,
  },
) {
  const state = await createZavorthTestState({
    label,
    layout: "home",
    env: {
      ZAVORTH_SKIP_BROWSER_CONTROL_SERVER: "1",
      ZAVORTH_SKIP_CANVAS_HOST: "1",
      ZAVORTH_SKIP_CHANNELS: "1",
      ZAVORTH_SKIP_CRON: "1",
      ZAVORTH_SKIP_GMAIL_WATCHER: "1",
      ZAVORTH_SKIP_PROVIDERS: "1",
      ZAVORTH_TEST_MINIMAL_GATEWAY: "1",
      VITEST: "1",
      ...env,
    },
  });
  return Object.assign(state, { [Symbol.asyncDispose]: state.cleanup });
}

export function gatewayStartupOptions(token: string): GatewayServerOptions {
  return {
    auth: { mode: "token", token },
    bind: "loopback",
    controlUiEnabled: false,
    sidecarStartup: "defer",
  };
}
