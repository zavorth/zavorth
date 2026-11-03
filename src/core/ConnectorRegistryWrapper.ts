/**
 * Connector Registry Wrapper
 * 
 * Bridge entre legacy ZavorthWebActionConnector e novo ConnectorRegistry.
 * Inicializa plugin system com conectores nativos.
 */

import type {
  ZavorthTransactionConnectorRunInput,
  ZavorthTransactionConnectorRunResult,
  ZavorthTransactionConnectorMode,
  ZavorthTransactionConnectorPayload,
  ZavorthTransactionConnectorPolicySnapshot,
  ZavorthTransactionConnectorRunStatus,
  ZavorthTransactionTypedConnectorDefinition,
} from '../contracts/transaction/ZavorthTransactionConnectorContract.js';
import { ZavorthWebActionConnector } from '../domain/governance/infrastructure/transaction/ZavorthWebActionConnector.js';
import { ZavorthTransactionConnectorRegistryService } from '../domain/governance/infrastructure/transaction/ZavorthTransactionConnectorRegistryService.js';
import { ConnectorPluginManager } from './ConnectorPluginManager.js';
import { loadYamlFile } from '../shared/config/index.js';
import { getGlobalUserCredentialVault } from '../domain/security/vault/UserCredentialVaultService.js';
import { createHash } from 'node:crypto';

export class ConnectorRegistryWrapper {
  private readonly registry: ZavorthTransactionConnectorRegistryService;
  private readonly legacyConnector: ZavorthWebActionConnector;
  private _connectorsRegistered = false;
  private pluginManager: ConnectorPluginManager | null = null;

  constructor() {
    this.registry = new ZavorthTransactionConnectorRegistryService();
    this.legacyConnector = new ZavorthWebActionConnector();
  }

  async initializePluginSystem(rootDir?: string): Promise<void> {
    if (this.pluginManager) return;

    const userConfig = await loadYamlFile<{ connectors: Record<string, any> }>('config/connectors.yaml', { rootDir });
    const vault = getGlobalUserCredentialVault();
    
    this.pluginManager = new ConnectorPluginManager(
      userConfig ?? { connectors: {} },
      vault,
      this.registry
    );
    
    await this.pluginManager.initialize();
  }

  private registerCoreConnectors(): void {
    if (this._connectorsRegistered) return;
    this._connectorsRegistered = true;
  }

  async runConnector(input: ZavorthTransactionConnectorRunInput): Promise<any> {
    const { preview, mode = 'dry-run', connectorId } = input;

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

    return this.legacyConnector.runConnector(input);
  }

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

  getRegistry() {
    return this.registry;
  }

  getLegacyConnector() {
    return this.legacyConnector;
  }

  getPluginManager(): ConnectorPluginManager | null {
    return this.pluginManager;
  }
}

let _wrapperInstance: ConnectorRegistryWrapper | null = null;

export function getConnectorRegistryWrapper(): ConnectorRegistryWrapper {
  if (!_wrapperInstance) {
    _wrapperInstance = new ConnectorRegistryWrapper();
  }
  return _wrapperInstance;
}

export function setConnectorRegistryWrapper(instance: ConnectorRegistryWrapper): void {
  _wrapperInstance = instance;
}

export function resetConnectorRegistryWrapper(): void {
  _wrapperInstance = null;
}

export async function initializeConnectorRegistry(rootDir?: string): Promise<void> {
  const wrapper = getConnectorRegistryWrapper();
  await wrapper.initializePluginSystem(rootDir);
}