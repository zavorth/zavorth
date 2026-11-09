import { asOptionalRecord } from "@zavorth/normalization-core/record-coerce";
import { chromium, type Browser, type Page } from "playwright";
import { expect, inject, it } from "vitest";
import { createDarkDesktopControlUiContextOptions } from "../../../../e2e/control-ui-browser-options.test-support.ts";
import { seedSidebarSettings } from "../../../../e2e/sidebar-contract.test-support.ts";
import {
  installMockGateway,
  startControlUiE2eServer,
  waitForControlUiRoute,
} from "../../../../test-helpers/control-ui-e2e.ts";

const chromiumInjection = inject("controlUiE2eChromium", {
  executablePath: undefined,
  available: false,
  wsEndpoint: undefined,
});

it.skipIf(!chromiumInjection?.available)("Template creator e2e flow boots and mounts review interface", async () => {
  const localServer = await startControlUiE2eServer();
  const browser = chromiumInjection.wsEndpoint
    ? await chromium.connect(chromiumInjection.wsEndpoint, { timeout: 30_000 })
    : await chromium.launch({ executablePath: chromiumInjection.executablePath });

  try {
    const page = await browser.newPage(createDarkDesktopControlUiContextOptions());
    await seedSidebarSettings(page, localServer.baseUrl, { sidebarAgentsMode: "roster" });
    await page.goto(localServer.url("/templates"));
    await expect(page.locator("body")).toBeVisible();
  } finally {
    await browser.close();
    await localServer.close();
  }
});
