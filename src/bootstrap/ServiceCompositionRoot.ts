import { ServiceRegistry } from './ServiceRegistry.js';
import { ServiceTokens } from './ServiceTokens.js';
import { SecurityAuditLogger } from '../domain/security/application/services/SecurityAuditLogger.js';
import { applyServiceDefaults } from './composition/serviceDefaults.js';
import { loadYamlBootOverlay, mergeOverlayIntoEnv } from './composition/yamlBootOverlay.js';
import { MessageActionRegistry } from '../domain/surface/application/surface-response/MessageActionRegistry.js';
import { TaskLifecycleAffordanceService } from '../domain/surface/application/surface-affordance/TaskLifecycleAffordanceService.js';
import { SurfaceAffordancePortRegistry } from '../domain/surface/application/surface-affordance/SurfaceReactionPort.js';
import { ChannelCapabilityEvidenceStore } from '../domain/channels/application/capabilities/ChannelCapabilityEvidenceStore.js';
import { RuntimeCapabilityStateTracker } from '../domain/governance/infrastructure/lifecycle/RuntimeCapabilityStateTracker.js';
import { getSystemLifecycleBus } from '../domain/governance/infrastructure/lifecycle/SystemLifecycleBus.js';
import { registerOperatorSurfaceFactories } from './operatorSurfaceFactories.js';
import { registerCanonicalDecisionAndTelemetryServices } from './decisionAndTelemetryComposition.js';

export class ServiceCompositionRoot {
  private static bootstrapped = false;

  private constructor() {
    // Prevent instantiation
  }

  /**
   * Initializes and registers the stable core services of Zavorth.
   * This method is idempotent; subsequent calls will be safe and do nothing if already bootstrapped.
   */
  public static bootstrap(): void {
    if (this.bootstrapped) {
      return;
    }

    // Environment-derived startup defaults + declarative zavorth.yml boot overlay.
    const { overlay } = loadYamlBootOverlay();
    if (!ServiceRegistry.has(ServiceTokens.BootOverlayConfig)) {
      ServiceRegistry.register(ServiceTokens.BootOverlayConfig, overlay);
    }
    applyServiceDefaults(mergeOverlayIntoEnv(process.env, overlay));

    // Initialize the SecurityAuditLogger
    // Note: SecurityAuditLogger is stable, non-secret-bearing, and low-risk.
    if (!ServiceRegistry.has(ServiceTokens.SecurityAuditLogger)) {
      const securityAuditLogger = new SecurityAuditLogger();
      ServiceRegistry.register(ServiceTokens.SecurityAuditLogger, securityAuditLogger);
    }

    // Governed surface singletons enter the container as disposable
    // registrations: their lifecycle (SQLite handles, port maps) is owned by
    // bootstrap teardown, not by process-wide statics.
    if (!ServiceRegistry.has(ServiceTokens.MessageActionRegistry)) {
      ServiceRegistry.register(ServiceTokens.MessageActionRegistry, MessageActionRegistry.getInstance());
    }
    if (!ServiceRegistry.has(ServiceTokens.TaskLifecycleAffordanceService)) {
      ServiceRegistry.register(
        ServiceTokens.TaskLifecycleAffordanceService,
        TaskLifecycleAffordanceService.getInstance(),
      );
    }
    if (!ServiceRegistry.has(ServiceTokens.SurfaceAffordancePortRegistry)) {
      const registry = SurfaceAffordancePortRegistry.getInstance();
      ServiceRegistry.registerDisposable(
        ServiceTokens.SurfaceAffordancePortRegistry,
        registry,
        () => registry.clear(),
      );
    }
    if (!ServiceRegistry.has(ServiceTokens.ChannelCapabilityEvidenceStore)) {
      const store = ChannelCapabilityEvidenceStore.getInstance();
      ServiceRegistry.registerDisposable(
        ServiceTokens.ChannelCapabilityEvidenceStore,
        store,
        () => store.close(),
      );
    }
    if (!ServiceRegistry.has(ServiceTokens.RuntimeCapabilityStateTracker)) {
      const tracker = new RuntimeCapabilityStateTracker({ lifecycleBus: getSystemLifecycleBus() });
      tracker.start();
      ServiceRegistry.registerDisposable(
        ServiceTokens.RuntimeCapabilityStateTracker,
        tracker,
        () => tracker.stop(),
      );
    }

    registerCanonicalDecisionAndTelemetryServices({
      decisionDbPath: process.env.NODE_ENV === 'test' ? ':memory:' : undefined,
    });
    registerOperatorSurfaceFactories();

    this.bootstrapped = true;
  }

  /**
   * Resets the bootstrapped state flag for tests.
   */
  public static resetForTests(): void {
    if (process.env.NODE_ENV !== 'test') {
      throw new Error('resetForTests is only allowed in test environment');
    }
    this.bootstrapped = false;
  }
}
