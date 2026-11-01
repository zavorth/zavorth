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
import { StripePaymentConnector } from './connectors/StripePaymentConnector.js';
import { SendGridEmailConnector } from './connectors/SendGridEmailConnector.js';
import { Auth0UserConnector } from './connectors/Auth0UserConnector.js';
import { AWSESEmailConnector } from './connectors/AWSESEmailConnector.js';
import { MercadoPagoPaymentConnector } from './connectors/MercadoPagoPaymentConnector.js';
import { KeycloakUserConnector } from './connectors/KeycloakUserConnector.js';
import { createHash } from 'node:crypto';

/**
 * Wrapper that provides the legacy ZavorthWebActionConnector interface
 * while delegating to the new ConnectorRegistry system.
 */
export class ConnectorRegistryWrapper {
  private readonly registry: ReturnType<typeof getConnectorRegistry>;
  private readonly legacyConnector: ZavorthWebActionConnector;
  private _connectorsRegistered = false;

  constructor() {
    this.registry = getConnectorRegistry();
    this.legacyConnector = new ZavorthWebActionConnector();
  }

  /**
   * Registers all core connectors with the registry (lazy initialization)
   */
  private registerCoreConnectors(): void {
    if (this._connectorsRegistered) return;

    // Payment connectors
    this.registry.register(new StripePaymentConnector());
    this.registry.register(new MercadoPagoPaymentConnector());

    // Email connectors
    this.registry.register(new SendGridEmailConnector());
    this.registry.register(new AWSESEmailConnector());

    // Identity connectors
    this.registry.register(new Auth0UserConnector());
    this.registry.register(new KeycloakUserConnector());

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
 * Auto-initializes the connector registry with all core connectors
 * Call this during application bootstrap
 */
export async function initializeConnectorRegistry(): Promise<void> {
  const wrapper = getConnectorRegistryWrapper();
  await wrapper.getRegistry().checkAllHealth();
}