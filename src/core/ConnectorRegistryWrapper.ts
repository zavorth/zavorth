/**
 * Connector Registry Wrapper
 *
 * Provides a bridge between the legacy ZavorthWebActionConnector and the new
 * ConnectorRegistry system. Allows gradual migration without breaking existing code.
 */

import type {
  ZavorthTransactionConnectorRunInput,
  ZavorthTransactionConnectorRunResult,
  ZavorthTransactionConnectorMode,
  ZavorthTransactionConnectorPayload,
  ZavorthTransactionConnectorPolicySnapshot,
  ZavorthTransactionConnectorRunStatus,
  ZavorthTransactionTypedConnectorDefinition,
} from '../../contracts/transaction/ZavorthTransactionConnectorContract.js';
import { ZavorthWebActionConnector } from '../domain/governance/infrastructure/transaction/ZavorthWebActionConnector.js';
import { getConnectorRegistry } from '../core/ConnectorRegistry.js';
import { ConnectorPluginManager } from './ConnectorPluginManager.js';
import { loadYamlFile } from '../shared/config/index.js';
import { UserCredentialVaultService } from '../domain/security/vault/UserCredentialVaultService.js';
import { createHash } from 'node:crypto';

/**
 * Wrapper that provides the legacy ZavorthWebActionConnector interface
 * while delegating to the new ConnectorRegistry system.
 */
export class ConnectorRegistryWrapper {
  private readonly registry: ReturnType<typeof getConnectorRegistry>;
  private readonly legacyConnector: ZavorthWebActionConnector;
  private _connectorsRegistered = false;
  private pluginManager: ConnectorPluginManager | null = null;

  constructor() {
    this.registry = getConnectorRegistry();
    this.legacyConnector = new ZavorthWebActionConnector();
  }

  /**
   * Initialize the plugin-based connector system
   */
  async initializePluginSystem(): Promise<void> {
    if (this.pluginManager) return;

    // Load user config
    const userConfig = await loadYamlFile<{ connectors: Record<string, any> }>('config/connectors.yaml');
    
    // Initialize vault
    const vault = UserCredentialVaultService.getInstance();
    
    // Create and initialize plugin manager
    this.pluginManager = new ConnectorPluginManager(
      userConfig ?? { connectors: {} },
      vault,
      this.registry
    );
    
    await this.pluginManager.initialize();
  }

  /**
   * Registers all core connectors with the registry (lazy initialization)
   * @deprecated Use initializePluginSystem() instead
   */
  private registerCoreConnectors(): void {
    if (this._connectorsRegistered) return;

    // This is now handled by the plugin system
    // Kept for backward compatibility
    this._connectorsRegistered = true;
  }

  /**
   * Runs a connector action using the new registry system
   */
  async runConnector(input: ZavorthTransactionConnectorRunInput): Promise<any> {
    const { preview, mode = 'dry-run', connectorId } = input;

    // If a specific connector is requested, use it
    if (connectorId) {
      const connector = this.registry.get(connectorId);
      if (connector) {
        const action = {
          type: preview.actionKind,
          actionKind: preview.actionKind,
          payload: preview,
          metadata: {
            id: preview.id,
            idempotencyKey: `idem_${createHash('sha256').update(preview.id).digest('hex').slice(0, 12)}`,
            priority: 'normal' as const,
            timeoutMs: 30000,
          },
        };

        const result = await this.registry.execute(action);
        return this.mapToLegacyResult(result, preview, mode);
      }
    }

    // Otherwise, use the legacy connector for backward compatibility
    return this.legacyConnector.runConnector(input);
  }

  /**
   * Maps new registry result to legacy format
   */
  private mapToLegacyResult(
    result: any,
    preview: any,
    mode: ZavorthTransactionConnectorMode
  ): any {
    return {
      version: 'zavorth-transaction-connector/gate-4',
      id: `run_${createHash('sha256').update(`${preview.id}:${new Date().toISOString()}`).digest('hex').slice(0, 16)}`,
      createdAt: new Date().toISOString(),
      status: result.success ? 'dryRun' : 'blocked',
      mode,
      connector: {
        id: 'zavorth.connector.web-action.typed',
        kind: 'web-action',
        displayName: 'Zavorth Web & Administrative Action Connector',
        trusted: true,
        enabled: true,
        supportedModes: ['dry-run', 'sandbox', 'live'],
        supportsLive: true,
        rawSecretsAccepted: false,
        credentialMode: 'future-vault-ref',
        requiresApprovalFor: ['purchase-submit', 'subscription-create', 'payment-submit'],
        notes: ['Autonomous form filling and administrative submission connector with dry-run preflight inspection.'],
      },
      previewId: preview.id,
      approvalId: preview.approval?.approvalId,
      approvalEntryId: preview.approvalEntry?.id,
      actionKind: preview.actionKind,
      targetLabel: preview.target?.label ?? '',
      connectorKind: 'web-action',
      payload: {
        method: 'POST',
        operation: preview.actionKind,
        target: {
          kind: 'web-portal',
          label: preview.target?.label ?? '',
        },
        conditions: preview.conditions?.map((c: any) => c.summary) ?? [],
        idempotencyKey: `idem_${createHash('sha256').update(preview.id).digest('hex').slice(0, 12)}`,
        redacted: true,
        rawSecretPresent: false,
      },
      policy: {
        policyStatus: 'review-required',
        riskLevel: preview.risk,
        approvalStatus: 'pending',
        approvalRequired: true,
        trustedConnectorRequired: true,
        typedConnectorRequired: true,
        requiredControls: ['hitl-human-approval', 'form-field-dry-run-inspection'],
        blockers: mode === 'live' ? ['Live web action requires signed human approval'] : [],
      },
      blockers: mode === 'live' ? ['Live web action requires signed human approval'] : [],
      receipts: [],
      externalSideEffects: false,
      liveActionApplied: false,
      liveExecutionAuthorized: false,
      executableNow: false,
      nextSteps: [
        'Perform dry-run inspection of portal form fields',
        'Request human approval card if sensitive data or financial values are present',
        'Execute only after dual-key authorization',
      ],
    };
  }

  /**
   * Gets the underlying connector registry
   */
  getRegistry() {
    return this.registry;
  }

  /**
   * Gets the legacy connector for backward compatibility
   */
  getLegacyConnector() {
    return this.legacyConnector;
  }

  /**
   * Gets the plugin manager instance
   */
  getPluginManager(): ConnectorPluginManager | null {
    return this.pluginManager;
  }
}

/**
 * Singleton instance
 */
let _wrapperInstance: ConnectorRegistryWrapper | null = null;

/**
 * Gets the global connector registry wrapper instance
 */
export function getConnectorRegistryWrapper(): ConnectorRegistryWrapper {
  if (!_wrapperInstance) {
    _wrapperInstance = new ConnectorRegistryWrapper();
  }
  return _wrapperInstance;
}

/**
 * Sets the global instance (for testing)
 */
export function setConnectorRegistryWrapper(instance: ConnectorRegistryWrapper): void {
  _wrapperInstance = instance;
}

/**
 * Resets the global instance (for testing)
 */
export function resetConnectorRegistryWrapper(): void {
  _wrapperInstance = null;
}

/**
 * Initializes the connector registry with plugin system
 * Call this during application bootstrap
 */
export async function initializeConnectorRegistry(): Promise<void> {
  const wrapper = getConnectorRegistryWrapper();
  await wrapper.initializePluginSystem();
  await wrapper.getRegistry().checkAllHealth();
}