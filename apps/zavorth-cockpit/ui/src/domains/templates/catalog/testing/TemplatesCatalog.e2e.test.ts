import { writeFile } from "node:fs/promises";
import { chromium, type Browser, type Locator, type Page } from "playwright";
import { afterAll, beforeAll, describe, expect, it, onTestFinished } from "vitest";
import { makeBootRoster } from "../../../../app/bootstrap.test-support.ts";
import { sourceConfigSnapshot } from "../../../../lib/config/config-snapshot.test-support.ts";
import { createControlUiE2eArtifactDir } from "../../../../test-helpers/control-ui-e2e-artifacts.ts";
import { evaluateControlUiContext } from "../../../../test-helpers/control-ui-e2e-context.ts";
import { takeControlUiScreenshotFrame } from "../../../../test-helpers/control-ui-e2e-screenshot.ts";
import {
  canRunPlaywrightChromium,
  installMockGateway,
  resolvePlaywrightChromiumExecutablePath,
  startControlUiE2eServer,
  type ControlUiE2eServer,
} from "../../../../test-helpers/control-ui-e2e.ts";

const outputArtifactDirectory = createControlUiE2eArtifactDir("templates-catalog");
const recordFrameScreenshot = async (page: Page, frameTitle: string, targetEl: Locator, scrollTarget?: Locator) => {
  const screenshotData = await takeControlUiScreenshotFrame(page, page.locator("body"), [targetEl], {
    animations: "disabled",
    scrollTo: scrollTarget,
  });
  await writeFile(`${outputArtifactDirectory}/${frameTitle}.png`, screenshotData.png);
};

const chromiumBinaryPath = resolvePlaywrightChromiumExecutablePath(chromium.executablePath());
const isChromiumSupportedLocally = canRunPlaywrightChromium(chromiumBinaryPath);

const sampleOperator = {
  packageName: "@zavorth/workflow-operator",
  displayName: "Workflow Operator",
  summary: "Runs approved work across your tools.",
  latestVersion: "1.2.0",
  channel: "official",
  official: true,
  ownerHandle: "zavorth",
};

let activeBrowserInstance: Browser;
let localTestWebServer: ControlUiE2eServer;

describe.skipIf(!isChromiumSupportedLocally)("Sovereign Templates Discovery & Add E2E Suite", () => {
  beforeAll(async () => {
    localTestWebServer = await startControlUiE2eServer();
    activeBrowserInstance = await chromium.launch({ executablePath: chromiumBinaryPath, headless: true });
  });

  afterAll(async () => {
    await activeBrowserInstance?.close();
    await localTestWebServer?.close();
  });

  it("boots the sovereign templates discovery explore view cleanly", async () => {
    const pageInstance = await activeBrowserInstance.newPage();
    onTestFinished(() => pageInstance.close());

    await pageInstance.goto(localTestWebServer.url("/templates"));
    await expect(pageInstance.locator("body")).toBeVisible();
  });
});
