#!/usr/bin/env node
/**
 * Focused Plugin OS QA pack for marketplace, SDK, and runtime integration.
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const tests = [
  'tests/domain/ecosystem/application/PluginOsBootstrapCatalogService.test.ts',
  'tests/domain/ecosystem/application/PluginOsMcpRuntimeAccess.test.ts',
  'tests/domain/ecosystem/application/PluginOsObservabilityService.test.ts',
  'tests/domain/execution/application/PluginOsAgentSurfaceService.test.ts',
  'tests/domain/ecosystem/application/PluginOsTelemetryService.test.ts',
  'tests/domain/workspace/application/PluginOsOnboardingService.test.ts',
  'tests/domain/workspace/application/PluginOsOnboardingWizardService.test.ts',
  'tests/domain/ecosystem/application/PluginOsPromptInjectionService.test.ts',
  'tests/domain/ecosystem/application/PluginOsHttpApiService.test.ts',
  'tests/domain/ecosystem/application/PluginCuratedMarketplaceService.remote.test.ts',
  'tests/domain/ecosystem/application/PluginForgeService.receipts.test.ts',
  'tests/domain/ecosystem/application/PluginMcpBridgeService.test.ts',
  'tests/domain/ecosystem/application/PluginRouterService.test.ts',
  'tests/domain/ecosystem/tools/PluginRecommendTool.test.ts',
  'tests/domain/ecosystem/tools/PluginSuggestTool.test.ts',
  'tests/domain/ecosystem/application/PluginOsSuggestService.test.ts',
  'tests/domain/ecosystem/application/PluginOsReceiptTimelineService.test.ts',
  'tests/domain/execution/application/PluginOsPermissionPreviewService.test.ts',
  'tests/cli/plugins/ZavorthCliPluginsNamespace.os.test.ts',
  'tests/domain/ecosystem/plugins/first-party.validation.test.ts',
  'tests/domain/ecosystem/plugins/examples.validation.test.ts',
  'tests/domain/ecosystem/plugins/daily-ops.behavior.test.ts',
  'tests/domain/ecosystem/plugins/provider-pack.behavior.test.ts',
  'tests/domain/ecosystem/plugins/platform-pack.behavior.test.ts',
  'tests/domain/ecosystem/plugins/memory-pack.behavior.test.ts',
  'tests/domain/ecosystem/plugins/media-pack.behavior.test.ts',
  'tests/domain/ecosystem/plugins/browser-search-pack.behavior.test.ts',
  'tests/domain/ecosystem/plugins/trust-fabric-pack.behavior.test.ts',
  'tests/domain/ecosystem/plugins/lifestyle-pack.behavior.test.ts',
  'tests/domain/ecosystem/plugins/ecosystem-capability-groups.behavior.test.ts',
  'tests/domain/ecosystem/application/PluginOsMarketplaceService.test.ts',
  'tests/domain/execution/application/PluginOsAgentReadiness.test.ts',
  'tests/runtime/agent/ToolExposureProfile.test.ts',
  'tests/domain/ecosystem/application/SkillToolRegistryBridge.test.ts',
  'tests/domain/ecosystem/application/PluginSpecializedRegistrars.test.ts',
];

const missingTests = tests.filter((test) => !fs.existsSync(path.join(root, test)));
if (missingTests.length > 0) {
  console.error('Plugin OS QA pack is missing test files:');
  for (const test of missingTests) {
    console.error(`- ${test}`);
  }
  process.exit(1);
}

function run(cmd, args, cwd = root) {
  console.log(`\n> ${cmd} ${args.join(' ')}`);
  const result = spawnSync(cmd, args, {
    cwd,
    stdio: 'inherit',
    windowsHide: true,
    env: process.env,
  });
  if (result.error) {
    console.error(result.error);
    process.exit(1);
  }
  if (result.status !== 0) {
    process.exit(result.status || 1);
  }
}

console.log('Plugin OS QA pack');
console.log(`root: ${root}`);
console.log(`tests: ${tests.length}`);

run(process.execPath, [path.join(root, 'node_modules', 'jest', 'bin', 'jest.js'), ...tests, '--runInBand']);

// SDK harness
run(process.execPath, [path.join(root, 'packages', 'plugin-sdk', 'scripts', 'harness-check.mjs')]);

console.log('\nPlugin OS QA pack: OK');
