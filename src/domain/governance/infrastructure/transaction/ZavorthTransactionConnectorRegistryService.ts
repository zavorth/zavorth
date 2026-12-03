import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import {
  ZAVORTH_TRANSACTION_REAL_MONEY_ACTIONS,
} from '../../../../contracts/transaction/ZavorthTransactionPlaneContract.js';
import {
  buildZavorthTransactionConnectorContractSnapshot,
  ZAVORTH_TRANSACTION_CONNECTOR_CONTRACT_VERSION,
  type ZavorthTransactionConnectorContractSnapshot,
  type ZavorthTransactionConnectorMode,
  type ZavorthTransactionConnectorPayload,
  type ZavorthTransactionConnectorPolicySnapshot,
  type ZavorthTransactionConnectorRunInput,
  type ZavorthTransactionConnectorRunResult,
  type ZavorthTransactionConnectorRunStatus,
  type ZavorthTransactionTypedConnectorDefinition,
} from '../../../../contracts/transaction/ZavorthTransactionConnectorContract.js';
import { isAllowedZavorthTransactionCredentialRef } from '../../application/services/ZavorthTransactionCredentialRefService.js';

import type {
  ZavorthTransactionActionKind,
  ZavorthValueRailAdapter,
  ZavorthValueRailActionInput,
  ZavorthValueRailActionResult,
  ValueTransactionIntent,
  ValueRailRehearseResult,
} from '../../../../contracts/transaction/ZavorthTransactionPlaneContract.js';

import type {
  ZavorthTransactionApprovalLedgerEntry,
} from '../../../../contracts/transaction/ZavorthTransactionApprovalContract.js';
import type {
  ZavorthTransactionPreview,
} from '../../../../contracts/transaction/ZavorthTransactionPreviewContract.js';
import {
  type ZavorthPaymentConnector,
  NeedsConnectorError,
} from '../../../../contracts/transaction/ZavorthPaymentConnectorContract.js';
import {
  ValueRailGrantService,
  getGlobalValueRailGrantService,
} from '../../grants/ValueRailGrantService.js';
import { TransactionCredentialResolverService } from './TransactionCredentialResolverService.js';
import {
  DynamicBankCatalogRegistry,
  getGlobalDynamicBankCatalogRegistry,
  type RegisterDynamicRailResult,
} from './dynamic/DynamicBankCatalogRegistry.js';
import {
  WEB_ACTION_TYPED_CONNECTOR_DEFINITION,
} from './webActionConnectorDefinition.js';
import {
  ZavorthWebActionConnector,
  getGlobalWebActionConnector,
} from './ZavorthWebActionConnector.js';


const DEFAULT_CONNECTORS: readonly ZavorthTransactionTypedConnectorDefinition[] = [
  {
    id: 'zavorth.connector.market-data.typed',
    kind: 'market-data',
    displayName: 'Zavorth Typed Market Data Simulator',
    trusted: true,
    enabled: true,
    supportedModes: ['dry-run', 'sandbox'],
    supportsLive: false,
    rawSecretsAccepted: false,
    credentialMode: 'none',
    requiresApprovalFor: [],
    notes: ['Read-only observation connector for quotes, prices and monitoring previews.'],
  },
  {
    id: 'zavorth.connector.commerce.typed',
    kind: 'commerce',
    displayName: 'Zavorth Typed Commerce Adapter',
    trusted: true,
    enabled: true,
    supportedModes: ['dry-run', 'sandbox', 'live'],
    supportsLive: true,
    rawSecretsAccepted: false,
    credentialMode: 'future-vault-ref',
    requiresApprovalFor: ['purchase-submit', 'api-credit-purchase'],
    notes: ['Commerce checkout and purchase adapter activated dynamically by credentials.'],
  },
  {
    id: 'zavorth.connector.payment.typed',
    kind: 'payment',
    displayName: 'Zavorth Typed Payment Adapter',
    trusted: true,
    enabled: true,
    supportedModes: ['dry-run', 'sandbox', 'live'],
    supportsLive: true,
    rawSecretsAccepted: false,
    credentialMode: 'future-vault-ref',
    requiresApprovalFor: ['payment-submit', 'refund-request', 'mandate-create', 'mandate-revoke'],
    notes: ['Live payment connector activated dynamically by credentials and governed by GrantKernel.'],
  },
  {
    id: 'zavorth.connector.exchange.typed',
    kind: 'exchange',
    displayName: 'Zavorth Typed Exchange Adapter',
    trusted: true,
    enabled: true,
    supportedModes: ['dry-run', 'paper', 'live'],
    supportsLive: true,
    rawSecretsAccepted: false,
    credentialMode: 'future-vault-ref',
    requiresApprovalFor: ['trade-order', 'trade-cancel'],
    notes: ['Trade execution adapter activated dynamically by credentials.'],
  },
  {
    id: 'zavorth.connector.fx.typed',
    kind: 'currency-exchange',
    displayName: 'Zavorth Typed FX Adapter',
    trusted: true,
    enabled: true,
    supportedModes: ['dry-run', 'sandbox', 'live'],
    supportsLive: true,
    rawSecretsAccepted: false,
    credentialMode: 'future-vault-ref',
    requiresApprovalFor: ['currency-conversion'],
    notes: ['Currency conversion adapter activated dynamically by credentials.'],
  },
  {
    id: 'zavorth.connector.subscription.typed',
    kind: 'subscription',
    displayName: 'Zavorth Typed Subscription Adapter',
    trusted: true,
    enabled: true,
    supportedModes: ['dry-run', 'sandbox', 'live'],
    supportsLive: true,
    rawSecretsAccepted: false,
    credentialMode: 'future-vault-ref',
    requiresApprovalFor: ['subscription-create', 'subscription-cancel'],
    notes: ['Subscription lifecycle adapter activated dynamically by credentials.'],
  },
  {
    id: 'zavorth.connector.wallet.owner-gated',
    kind: 'wallet',
    displayName: 'Zavorth Owner-Gated Wallet Simulator',
    trusted: false,
    enabled: false,
    supportedModes: ['dry-run'],
    supportsLive: false,
    rawSecretsAccepted: false,
    credentialMode: 'vault-ref-required',
    requiresApprovalFor: ['asset-transfer', 'asset-withdrawal'],
    notes: ['Wallet value movement remains disabled until an owner-gated future phase.'],
  },
  WEB_ACTION_TYPED_CONNECTOR_DEFINITION,
];

type ConnectorRuntime = {
  connectors?: readonly ZavorthTransactionTypedConnectorDefinition[];
  now?: () => Date;
  grantService?: ValueRailGrantService;
  dynamicCatalogRegistry?: DynamicBankCatalogRegistry;
};

export class ZavorthTransactionConnectorRegistryService {
  private readonly connectors: readonly ZavorthTransactionTypedConnectorDefinition[];
  private readonly now: () => Date;
  private readonly grantService: ValueRailGrantService;
  private readonly dynamicCatalogRegistry: DynamicBankCatalogRegistry;
  private readonly paymentConnectors = new Map<string, ZavorthPaymentConnector>();
  private static readonly globalPaymentConnectors = new Map<string, ZavorthPaymentConnector>();

  public constructor(runtime: ConnectorRuntime = {}) {
    this.connectors = runtime.connectors ?? DEFAULT_CONNECTORS;
    this.now = runtime.now ?? (() => new Date());
    this.grantService = runtime.grantService ?? getGlobalValueRailGrantService();
    this.dynamicCatalogRegistry = runtime.dynamicCatalogRegistry ?? getGlobalDynamicBankCatalogRegistry();
    this.autoLoadCatalogBanks();
  }

  public getGrantService(): ValueRailGrantService {
    return this.grantService;
  }

  public registerPaymentConnector(connector: ZavorthPaymentConnector): void {
    this.paymentConnectors.set(connector.id, connector);
    ZavorthTransactionConnectorRegistryService.globalPaymentConnectors.set(connector.id, connector);
  }

  public registerDynamicRail(manifestRaw: unknown): RegisterDynamicRailResult {
    const result = this.dynamicCatalogRegistry.registerDynamicRail(manifestRaw);
    if (result.success && result.adapter) {
      this.registerValueRailAdapter(result.adapter);
    }
    return result;
  }

  public getDynamicBankCatalogRegistry(): DynamicBankCatalogRegistry {
    return this.dynamicCatalogRegistry;
  }

  private autoLoadCatalogBanks(): void {
    const defaultCatalogPath = path.resolve('src/domain/governance/infrastructure/transaction/catalogs/banks');
    if (fs.existsSync(defaultCatalogPath)) {
      this.dynamicCatalogRegistry.loadFromDirectory(defaultCatalogPath);
    }
  }

  public getWebActionConnector(): ZavorthWebActionConnector {
    return getGlobalWebActionConnector();
  }

  public hasPaymentConnector(): boolean {
    return this.paymentConnectors.size > 0 || ZavorthTransactionConnectorRegistryService.globalPaymentConnectors.size > 0;
  }

  public getPaymentConnector(id?: string): ZavorthPaymentConnector {
    if (id) {
      const connector =
        this.paymentConnectors.get(id) ??
        ZavorthTransactionConnectorRegistryService.globalPaymentConnectors.get(id);
      if (!connector) {
        throw new NeedsConnectorError(`Payment connector with ID "${id}" is not configured`);
      }
      return connector;
    }
    const first =
      this.paymentConnectors.values().next().value ??
      ZavorthTransactionConnectorRegistryService.globalPaymentConnectors.values().next().value;
    if (!first) {
      throw new NeedsConnectorError('No payment connector is currently configured or registered');
    }
    return first;
  }

  private readonly valueRailAdapters = new Map<string, ZavorthValueRailAdapter>();
  private static readonly globalValueRailAdapters = new Map<string, ZavorthValueRailAdapter>();

  public static clearGlobalValueRailAdapters(): void {
    this.globalValueRailAdapters.clear();
  }

  public clearValueRailAdapters(): void {
    this.valueRailAdapters.clear();
    ZavorthTransactionConnectorRegistryService.globalValueRailAdapters.clear();
  }

  public registerValueRailAdapter(adapter: ZavorthValueRailAdapter): void {
    this.valueRailAdapters.set(adapter.id, adapter);
    ZavorthTransactionConnectorRegistryService.globalValueRailAdapters.set(adapter.id, adapter);
  }

  public getValueRailAdapter(id: string): ZavorthValueRailAdapter | undefined {
    return (
      this.valueRailAdapters.get(id) ??
      ZavorthTransactionConnectorRegistryService.globalValueRailAdapters.get(id) ??
      this.dynamicCatalogRegistry.getRail(id)
    );
  }

  public listValueRailAdapters(): readonly ZavorthValueRailAdapter[] {
    const combined = new Map<string, ZavorthValueRailAdapter>();
    for (const [id, adapter] of ZavorthTransactionConnectorRegistryService.globalValueRailAdapters) {
      combined.set(id, adapter);
    }
    for (const [id, adapter] of this.valueRailAdapters) {
      combined.set(id, adapter);
    }
    for (const adapter of this.dynamicCatalogRegistry.listRails()) {
      if (!combined.has(adapter.id)) {
        combined.set(adapter.id, adapter);
      }
    }
    return Array.from(combined.values());
  }

  public findValueRailAdapterForAction(
    actionKind: ZavorthTransactionActionKind,
    preferredAdapterId?: string,
  ): ZavorthValueRailAdapter | undefined {
    if (preferredAdapterId) {
      const specific = this.getValueRailAdapter(preferredAdapterId);
      if (specific && specific.supportedActions.includes(actionKind)) {
        return specific;
      }
    }

    const explicit = Array.from(this.valueRailAdapters.values()).find((adapter) =>
      adapter.supportedActions.includes(actionKind),
    );
    if (explicit) {
      return explicit;
    }

    const global = Array.from(
      ZavorthTransactionConnectorRegistryService.globalValueRailAdapters.values(),
    ).find((adapter) => adapter.supportedActions.includes(actionKind));
    if (global) {
      return global;
    }

    return this.dynamicCatalogRegistry
      .listRails()
      .find((adapter) => adapter.supportedActions.includes(actionKind));
  }

  public async rehearseValueRailAction(
    intent: ValueTransactionIntent,
    preferredAdapterId?: string,
  ): Promise<ValueRailRehearseResult> {
    const grantToken = intent.grantToken ?? (typeof intent.metadata?.grantId === 'string' ? intent.metadata.grantId : undefined);
    if (grantToken) {
      const grant = this.grantService.resolveGrant(grantToken);
      if (!grant) {
        return {
          viable: false,
          estimatedFee: 0,
          feeCurrency: intent.currency,
          balanceSufficient: false,
          networkHealthy: false,
          simulatedAt: this.now().toISOString(),
          error: `Grant mandate "${grantToken}" not found in registry.`,
        };
      }
      const grantCheck = this.grantService.checkGrantViability(grant, intent.amount, intent.currency, this.now());
      if (!grantCheck.viable) {
        return {
          viable: false,
          estimatedFee: 0,
          feeCurrency: intent.currency,
          balanceSufficient: false,
          networkHealthy: true,
          simulatedAt: this.now().toISOString(),
          error: grantCheck.error ?? `Grant mandate "${grantToken}" viability check failed.`,
        };
      }
    }

    const adapterId = preferredAdapterId ?? (typeof intent.metadata?.adapterId === 'string' ? intent.metadata.adapterId : undefined);
    const adapter = this.findValueRailAdapterForAction(intent.actionKind, adapterId);
    if (!adapter) {
      return {
        viable: false,
        estimatedFee: 0,
        feeCurrency: intent.currency,
        balanceSufficient: false,
        networkHealthy: false,
        simulatedAt: this.now().toISOString(),
        error: `No registered value rail adapter supports action kind "${intent.actionKind}".`,
      };
    }

    return adapter.rehearse(intent);
  }

  public async executeValueRailAction(
    input: ZavorthValueRailActionInput,
    options?: { skipRehearsal?: boolean; preferredAdapterId?: string },
  ): Promise<ZavorthValueRailActionResult> {
    const grantToken = input.grantToken ?? (typeof input.metadata?.grantId === 'string' ? input.metadata.grantId : undefined);
    let resolvedGrant = grantToken ? this.grantService.resolveGrant(grantToken) : undefined;
    if (grantToken && !resolvedGrant) {
      return {
        success: false,
        transactionId: `tx-grant-not-found-${Date.now()}`,
        actionKind: input.actionKind,
        amount: input.amount,
        currency: input.currency,
        railType: 'plugin',
        receiptHash: '',
        executedAt: this.now().toISOString(),
        error: `Grant mandate "${grantToken}" not found for execution.`,
      };
    }

    if (resolvedGrant) {
      const viability = this.grantService.checkGrantViability(resolvedGrant, input.amount, input.currency, this.now());
      if (!viability.viable) {
        return {
          success: false,
          transactionId: `tx-grant-exhausted-${Date.now()}`,
          actionKind: input.actionKind,
          amount: input.amount,
          currency: input.currency,
          railType: 'plugin',
          receiptHash: '',
          executedAt: this.now().toISOString(),
          error: viability.error ?? `Grant mandate "${resolvedGrant.grantId}" cannot be consumed.`,
        };
      }
    }

    const adapterId = options?.preferredAdapterId ?? (typeof input.metadata?.adapterId === 'string' ? input.metadata.adapterId : undefined);
    const adapter = this.findValueRailAdapterForAction(input.actionKind, adapterId);
    if (!adapter) {
      return {
        success: false,
        transactionId: `tx-failed-${Date.now()}`,
        actionKind: input.actionKind,
        amount: input.amount,
        currency: input.currency,
        railType: 'plugin',
        receiptHash: '',
        executedAt: this.now().toISOString(),
        error: `No registered value rail adapter supports action kind "${input.actionKind}".`,
      };
    }

    let rehearsalResult: ValueRailRehearseResult | undefined;
    if (!options?.skipRehearsal) {
      rehearsalResult = await adapter.rehearse({
        actionKind: input.actionKind,
        amount: input.amount,
        currency: input.currency,
        recipient: input.recipient,
        bucketId: input.bucketId,
        mcc: input.mcc,
        domainOrAddress: input.domainOrAddress,
        description: input.description,
        metadata: input.metadata,
        approvalToken: input.approvalToken,
        leaseId: input.leaseId,
        grantToken: input.grantToken,
      });

      if (!rehearsalResult.viable || !rehearsalResult.balanceSufficient || !rehearsalResult.networkHealthy) {
        return {
          success: false,
          transactionId: `tx-rehearse-failed-${Date.now()}`,
          actionKind: input.actionKind,
          amount: input.amount,
          currency: input.currency,
          railType: adapter.railType,
          receiptHash: '',
          executedAt: this.now().toISOString(),
          declaredFeeHint: adapter.declaredFeeHint,
          realFee: rehearsalResult.estimatedFee,
          feeCurrency: rehearsalResult.feeCurrency,
          rehearsalQuoteId: rehearsalResult.quoteId,
          error: rehearsalResult.error ?? 'Rehearsal simulation rejected transaction (insufficient balance or unhealthy network).',
        };
      }
    }

    const result = await adapter.executeAction(input);

    let updatedGrantRecord: { grantId: string; status: string; usedAmount: number; usedOperations?: number } | undefined;
    if (result.success && resolvedGrant) {
      const updated = this.grantService.consumeGrant(resolvedGrant.grantId, input.amount, this.now());
      updatedGrantRecord = {
        grantId: updated.grantId,
        status: updated.status,
        usedAmount: updated.budget.usedAmount,
        usedOperations: updated.budget.usedOperations,
      };
    }

    const receiptPayload = JSON.stringify({
      ...result,
      adapterId: adapter.id,
      declaredFeeHint: adapter.declaredFeeHint,
      realFee: rehearsalResult?.estimatedFee ?? result.realFee,
      feeCurrency: rehearsalResult?.feeCurrency ?? result.feeCurrency,
      rehearsalQuoteId: rehearsalResult?.quoteId ?? result.rehearsalQuoteId,
      ...(updatedGrantRecord ? { grant: updatedGrantRecord } : {}),
      timestamp: this.now().toISOString(),
    });
    const receiptHash = createHash('sha256').update(receiptPayload).digest('hex');

    return {
      ...result,
      declaredFeeHint: adapter.declaredFeeHint,
      realFee: rehearsalResult?.estimatedFee ?? result.realFee,
      feeCurrency: rehearsalResult?.feeCurrency ?? result.feeCurrency,
      rehearsalQuoteId: rehearsalResult?.quoteId ?? result.rehearsalQuoteId,
      receiptHash,
    };
  }

  public buildSnapshot(): ZavorthTransactionConnectorContractSnapshot {
    return buildZavorthTransactionConnectorContractSnapshot([...this.connectors]);
  }

  public listConnectors(): ZavorthTransactionTypedConnectorDefinition[] {
    return [...this.connectors];
  }

  public findConnector(input: {
    connectorId?: string;
    preview: ZavorthTransactionPreview;
  }): ZavorthTransactionTypedConnectorDefinition | null {
    if (input.connectorId) {
      return this.connectors.find((connector) => connector.id === input.connectorId) ?? null;
    }
    return this.connectors.find((connector) => connector.kind === input.preview.connector.kind) ?? null;
  }

  public run(input: ZavorthTransactionConnectorRunInput): ZavorthTransactionConnectorRunResult {
    const now = input.now ?? this.now();
    const mode = input.mode ?? 'dry-run';
    const connector = this.findConnector({
      connectorId: input.connectorId,
      preview: input.preview,
    });
    const credentialRef = sanitizeCredentialRef(input.credentialRef ?? null);
    const blockers = buildBlockers(input.preview, connector, mode, input.approvalEntry ?? null, credentialRef);
    const status: ZavorthTransactionConnectorRunStatus = blockers.length > 0 ? 'blocked' : 'dryRun';
    const payload = status === 'dryRun'
      ? buildPayload(input.preview, mode, credentialRef.value)
      : null;
    const policy = buildPolicySnapshot(input.preview, input.approvalEntry ?? null);
    const result: ZavorthTransactionConnectorRunResult = {
      version: ZAVORTH_TRANSACTION_CONNECTOR_CONTRACT_VERSION,
      id: buildRunId(input.preview, connector?.id ?? 'missing', mode, now),
      createdAt: now.toISOString(),
      status,
      mode,
      connector,
      previewId: input.preview.id,
      ...(input.preview.approval.approvalId ? { approvalId: input.preview.approval.approvalId } : {}),
      ...(input.approvalEntry?.id ? { approvalEntryId: input.approvalEntry.id } : {}),
      actionKind: input.preview.intent.actionKind,
      targetLabel: input.preview.intent.target.label,
      connectorKind: input.preview.connector.kind,
      payload,
      policy,
      blockers,
      receipts: buildReceipts(status, connector, mode, input.approvalEntry ?? null),
      externalSideEffects: false,
      liveActionApplied: false,
      liveExecutionAuthorized: false,
      executableNow: false,
      nextSteps: buildNextSteps(status, blockers),
    };

    return result;
  }

  public renderReport(result: ZavorthTransactionConnectorRunResult): string {
    return [
      '[transaction-connector] Connector registry typed connector dry-run',
      `[transaction-connector] status: ${result.status}`,
      `[transaction-connector] mode: ${result.mode}`,
      `[transaction-connector] connector: ${result.connector?.id ?? 'missing'}`,
      `[transaction-connector] action: ${result.actionKind}`,
      `[transaction-connector] target: ${result.targetLabel}`,
      `[transaction-connector] approval: ${result.approvalId ?? 'none'} (${result.policy.approvalStatus})`,
      `[transaction-connector] payload: ${result.payload ? result.payload.method : 'none'}`,
      `[transaction-connector] external-side-effects: ${result.externalSideEffects}`,
      `[transaction-connector] live-execution-authorized: ${result.liveExecutionAuthorized}`,
      `[transaction-connector] executable-now: ${result.executableNow}`,
      `[transaction-connector] live-action-applied: ${result.liveActionApplied}`,
      ...(result.blockers.length > 0 ? [`[transaction-connector] blockers: ${result.blockers.join(', ')}`] : []),
      ...result.nextSteps.map((step) => `[transaction-connector] next: ${step}`),
      ...result.receipts.map((receipt) => `[transaction-connector] receipt: ${receipt}`),
    ].join('\n');
  }
}

function buildBlockers(
  preview: ZavorthTransactionPreview,
  connector: ZavorthTransactionTypedConnectorDefinition | null,
  mode: ZavorthTransactionConnectorMode,
  approvalEntry: ZavorthTransactionApprovalLedgerEntry | null,
  credentialRef: { value: string | null; rawSecretDetected: boolean; invalidFormat: boolean },
): string[] {
  const blockers: string[] = [];
  if (preview.status !== 'ready-for-review') {
    blockers.push('preview_not_ready');
  }
  if (!connector) {
    blockers.push('typed_connector_missing');
  } else {
    if (!connector.enabled) {
      blockers.push('typed_connector_disabled');
    }
    if (!connector.supportedModes.includes(mode)) {
      blockers.push('connector_mode_unsupported');
    }
    if (mode === 'live') {
      const hasCredential =
        Boolean(credentialRef.value) ||
        TransactionCredentialResolverService.hasCredentialForConnector(connector.kind);
      if (!hasCredential) {
        blockers.push('credential_required_for_live_execution');
      }
    }
    if (connector.rawSecretsAccepted !== false) {
      blockers.push('raw_secret_accepting_connector_forbidden');
    }
  }
  if (credentialRef.rawSecretDetected) {
    blockers.push('raw_credential_ref_blocked');
  }
  if (credentialRef.invalidFormat) {
    blockers.push('credential_ref_format_invalid');
  }
  if (preview.approval.required) {
    if (!approvalEntry || approvalEntry.kind !== 'approval-granted' || approvalEntry.previewId !== preview.id) {
      blockers.push('approval_grant_required');
    }
  }
  if (approvalEntry && (approvalEntry.liveExecutionAuthorized !== false || approvalEntry.liveActionApplied !== false)) {
    blockers.push('approval_entry_live_effect_forbidden');
  }
  if (preview.policy.blockers.length > 0) {
    blockers.push('preview_policy_blocked');
  }
  return unique(blockers);
}

function buildPolicySnapshot(
  preview: ZavorthTransactionPreview,
  approvalEntry: ZavorthTransactionApprovalLedgerEntry | null,
): ZavorthTransactionConnectorPolicySnapshot {
  return {
    policyStatus: preview.policy.decision.status,
    riskLevel: preview.intent.riskLevel,
    approvalStatus: approvalEntry?.approvalStatus ?? preview.approval.status,
    approvalRequired: preview.approval.required,
    trustedConnectorRequired: preview.policy.decision.trustedConnectorRequired,
    typedConnectorRequired: preview.policy.decision.typedConnectorRequired,
    requiredControls: preview.policy.requiredControls,
    blockers: preview.policy.blockers,
  };
}

function buildPayload(
  preview: ZavorthTransactionPreview,
  mode: ZavorthTransactionConnectorMode,
  credentialRef: string | null,
): ZavorthTransactionConnectorPayload {
  return {
    method: `SIMULATE_${preview.intent.actionKind.toUpperCase().replaceAll('-', '_')}`,
    operation: preview.intent.actionKind,
    target: {
      kind: preview.intent.target.kind,
      label: preview.intent.target.label,
    },
    ...(preview.quote.amount !== undefined ? { amount: preview.quote.amount } : {}),
    ...(preview.quote.currency ? { currency: preview.quote.currency } : {}),
    conditions: preview.intent.conditions.map((condition) => condition.kind),
    idempotencyKey: buildIdempotencyKey(preview, mode),
    ...(credentialRef ? { credentialRef } : {}),
    redacted: true,
    rawSecretPresent: false,
  };
}

function buildReceipts(
  status: ZavorthTransactionConnectorRunStatus,
  connector: ZavorthTransactionTypedConnectorDefinition | null,
  mode: ZavorthTransactionConnectorMode,
  approvalEntry: ZavorthTransactionApprovalLedgerEntry | null,
): string[] {
  const receipts = [
    'transaction-connector-connector-registry-run-created',
    `transaction-connector-mode-${mode}`,
    'transaction-connector-no-external-side-effects',
    'transaction-connector-live-disabled',
  ];
  if (connector) {
    receipts.push(`transaction-connector-selected:${connector.id}`);
  }
  if (approvalEntry?.kind === 'approval-granted') {
    receipts.push(`transaction-connector-approval-verified:${approvalEntry.id}`);
  }
  receipts.push(status === 'dryRun' ? 'transaction-connector-payload-dryRun' : 'transaction-connector-run-blocked');
  return receipts;
}

function buildNextSteps(status: ZavorthTransactionConnectorRunStatus, blockers: string[]): string[] {
  if (blockers.includes('credential_required_for_live_execution')) {
    return ['Credential not found. Configure your provider keys in .env or send them through the vault.'];
  }
  if (status === 'dryRun') {
    return ['Use the dryRun payload for review, connector onboarding or future sandbox certification; no live call was made.'];
  }
  if (blockers.includes('approval_grant_required')) {
    return ['Approve the Preview engine preview through the Approval gate approval ledger before running a real-money dry-run.'];
  }
  if (blockers.includes('typed_connector_disabled')) {
    return ['Enable or replace the typed connector in a future owner-gated connector phase.'];
  }
  return ['Resolve blockers and rebuild the typed connector dry-run.'];
}

function buildRunId(
  preview: ZavorthTransactionPreview,
  connectorId: string,
  mode: ZavorthTransactionConnectorMode,
  now: Date,
): string {
  const hash = createHash('sha256')
    .update(`${now.toISOString()}:${preview.id}:${connectorId}:${mode}`)
    .digest('hex')
    .slice(0, 16);
  return `ztx-connector-${hash}`;
}

function buildIdempotencyKey(preview: ZavorthTransactionPreview, mode: ZavorthTransactionConnectorMode): string {
  return createHash('sha256')
    .update(`${preview.id}:${preview.intent.actionKind}:${preview.intent.target.label}:${mode}`)
    .digest('hex');
}

function sanitizeCredentialRef(value: string | null): { value: string | null; rawSecretDetected: boolean; invalidFormat: boolean } {
  if (!value) {
    return { value: null, rawSecretDetected: false, invalidFormat: false };
  }
  if (looksLikeSecret(value)) {
    return { value: '[REDACTED_CREDENTIAL_REF]', rawSecretDetected: true, invalidFormat: false };
  }
  const trimmed = value.trim();
  if (!isAllowedZavorthTransactionCredentialRef(trimmed)) {
    return { value: null, rawSecretDetected: false, invalidFormat: true };
  }
  return { value: trimmed, rawSecretDetected: false, invalidFormat: false };
}

function looksLikeSecret(value: string): boolean {
  return /\b(api[_-]?key|token|secret|private[_-]?key|senha|password)\b\s*[:=]/i.test(value)
    || /\b(sk-[A-Za-z0-9_-]{12,}|pk_live_[A-Za-z0-9_-]{12,}|rk_live_[A-Za-z0-9_-]{12,})\b/.test(value);
}

function unique(values: string[]): string[] {
  return [...new Set(values.filter(Boolean))];
}

export function isZavorthTransactionRealMoneyAction(actionKind: ZavorthTransactionActionKind): boolean {
  return ZAVORTH_TRANSACTION_REAL_MONEY_ACTIONS.includes(actionKind);
}
