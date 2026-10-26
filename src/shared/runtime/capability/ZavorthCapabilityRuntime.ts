import { ZavorthRuntimeSecureIntegrationService } from '../../../domain/ecosystem/application/ZavorthRuntimeSecureIntegrationService.js';

import type {
  ZavorthRuntimeCapabilityConnection,
  ZavorthRuntimeStateBusDispatchResult,
  ZavorthRuntimeStateBusSnapshot,
} from '../../../contracts/runtime/ZavorthRuntimeStateBusContract.js';

import { ZavorthRuntimeStateBusService } from '../../../domain/infrastructure/application/ZavorthRuntimeStateBusService.js';
import { SecureStorageService } from '../../../application/services/SecureStorageService.js';
import { logger } from '../../../logger.js';
import { asErrorLike } from '../../../utils/errorLike.js';

import type { ZavorthCapabilityDescriptor } from './ZavorthCapabilityContract.js';

export type CapabilityProviderInput = {
  connection: ZavorthRuntimeCapabilityConnection;
  connectionId: string;
  provider: string;
  operation: string;
  payload: Record<string, unknown>;
  approvalId: string;
  credentialRefs: string[];
  requestedAt: string;
};

export type CapabilityProviderResult = Record<string, unknown>;

export type CapabilityProviderMethod = (
  input: CapabilityProviderInput,
) => Promise<CapabilityProviderResult> | CapabilityProviderResult;

export type CapabilityProvider = {
  /** Stable namespace key for this provider instance. */
  id?: string;
  capabilities?: () => readonly ZavorthCapabilityDescriptor[];
};

export type ZavorthCapabilityConnectInput = {
  provider: string;
  namespace?: string | null;
  connectionId?: string | null;
  accountEmail?: string | null;
  label?: string | null;
  accessToken?: string | null;
  refreshToken?: string | null;
  oauthToken?: string | null;
  clientSecret?: string | null;
  scopes?: string[] | null;
  expiresAt?: string | null;
  approved?: boolean | null;
};

export type ZavorthCapabilityExecuteInput = {
  capabilityId: string;
  connectionId: string;
  payload?: Record<string, unknown> | null;
  approved?: boolean | null;
  approvalId?: string | null;
};

export type ZavorthCapabilityPreview = {
  previewId: string;
  capabilityId: string;
  requiresApproval: true;
  reason: string;
  payloadSummary: {
    keys: string[];
    recipientCount: number;
    hasBody: boolean;
    hasTitle: boolean;
  };
  /** Estimated impact before execution (F26 restos, item 3). */
  blastRadius?: {
    affectedItems: number;
    description: string;
  };
};

export type ZavorthCapabilityReceipt = {
  id: string;
  createdAt: string;
  source: 'ZavorthCapabilityRuntime';
  capabilityId: string;
  connectionId: string;
  provider: string;
  status: 'configured' | 'pending-approval' | 'applied' | 'blocked' | 'failed';
  phase: 'preview' | 'approval' | 'execution' | 'receipt';
  summary: string;
  preview: ZavorthCapabilityPreview;
  approval: {
    required: true;
    approved: boolean;
    approvalId: string | null;
  };
  execution: {
    attempted: boolean;
    providerMethod: string | null;
    resultKeys: string[];
  };
  safety: {
    rawSecretsSerialized: false;
    dataRedacted: true;
    approvalBypassPrevented: true;
  };
  metadata: {
    payloadKeys: string[];
    resultId: string | null;
  };
};

export type ZavorthCapabilityConnectResult = {
  ok: boolean;
  status: 'configured' | 'pending-approval' | 'blocked';
  connection: ZavorthRuntimeCapabilityConnection | null;
  receipt: ZavorthCapabilityReceipt;
  runtimeReceipt: ZavorthRuntimeStateBusDispatchResult['receipt'];
  snapshot: ZavorthRuntimeStateBusSnapshot;
  error: string | null;
};

export type ZavorthCapabilityExecuteResult = {
  ok: boolean;
  status: 'pending-approval' | 'applied' | 'blocked' | 'failed';
  preview: ZavorthCapabilityPreview;
  approval: ZavorthCapabilityReceipt['approval'];
  receipt: ZavorthCapabilityReceipt;
  result: CapabilityProviderResult | null;
  snapshot: ZavorthRuntimeStateBusSnapshot;
  error: string | null;
};

type RuntimeStateBusLike = Pick<ZavorthRuntimeStateBusService, 'dispatch' | 'buildSnapshot' | 'appendReceipt'>;
type SecureIntegrationLike = Pick<ZavorthRuntimeSecureIntegrationService, 'dispatch'>;

export type ZavorthCapabilityRuntimeOptions = {
  now?: () => Date;
  runtimeStateBus?: RuntimeStateBusLike;
  secureIntegration?: SecureIntegrationLike;
  secureStorage?: Pick<SecureStorageService, 'readSecret' | 'writeSecret'>;
  providers?: Record<string, CapabilityProvider | undefined>;
};

export class ZavorthCapabilityRuntime {
  private readonly now: () => Date;
  private readonly runtimeStateBus: RuntimeStateBusLike;
  private readonly secureIntegration: SecureIntegrationLike;
  private readonly providers: Record<string, CapabilityProvider | undefined>;
  private readonly providersByConnectionId = new Map<string, string>();
  private sequence = 0;

  public constructor(options: ZavorthCapabilityRuntimeOptions = {}) {
    this.now = options.now || (() => new Date());
    const secureStorage = options.secureStorage || new SecureStorageService();
    this.runtimeStateBus = options.runtimeStateBus || new ZavorthRuntimeStateBusService({ now: this.now });
    this.secureIntegration = options.secureIntegration
      || new ZavorthRuntimeSecureIntegrationService({
        now: this.now,
        runtimeStateBus: this.runtimeStateBus as RuntimeStateBusLike,
        secureStorage,
      });
    this.providers = options.providers || {};
  }

  public registerProvider(namespace: string, provider: CapabilityProvider): void {
    this.providers[safeId(namespace)] = provider;
  }

  public listCapabilities(): readonly ZavorthCapabilityDescriptor[] {
    const merged = new Map<string, ZavorthCapabilityDescriptor>();
    for (const provider of Object.values(this.providers)) {
      for (const descriptor of provider?.capabilities?.() || []) {
        if (!merged.has(descriptor.id)) {
          merged.set(descriptor.id, descriptor);
        }
      }
    }
    return [...merged.values()];
  }

  public connect(input: ZavorthCapabilityConnectInput): ZavorthCapabilityConnectResult {
    const provider = safeId(input.provider);
    const connectionId = normalizeConnectionId(input.connectionId, provider, input.accountEmail);
    const label = clean(input.label) || `${formatLabel(provider)} account`;
    const preview = this.buildPreview({
      capabilityId: 'connect',
      payload: {
        provider,
        accountEmail: input.accountEmail || null,
        scopes: input.scopes || [],
      },
      reason: 'Connecting an external account exposes its data and requires explicit approval.',
    });
    const dispatchResult = this.secureIntegration.dispatch({
      type: 'register-capability-connection',
      source: 'capability-runtime',
      approved: input.approved === true,
      payload: {
        capabilityConnection: {
          id: connectionId,
          label,
          provider,
          accountEmail: clean(input.accountEmail),
          accessToken: input.accessToken,
          refreshToken: input.refreshToken,
          oauthToken: input.oauthToken,
          clientSecret: input.clientSecret,
          scopes: input.scopes || [],
          expiresAt: clean(input.expiresAt),
          enabled: input.approved === true,
          configured: input.approved === true,
          status: input.approved === true ? 'configured' : 'needs-setup',
        },
        metadata: {
          provider,
          accountEmailDomain: emailDomain(input.accountEmail),
        },
      },
    });
    const connection = findConnection(dispatchResult.snapshot, connectionId);
    if (dispatchResult.ok && connection) {
      this.providersByConnectionId.set(connection.id, provider);
    }
    const status = dispatchResult.receipt.status === 'pending-approval'
      ? 'pending-approval'
      : dispatchResult.ok && connection?.status === 'configured'
        ? 'configured'
        : 'blocked';
    const receipt = this.buildReceipt({
      capabilityId: 'connect',
      connectionId,
      provider,
      status,
      phase: status === 'configured' ? 'receipt' : 'approval',
      preview,
      approved: input.approved === true && dispatchResult.ok,
      approvalId: dispatchResult.receipt.approval.approvalId,
      attempted: input.approved === true,
      providerMethod: null,
      result: connection ? { connectionId: connection.id, status: connection.status } : null,
      error: dispatchResult.error,
    });
    return {
      ok: status === 'configured',
      status,
      connection,
      receipt,
      runtimeReceipt: dispatchResult.receipt,
      snapshot: dispatchResult.snapshot,
      error: dispatchResult.error,
    };
  }

  public async execute(input: ZavorthCapabilityExecuteInput): Promise<ZavorthCapabilityExecuteResult> {
    const payload = record(input.payload) || {};
    const connectionId = safeId(input.connectionId);
    const connection = findConnection(this.runtimeStateBus.buildSnapshot(), connectionId);
    const providerId = this.providersByConnectionId.get(connectionId) || inferProvider(connection);
    const descriptor = this.resolveCapability(input.capabilityId, providerId);
    if (!descriptor) {
      const preview = this.buildPreview({
        capabilityId: input.capabilityId,
        payload,
        reason: `${input.capabilityId} is not declared by any registered capability provider.`,
      });
      return this.operationResult({
        descriptor: null,
        capabilityId: input.capabilityId,
        connectionId,
        provider: providerId,
        status: 'blocked',
        phase: 'preview',
        preview,
        approval: {
          required: true,
          approved: false,
          approvalId: clean(input.approvalId) || this.nextId('capability-approval'),
        },
        attempted: false,
        result: null,
        error: 'capability_unsupported',
      });
    }

    const preview = this.buildPreview({
      capabilityId: descriptor.id,
      payload,
      reason: `${descriptor.label} touches external data and must pass approval before execution.`,
    });
    const approvalId = clean(input.approvalId) || this.nextId('capability-approval');
    const verifiedApproval = input.approved === true
      && this.hasVerifiedApproval({
        approvalId,
        capabilityId: descriptor.id,
        connectionId,
      });
    const approval = {
      required: true,
      approved: verifiedApproval,
      approvalId,
    } satisfies ZavorthCapabilityReceipt['approval'];

    if (!connection || connection.status !== 'configured' || connection.enabled !== true) {
      return this.operationResult({
        descriptor,
        capabilityId: descriptor.id,
        connectionId,
        provider: providerId,
        status: 'blocked',
        phase: 'preview',
        preview,
        approval,
        attempted: false,
        result: null,
        error: 'capability_connection_not_configured',
      });
    }
    if (connection.provider && safeId(connection.provider) !== descriptor.provider) {
      return this.operationResult({
        descriptor,
        capabilityId: descriptor.id,
        connectionId,
        provider: connection.provider || providerId,
        status: 'blocked',
        phase: 'preview',
        preview,
        approval,
        attempted: false,
        result: null,
        error: 'capability_provider_mismatch',
      });
    }
    if (!approval.approved) {
      return this.operationResult({
        descriptor,
        capabilityId: descriptor.id,
        connectionId,
        provider: providerId,
        status: 'pending-approval',
        phase: 'approval',
        preview,
        approval,
        attempted: false,
        result: null,
        error: 'approval_required',
      });
    }

    const provider = this.providers[descriptor.provider];
    if (!provider || !isProviderMethod(provider, descriptor.adapterMethod)) {
      return this.operationResult({
        descriptor,
        capabilityId: descriptor.id,
        connectionId,
        provider: providerId,
        status: 'blocked',
        phase: 'execution',
        preview,
        approval,
        attempted: false,
        result: null,
        error: 'capability_provider_not_available',
      });
    }

    try {
      const method = (provider as unknown as Record<string, unknown>)[descriptor.adapterMethod] as unknown as CapabilityProviderMethod;
      const result = await method.call(provider, {
        connection,
        connectionId,
        provider: providerId,
        operation: descriptor.id,
        payload: { ...payload, accountId: clean(payload.accountId) || connectionId },
        approvalId,
        credentialRefs: credentialRefsFor(descriptor.provider, connectionId),
        requestedAt: this.now().toISOString(),
      });
      this.publishCapabilityState(descriptor.id, connection, providerId);
      return this.operationResult({
        descriptor,
        capabilityId: descriptor.id,
        connectionId,
        provider: providerId,
        status: 'applied',
        phase: 'receipt',
        preview,
        approval,
        attempted: true,
        result: record(result) || {},
        error: null,
      });
    } catch (error: unknown) {
      const err = asErrorLike(error);
      logger.warn('[Zavorth Capability Runtime] capability execution failed', error);
      return this.operationResult({
        descriptor,
        capabilityId: descriptor.id,
        connectionId,
        provider: providerId,
        status: 'failed',
        phase: 'receipt',
        preview,
        approval,
        attempted: true,
        result: null,
        error: error instanceof Error ? err.message : 'capability_provider_failed',
      });
    }
  }

  private resolveCapability(capabilityId: string, providerId: string): ZavorthCapabilityDescriptor | null {
    const desired = safeId(capabilityId);
    const fromProvider = this.providers[providerId]?.capabilities?.()?.find((entry) => entry.id === desired);
    if (fromProvider) return fromProvider;
    for (const provider of Object.values(this.providers)) {
      const declared = provider?.capabilities?.();
      if (declared) {
        const match = declared.find((entry) => entry.id === desired);
        if (match) return match;
      }
    }
    return null;
  }

  private hasVerifiedApproval(input: {
    approvalId: string;
    capabilityId: string;
    connectionId: string;
  }): boolean {
    const approvalId = clean(input.approvalId);
    if (!approvalId) return false;
    const snapshot = this.runtimeStateBus.buildSnapshot();
    return snapshot.receipts.some((receipt) => {
      if (receipt.approval.approved !== true) return false;
      if (receipt.status !== 'applied' && receipt.status !== 'noop') return false;
      if (receipt.approval.approvalId !== approvalId && receipt.id !== approvalId) return false;
      const payload = record(record(receipt.metadata)?.payload);
      const metadata = record(payload?.metadata);
      const approvalScope = clean(metadata?.approvalScope);
      const approvedCapability = clean(metadata?.capabilityId) || clean(metadata?.operation);
      const approvedConnectionId = safeId(metadata?.connectionId) || safeId(metadata?.connectorId);
      return approvalScope === 'capability'
        && approvedCapability === input.capabilityId
        && approvedConnectionId === safeId(input.connectionId);
    });
  }

  private operationResult(input: {
    descriptor: ZavorthCapabilityDescriptor | null;
    capabilityId: string;
    connectionId: string;
    provider: string;
    status: ZavorthCapabilityExecuteResult['status'];
    phase: ZavorthCapabilityReceipt['phase'];
    preview: ZavorthCapabilityPreview;
    approval: ZavorthCapabilityReceipt['approval'];
    attempted: boolean;
    result: CapabilityProviderResult | null;
    error: string | null;
  }): ZavorthCapabilityExecuteResult {
    const receipt = this.buildReceipt({
      capabilityId: input.capabilityId,
      connectionId: input.connectionId,
      provider: input.provider,
      status: input.status,
      phase: input.phase,
      preview: input.preview,
      approved: input.approval.approved,
      approvalId: input.approval.approvalId,
      attempted: input.attempted,
      providerMethod: input.descriptor?.adapterMethod || null,
      result: input.result,
      error: input.error,
    });
    return {
      ok: input.status === 'applied',
      status: input.status,
      preview: input.preview,
      approval: input.approval,
      receipt,
      result: input.result,
      snapshot: this.runtimeStateBus.buildSnapshot(),
      error: input.error,
    };
  }

  private buildPreview(input: {
    capabilityId: string;
    payload: Record<string, unknown>;
    reason: string;
  }): ZavorthCapabilityPreview {
    return {
      previewId: this.nextId('capability-preview'),
      capabilityId: input.capabilityId,
      requiresApproval: true,
      reason: input.reason,
      payloadSummary: summarizePayload(input.payload),
      blastRadius: estimateBlastRadius(input.capabilityId, input.payload),
    };
  }

  private buildReceipt(input: {
    capabilityId: string;
    connectionId: string;
    provider: string;
    status: ZavorthCapabilityReceipt['status'];
    phase: ZavorthCapabilityReceipt['phase'];
    preview: ZavorthCapabilityPreview;
    approved: boolean;
    approvalId: string | null;
    attempted: boolean;
    providerMethod: string | null;
    result: CapabilityProviderResult | null;
    error: string | null;
  }): ZavorthCapabilityReceipt {
    const result = record(input.result) || {};
    const resultKeys = Object.keys(result).filter((key) => !isSensitiveKey(key)).slice(0, 12);
    const resultId = clean(result.messageId)
      || clean(result.draftId)
      || clean(result.eventId)
      || clean(result.taskId)
      || clean(result.connectionId);
    return {
      id: this.nextId('capability-receipt'),
      createdAt: this.now().toISOString(),
      source: 'ZavorthCapabilityRuntime',
      capabilityId: input.capabilityId,
      connectionId: input.connectionId,
      provider: input.provider,
      status: input.status,
      phase: input.phase,
      summary: input.error ? `Capability ${input.capabilityId} did not execute: ${input.error}.`
        : `Capability ${input.capabilityId} completed with governed receipt.`,
      preview: input.preview,
      approval: {
        required: true,
        approved: input.approved,
        approvalId: input.approvalId,
      },
      execution: {
        attempted: input.attempted,
        providerMethod: input.providerMethod,
        resultKeys,
      },
      safety: {
        rawSecretsSerialized: false,
        dataRedacted: true,
        approvalBypassPrevented: true,
      },
      metadata: {
        payloadKeys: input.preview.payloadSummary.keys,
        resultId,
      },
    };
  }

  private publishCapabilityState(
    capabilityId: string,
    connection: ZavorthRuntimeCapabilityConnection,
    provider: string,
  ): void {
    this.runtimeStateBus.dispatch({
      type: 'surface-event',
      source: 'capability-runtime',
      approved: true,
      payload: {
        domain: {
          domain: 'context',
          status: 'ready',
          summary: `Capability runtime executed ${capabilityId} through ${provider} for ${connection.label}.`,
          actionIds: [capabilityId],
        },
        metadata: {
          capabilityId,
          connectionId: connection.id,
          provider,
          rawSecretsSerialized: false,
        },
      },
    });
  }

  private nextId(prefix: string): string {
    this.sequence += 1;
    return `${prefix}-${this.now().getTime().toString(36)}-${this.sequence}`;
  }
}

function isProviderMethod(provider: CapabilityProvider, method: string): boolean {
  return typeof (provider as Record<string, unknown>)[method] === 'function';
}

function normalizeConnectionId(connectionId: unknown, provider: string, accountEmail: unknown): string {
  const explicit = safeId(connectionId);
  if (explicit) return explicit;
  const account = slugAccount(accountEmail);
  return `${provider || 'external'}:${account || 'primary'}`;
}

function slugAccount(value: unknown): string {
  return String(value || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 96);
}

function findConnection(
  snapshot: ZavorthRuntimeStateBusSnapshot,
  connectionId: string,
): ZavorthRuntimeCapabilityConnection | null {
  return snapshot.projections.capabilityPlane.connections.find((connection) => connection.id === connectionId) || null;
}

function inferProvider(connection: ZavorthRuntimeCapabilityConnection | null): string {
  if (!connection) return 'custom';
  if (connection.provider) return safeId(connection.provider);
  return 'custom';
}

function credentialRefsFor(provider: string, connectionId: string): string[] {
  const normalized = connectionId.replace(/[:/\\]+/g, '-');
  return [
    `capability.${provider}.${normalized}.accessToken`,
    `capability.${provider}.${normalized}.refreshToken`,
    `capability.${provider}.${normalized}.oauthToken`,
  ];
}

function summarizePayload(payload: Record<string, unknown>): ZavorthCapabilityPreview['payloadSummary'] {
  const keys = Object.keys(payload)
    .filter((key) => !isSensitiveKey(key))
    .slice(0, 16);
  const to = payload.to;
  const recipientCount = Array.isArray(to)
    ? to.length
    : typeof to === 'string' && to.trim()
      ? 1
      : 0;
  return {
    keys,
    recipientCount,
    hasBody: typeof payload.body === 'string' && payload.body.trim().length > 0,
    hasTitle: typeof payload.title === 'string' && payload.title.trim().length > 0,
  };
}

function record(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : null;
}

function clean(value: unknown): string | null {
  const normalized = String(value || '').trim();
  return normalized || null;
}

function safeId(value: unknown): string {
  return String(value || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_.:/-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 120);
}

function formatLabel(value: string): string {
  return value
    .replace(/[:_-]+/g, ' ')
    .replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function emailDomain(value: unknown): string | null {
  const email = String(value || '').trim();
  const domain = email.includes('@') ? email.split('@').pop() : null;
  return domain ? safeId(domain) : null;
}

function isSensitiveKey(value: string): boolean {
  return /(?:token|secret|password|credential|private|body|html)$/i.test(value);
}

export function estimateBlastRadius(
  capabilityId: string,
  payload: Record<string, unknown>,
): { affectedItems: number; description: string } | undefined {
  const id = capabilityId.toLowerCase();

  if (id.includes('send') || id.includes('email') || id.includes('message')) {
    const recipients = payload.recipients ?? payload.to ?? payload.cc ?? payload.bcc;
    const count = Array.isArray(recipients)
      ? recipients.length
      : typeof recipients === 'string' && recipients.trim().length > 0
        ? recipients.split(/[,;\s]+/).filter(Boolean).length
        : 0;
    if (count > 0) {
      return { affectedItems: count, description: `${count} recipient(s) will receive this message` };
    }
  }

  if (id.includes('write') || id.includes('file') || id.includes('delete') || id.includes('move') || id.includes('create')) {
    const paths = payload.paths ?? payload.path ?? payload.files ?? payload.file ?? payload.target;
    const count = Array.isArray(paths) ? paths.length : typeof paths === 'string' && paths.trim().length > 0 ? 1 : 0;
    if (count > 0) {
      return { affectedItems: count, description: count === 1 ? '1 file will be affected' : `${count} files will be affected` };
    }
  }

  if (id.includes('batch') || id.includes('bulk')) {
    const items = payload.items ?? payload.entries ?? payload.records;
    const count = Array.isArray(items) ? items.length : 0;
    if (count > 0) {
      return { affectedItems: count, description: `${count} item(s) in the batch will be processed` };
    }
  }

  return undefined;
}
