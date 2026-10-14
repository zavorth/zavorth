import { v4 as randomUUID } from 'uuid';
import type { ApprovalPostureRiskLevel } from '../../domain/governance/posture/ApprovalPostureContract.js';
import type { ApprovalSnapshotStore } from '../../contracts/approval/ApprovalPersistenceContract.js';
import type { IGrantVaultStore } from '../../contracts/approval/GrantVaultContract.js';
import { GrantVaultSqliteStore } from '../../domain/governance/infrastructure/approvals/GrantVaultSqliteStore.js';

export type ApprovalChoice = 'once' | 'session' | 'always' | 'deny';
export type StandingGrantScope = 'session' | 'always';

export interface StandingGrant {
  readonly grantId: string;
  readonly actionName: string;
  readonly scope: StandingGrantScope;
  readonly sessionId?: string | null;
  readonly profileId?: string;
  readonly grantedAt: string;
  readonly grantedBy: string;
}

export interface OrderedApprovalItem {
  readonly id: string;
  readonly approvalId: string;
  readonly sessionId: string;
  readonly profileId?: string;
  readonly actionName: string;
  readonly summary: string;
  readonly riskLevel: ApprovalPostureRiskLevel | number;
  readonly diffText?: string | null;
  readonly createdAt: string;
  readonly expiresAt?: string | null;
  readonly timeoutSeconds?: number;
  readonly status: 'pending' | 'approved' | 'denied' | 'auto_approved';
  readonly standingGrantId?: string | null;
}

export interface ApprovalItemReceipt {
  readonly receiptId: string;
  readonly approvalId: string;
  readonly actionName: string;
  readonly choice: ApprovalChoice;
  readonly status: 'approved' | 'denied';
  readonly resolvedAt: string;
  readonly resolvedBy: string;
  readonly standingGrantId?: string | null;
  readonly grantId?: string | null;
  readonly reason?: string | null;
}

export interface EnqueueApprovalInput {
  readonly approvalId?: string;
  readonly sessionId: string;
  readonly profileId?: string;
  readonly actionName: string;
  readonly summary: string;
  readonly riskLevel?: ApprovalPostureRiskLevel | number;
  readonly diffText?: string | null;
  readonly expiresAt?: string | null;
  readonly timeoutSeconds?: number;
}

export interface AdvanceApprovalInput {
  readonly approvalId?: string;
  readonly sessionId?: string;
  readonly profileId?: string;
  readonly choice: ApprovalChoice;
  readonly resolvedBy?: string;
  readonly reason?: string | null;
}

export interface VisibleStackResult {
  readonly visible: readonly OrderedApprovalItem[];
  readonly totalPending: number;
  readonly queuedCount: number;
  readonly focusedItem: OrderedApprovalItem | null;
}

export type QueueSnapshotMap = {
  'queue-items': { items: OrderedApprovalItem[]; order: string[] };
  'queue-receipts': ApprovalItemReceipt[];
};

const QUEUE_ITEM_STATUSES: ReadonlySet<string> = new Set(['pending', 'approved', 'denied', 'auto_approved']);

function isOrderedApprovalItemEntry(value: unknown): value is OrderedApprovalItem {
  if (typeof value !== 'object' || value === null) {
    return false;
  }
  const item = value as Record<string, unknown>;
  return (
    typeof item.approvalId === 'string' &&
    typeof item.actionName === 'string' &&
    typeof item.sessionId === 'string' &&
    typeof item.status === 'string' &&
    QUEUE_ITEM_STATUSES.has(item.status)
  );
}

function isQueueItemsSnapshot(value: unknown): value is QueueSnapshotMap['queue-items'] {
  if (typeof value !== 'object' || value === null) {
    return false;
  }
  const snapshot = value as { items?: unknown; order?: unknown };
  if (!Array.isArray(snapshot.items) || !Array.isArray(snapshot.order)) {
    return false;
  }
  if (!snapshot.items.every(isOrderedApprovalItemEntry)) {
    return false;
  }
  return snapshot.order.every((id): id is string => typeof id === 'string');
}

function isItemReceiptEntry(value: unknown): value is ApprovalItemReceipt {
  if (typeof value !== 'object' || value === null) {
    return false;
  }
  const receipt = value as Record<string, unknown>;
  return (
    typeof receipt.receiptId === 'string' &&
    typeof receipt.approvalId === 'string' &&
    typeof receipt.resolvedAt === 'string' &&
    (receipt.status === 'approved' || receipt.status === 'denied')
  );
}

export class OrderedApprovalQueueService {
  private readonly items = new Map<string, OrderedApprovalItem>();
  private readonly queueOrder: string[] = [];
  private readonly grantStore: IGrantVaultStore;
  private readonly receipts = new Map<string, ApprovalItemReceipt>();
  private readonly defaultMaxDepth: number;
  private stateStore: ApprovalSnapshotStore<QueueSnapshotMap> | null = null;

  constructor(options: { defaultMaxDepth?: number; grantStore?: IGrantVaultStore } = {}) {
    this.defaultMaxDepth = options.defaultMaxDepth ?? 3;
    this.grantStore = options.grantStore ?? GrantVaultSqliteStore.getDefaultStore();
  }

  public getGrantStore(): IGrantVaultStore {
    return this.grantStore;
  }

  public attachStateStore(store: ApprovalSnapshotStore<QueueSnapshotMap>): void {
    this.stateStore = store;

    const persistedItems = store.loadSnapshot('queue-items');
    if (isQueueItemsSnapshot(persistedItems)) {
      const pendingIds = new Set<string>();
      for (const item of persistedItems.items) {
        this.items.set(item.approvalId, item);
        if (item.status === 'pending') {
          pendingIds.add(item.approvalId);
        }
      }
      for (const id of persistedItems.order) {
        if (pendingIds.has(id) && !this.queueOrder.includes(id)) {
          this.queueOrder.push(id);
        }
      }
      for (const id of pendingIds) {
        if (!this.queueOrder.includes(id)) {
          this.queueOrder.push(id);
        }
      }
    }

    const persistedReceipts = store.loadSnapshot('queue-receipts');
    for (const receipt of Array.isArray(persistedReceipts) ? persistedReceipts : []) {
      if (isItemReceiptEntry(receipt)) {
        this.receipts.set(receipt.approvalId, receipt);
        this.receipts.set(receipt.receiptId, receipt);
      }
    }
  }

  private persistItems(): void {
    this.stateStore?.saveSnapshot('queue-items', {
      items: Array.from(this.items.values()).filter((item) => item.status === 'pending'),
      order: [...this.queueOrder],
    });
  }

  private persistReceipts(): void {
    const unique = new Map<string, ApprovalItemReceipt>();
    for (const receipt of this.receipts.values()) {
      unique.set(receipt.receiptId, receipt);
    }
    this.stateStore?.saveSnapshot('queue-receipts', Array.from(unique.values()));
  }

  public enqueue(input: EnqueueApprovalInput): OrderedApprovalItem {
    const approvalId = input.approvalId ? String(input.approvalId).trim() : `appr-${randomUUID()}`;
    const nowIso = new Date().toISOString();
    const actionName = String(input.actionName || 'default_action').trim();
    const sessionId = String(input.sessionId || 'default').trim();
    const profileId = input.profileId ? String(input.profileId).trim().toLowerCase() : 'default';

    const grant = this.findMatchingStandingGrant(actionName, sessionId, profileId);

    if (grant) {
      const autoApprovedItem: OrderedApprovalItem = {
        id: approvalId,
        approvalId,
        sessionId,
        profileId,
        actionName,
        summary: input.summary,
        riskLevel: input.riskLevel ?? 'low',
        diffText: input.diffText ?? null,
        createdAt: nowIso,
        expiresAt: input.expiresAt ?? null,
        timeoutSeconds: input.timeoutSeconds,
        status: 'auto_approved',
        standingGrantId: grant.grantId,
      };

      this.items.set(approvalId, autoApprovedItem);

      const receipt: ApprovalItemReceipt = {
        receiptId: `rcpt-${randomUUID()}`,
        approvalId,
        actionName,
        choice: grant.scope === 'always' ? 'always' : 'session',
        status: 'approved',
        resolvedAt: nowIso,
        resolvedBy: grant.grantedBy,
        standingGrantId: grant.grantId,
        grantId: grant.grantId,
        reason: `Auto-approved via active standing grant (${grant.scope})`,
      };

      this.receipts.set(approvalId, receipt);
      this.receipts.set(receipt.receiptId, receipt);
      this.persistItems();
      this.persistReceipts();

      return autoApprovedItem;
    }

    const item: OrderedApprovalItem = {
      id: approvalId,
      approvalId,
      sessionId,
      profileId,
      actionName,
      summary: input.summary,
      riskLevel: input.riskLevel ?? 'medium',
      diffText: input.diffText ?? null,
      createdAt: nowIso,
      expiresAt: input.expiresAt ?? null,
      timeoutSeconds: input.timeoutSeconds,
      status: 'pending',
    };

    this.items.set(approvalId, item);
    this.queueOrder.push(approvalId);
    this.persistItems();

    return item;
  }

  public getVisibleStack(
    maxDepth = this.defaultMaxDepth,
    filter?: { sessionId?: string; profileId?: string },
  ): VisibleStackResult {
    const pending = this.getPendingItems(filter);
    const visible = pending.slice(0, Math.max(1, maxDepth));
    const queuedCount = Math.max(0, pending.length - visible.length);

    return {
      visible,
      totalPending: pending.length,
      queuedCount,
      focusedItem: visible[0] || null,
    };
  }

  public advance(input: AdvanceApprovalInput): ApprovalItemReceipt | null {
    const pending = this.getPendingItems({
      sessionId: input.sessionId,
      profileId: input.profileId,
    });

    let target: OrderedApprovalItem | null = null;
    if (input.approvalId) {
      const match = this.items.get(input.approvalId);
      if (match && match.status === 'pending') {
        target = match;
      }
    } else if (pending.length > 0) {
      target = pending[0];
    }

    if (!target) {
      return null;
    }

    const nowIso = new Date().toISOString();
    const approved = input.choice !== 'deny';
    const resolvedBy = input.resolvedBy || 'operator';
    let createdGrantId: string | null = null;

    if (approved && (input.choice === 'session' || input.choice === 'always')) {
      const grantId = `grant-${randomUUID()}`;
      this.grantStore.saveGrant({
        grantId,
        namespace: target.actionName.toLowerCase(),
        actionName: target.actionName,
        scope: input.choice,
        choice: 'allow',
        sessionId: input.choice === 'session' ? target.sessionId : null,
        profileId: target.profileId || 'default',
        grantedAt: nowIso,
        grantedBy: resolvedBy,
      });
      createdGrantId = grantId;
    }

    const updatedItem: OrderedApprovalItem = {
      ...target,
      status: approved ? 'approved' : 'denied',
      standingGrantId: createdGrantId,
    };
    this.items.set(target.approvalId, updatedItem);

    const orderIndex = this.queueOrder.indexOf(target.approvalId);
    if (orderIndex >= 0) {
      this.queueOrder.splice(orderIndex, 1);
    }

    const receipt: ApprovalItemReceipt = {
      receiptId: `rcpt-${randomUUID()}`,
      approvalId: target.approvalId,
      actionName: target.actionName,
      choice: input.choice,
      status: approved ? 'approved' : 'denied',
      resolvedAt: nowIso,
      resolvedBy,
      standingGrantId: createdGrantId,
      grantId: createdGrantId,
      reason: input.reason ?? (approved ? `Approved via ${input.choice}` : 'Denied by operator'),
    };

    this.receipts.set(target.approvalId, receipt);
    this.receipts.set(receipt.receiptId, receipt);

    if (createdGrantId) {
      this.autoAdvanceQueueMatchingGrant(createdGrantId);
    }
    this.persistItems();
    this.persistReceipts();

    return receipt;
  }

  public getPendingItems(filter?: { sessionId?: string; profileId?: string }): OrderedApprovalItem[] {
    const normSession = filter?.sessionId ? String(filter.sessionId).trim() : null;
    const normProfile = filter?.profileId ? String(filter.profileId).trim().toLowerCase() : null;

    const result: OrderedApprovalItem[] = [];
    for (const id of this.queueOrder) {
      const item = this.items.get(id);
      if (!item || item.status !== 'pending') continue;
      if (normSession && item.sessionId !== normSession) continue;
      if (normProfile && (item.profileId || 'default').toLowerCase() !== normProfile) continue;
      result.push(item);
    }
    return result;
  }

  public getReceipt(id: string): ApprovalItemReceipt | null {
    return this.receipts.get(String(id).trim()) || null;
  }

  public listReceipts(limit = 50): readonly ApprovalItemReceipt[] {
    const uniqueReceipts = new Map<string, ApprovalItemReceipt>();
    for (const r of this.receipts.values()) {
      uniqueReceipts.set(r.receiptId, r);
    }
    return Array.from(uniqueReceipts.values()).slice(-Math.max(1, limit)).reverse();
  }

  public getStandingGrants(): readonly StandingGrant[] {
    return this.grantStore
      .listActiveGrants()
      .filter((g) => g.scope === 'session' || g.scope === 'always')
      .map((g) => ({
        grantId: g.grantId,
        actionName: g.actionName,
        scope: g.scope as StandingGrantScope,
        sessionId: g.sessionId,
        profileId: g.profileId,
        grantedAt: g.grantedAt,
        grantedBy: g.grantedBy,
      }));
  }

  public revokeStandingGrant(grantId: string): boolean {
    return this.grantStore.revokeGrant(grantId, 'Revoked via OrderedApprovalQueueService');
  }

  public revokeNamespace(namespacePattern: string, reason?: string): number {
    return this.grantStore.revokeNamespace(namespacePattern, reason).totalRevoked;
  }

  public clearForTests(): void {
    this.items.clear();
    this.queueOrder.length = 0;
    this.receipts.clear();
    if (process.env.NODE_ENV === 'test' && typeof this.grantStore.clearForTests === 'function') {
      this.grantStore.clearForTests();
    }
  }

  private findMatchingStandingGrant(actionName: string, sessionId: string, profileId: string): StandingGrant | null {
    const persisted = this.grantStore.findActiveGrant({
      actionName,
      sessionId,
      profileId,
      requireSessionMatch: true,
      strictProfileMatch: true,
    });
    if (!persisted || (persisted.scope !== 'session' && persisted.scope !== 'always')) {
      return null;
    }
    return {
      grantId: persisted.grantId,
      actionName: persisted.actionName,
      scope: persisted.scope,
      sessionId: persisted.sessionId,
      profileId: persisted.profileId,
      grantedAt: persisted.grantedAt,
      grantedBy: persisted.grantedBy,
    };
  }

  private autoAdvanceQueueMatchingGrant(grantId: string): void {
    const persisted = this.grantStore.getGrant(grantId);
    if (!persisted || (persisted.scope !== 'session' && persisted.scope !== 'always')) return;

    const grant: StandingGrant = {
      grantId: persisted.grantId,
      actionName: persisted.actionName,
      scope: persisted.scope,
      sessionId: persisted.sessionId,
      profileId: persisted.profileId,
      grantedAt: persisted.grantedAt,
      grantedBy: persisted.grantedBy,
    };

    const pendingIds = [...this.queueOrder];
    for (const id of pendingIds) {
      const item = this.items.get(id);
      if (!item || item.status !== 'pending') continue;

      const matchesAction = item.actionName.toLowerCase() === grant.actionName.toLowerCase();
      const matchesProfile = !grant.profileId || (item.profileId || 'default').toLowerCase() === grant.profileId.toLowerCase();
      const matchesSession = grant.scope === 'always' || grant.sessionId === item.sessionId;

      if (matchesAction && matchesProfile && matchesSession) {
        const nowIso = new Date().toISOString();
        const updatedItem: OrderedApprovalItem = {
          ...item,
          status: 'auto_approved',
          standingGrantId: grant.grantId,
        };
        this.items.set(id, updatedItem);

        const orderIndex = this.queueOrder.indexOf(id);
        if (orderIndex >= 0) {
          this.queueOrder.splice(orderIndex, 1);
        }

        const receipt: ApprovalItemReceipt = {
          receiptId: `rcpt-${randomUUID()}`,
          approvalId: item.approvalId,
          actionName: item.actionName,
          choice: grant.scope === 'always' ? 'always' : 'session',
          status: 'approved',
          resolvedAt: nowIso,
          resolvedBy: grant.grantedBy,
          standingGrantId: grant.grantId,
          grantId: grant.grantId,
          reason: `Auto-advanced via active standing grant (${grant.scope})`,
        };

        this.receipts.set(item.approvalId, receipt);
        this.receipts.set(receipt.receiptId, receipt);
      }
    }
  }
}

let defaultQueueServiceInstance: OrderedApprovalQueueService | null = null;

export function getDefaultOrderedApprovalQueueService(): OrderedApprovalQueueService {
  if (!defaultQueueServiceInstance) {
    defaultQueueServiceInstance = new OrderedApprovalQueueService();
  }
  return defaultQueueServiceInstance;
}

export function resetDefaultOrderedApprovalQueueService(): void {
  defaultQueueServiceInstance = null;
}

export const defaultOrderedApprovalQueueService = new Proxy({} as OrderedApprovalQueueService, {
  get(_target, prop, receiver) {
    return Reflect.get(getDefaultOrderedApprovalQueueService(), prop, receiver);
  },
});

