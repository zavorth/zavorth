import path from 'node:path';
import { ServiceRegistry } from './ServiceRegistry.js';
import { ServiceTokens } from './ServiceTokens.js';
import { SqliteDecisionStore } from '../domain/decisions/infrastructure/SqliteDecisionStore.js';
import { DecisionEventBus } from '../domain/decisions/infrastructure/DecisionEventBus.js';
import { DecisionService } from '../domain/decisions/application/DecisionService.js';
import { TelemetryLedgerService } from '../domain/governance/infrastructure/telemetry/TelemetryLedgerService.js';
import { ZavorthTelemetryLedgerService } from '../domain/observability/application/ZavorthTelemetryLedgerService.js';
import { DesktopBillingBridgeService } from '../domain/surface/infrastructure/adapters/desktop-bridge/DesktopBillingBridgeService.js';
import { ValueHubApprovalIntegrationService } from '../domain/value-hub/chat/ValueHubApprovalIntegrationService.js';
import { SqliteValueHubStore } from '../domain/value-hub/infrastructure/SqliteValueHubStore.js';
import { DisposableVirtualCardService } from '../domain/governance/infrastructure/transaction/DisposableVirtualCardService.js';
import { PixMultiSurfaceNegotiator } from '../domain/value-hub/chat/PixMultiSurfaceNegotiator.js';
import { getUnifiedApprovalHarness } from '../domain/governance/infrastructure/approvals/UnifiedApprovalHarnessService.js';

export interface CanonicalDecisionAndTelemetryOptions {
  readonly decisionDbPath?: string;
  readonly valueHubDbPath?: string;
}

export function registerCanonicalDecisionAndTelemetryServices(
  options: CanonicalDecisionAndTelemetryOptions = {},
): void {
  const decisionDbPath =
    options.decisionDbPath || path.join(process.cwd(), 'data', 'runtime', 'decisions.sqlite');

  if (!ServiceRegistry.has(ServiceTokens.DecisionStore)) {
    const store = new SqliteDecisionStore(decisionDbPath);
    ServiceRegistry.registerDisposable(
      ServiceTokens.DecisionStore,
      store,
      () => store.close(),
    );
  }

  if (!ServiceRegistry.has(ServiceTokens.DecisionService)) {
    const store = ServiceRegistry.get(ServiceTokens.DecisionStore);
    const eventBus = new DecisionEventBus(store);
    const decisionService = new DecisionService({ store, eventBus });
    ServiceRegistry.register(ServiceTokens.DecisionService, decisionService);
  }

  if (!ServiceRegistry.has(ServiceTokens.TelemetryLedgerService)) {
    const ledger = new TelemetryLedgerService();
    ServiceRegistry.register(ServiceTokens.TelemetryLedgerService, ledger);
  }

  if (!ServiceRegistry.has(ServiceTokens.ZavorthTelemetryLedgerService)) {
    const telemetryLedger = new ZavorthTelemetryLedgerService();
    ServiceRegistry.register(ServiceTokens.ZavorthTelemetryLedgerService, telemetryLedger);
  }

  if (!ServiceRegistry.has(ServiceTokens.DesktopBillingBridgeService)) {
    const canonicalLedger = ServiceRegistry.get(ServiceTokens.TelemetryLedgerService);
    const billingBridge = new DesktopBillingBridgeService(undefined, canonicalLedger);
    ServiceRegistry.register(ServiceTokens.DesktopBillingBridgeService, billingBridge);
  }

  if (!ServiceRegistry.has(ServiceTokens.ValueHubApprovalIntegrationService)) {
    const valueHub = new ValueHubApprovalIntegrationService({
      harnessService: getUnifiedApprovalHarness(),
      decisionService: ServiceRegistry.get(ServiceTokens.DecisionService),
    });
    ServiceRegistry.register(ServiceTokens.ValueHubApprovalIntegrationService, valueHub);
  }

  const valueHubDbPath =
    options.valueHubDbPath ||
    (options.decisionDbPath === ':memory:'
      ? ':memory:'
      : path.join(process.cwd(), 'data', 'runtime', 'value-hub.sqlite'));

  if (!ServiceRegistry.has(ServiceTokens.ValueHubStore)) {
    const valueHubStore = new SqliteValueHubStore(valueHubDbPath);
    ServiceRegistry.registerDisposable(
      ServiceTokens.ValueHubStore,
      valueHubStore,
      () => valueHubStore.close(),
    );
  }

  if (!ServiceRegistry.has(ServiceTokens.DisposableVirtualCardService)) {
    ServiceRegistry.register(
      ServiceTokens.DisposableVirtualCardService,
      new DisposableVirtualCardService(),
    );
  }

  if (!ServiceRegistry.has(ServiceTokens.PixMultiSurfaceNegotiator)) {
    ServiceRegistry.register(
      ServiceTokens.PixMultiSurfaceNegotiator,
      new PixMultiSurfaceNegotiator(),
    );
  }
}
