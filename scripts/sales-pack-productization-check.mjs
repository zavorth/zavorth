import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';

const root = process.cwd();

function read(relativePath) {
  const absolutePath = path.join(root, relativePath);
  if (!existsSync(absolutePath)) {
    throw new Error(`Missing required file: ${relativePath}`);
  }
  return readFileSync(absolutePath, 'utf8');
}

function requireIncludes(file, content, markers) {
  const missing = markers.filter((marker) => !content.includes(marker));
  if (missing.length > 0) {
    throw new Error(`${file} missing markers: ${missing.join(', ')}`);
  }
}

const snapshotRouteFile = 'src/ai-gateway/app/api/v2/sales-pack/snapshot/route.ts';
const snapshotRoute = read(snapshotRouteFile);
requireIncludes(snapshotRouteFile, snapshotRoute, ['NextResponse']);

const routeServiceFile = 'src/domain/gateway/application/ZavorthControlCoreRouteService.ts';
const routeService = read(routeServiceFile);
requireIncludes(routeServiceFile, routeService, [
  'SalesPackMvpService',
  'SalesPackBusinessModeService',
  'readBusinessModeIdentity',
  'resolveAuthenticatedIdentity',
  'readSalesPackInboundMessage',
]);

const businessModeServiceFile = 'src/services/SalesPackBusinessModeService.ts';
const businessModeService = read(businessModeServiceFile);
requireIncludes(businessModeServiceFile, businessModeService, [
  'SalesPackBusinessModeService',
  'sales-pack-business-mode-state.json',
  'business-mode-does-not-store-secrets',
  'profileKey',
  'setEnabled',
]);

const contractFile = 'src/contracts/core/SalesPackContract.ts';
const contract = read(contractFile);
requireIncludes(contractFile, contract, [
  'SalesPackInboundMessageInput',
  'SalesPackConversationResult',
  'SalesPackControlPlaneSnapshot',
  'SalesPackControlPlaneAction',
]);

const mvpServiceFile = 'src/domain/ecosystem/application/sales-pack/SalesPackMvpService.ts';
const mvpService = read(mvpServiceFile);
requireIncludes(mvpServiceFile, mvpService, [
  'SalesPackMvpService',
]);

const testFile = 'tests/domain/platform-ecosystem/SalesPackProductizationRoute.test.ts';
const test = read(testFile);
requireIncludes(testFile, test, [
  'serves a control-plane snapshot',
  'processes inbound sales messages',
  'rejects malformed inbound payloads',
]);

const businessHookFile = 'src/ai-gateway/app/(zavorthControl)/control/zavorth-control/components/useZavorthControlSalesPackBusinessMode.ts';
const businessHook = read(businessHookFile);
requireIncludes(businessHookFile, businessHook, [
  'BUSINESS_MODE_STORAGE_KEY',
  '/api/v2/sales-pack/business-mode',
  '/api/v2/sales-pack/snapshot',
  '/api/v2/sales-pack/demo',
  'fetchBusinessModePreference',
  'updateBusinessModePreference',
  'buildBusinessModeIdentityHeaders',
  'buildBusinessModePreferenceUrl',
  'effectiveEnabled',
  'activationReason',
]);

const overviewFile = 'src/ai-gateway/app/(zavorthControl)/control/zavorth-control/components/ZavorthControlOverviewSector.tsx';
const overview = read(overviewFile);
requireIncludes(overviewFile, overview, [
  'Business Mode',
  'Commercial support active',
  'salesPackBusinessMode.effectiveEnabled',
  'salesPackBusinessMode.enable()',
]);

console.log('[sales-pack-productization-check] ok');
