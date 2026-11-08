import * as OutboxDomainStorage from "../../domains/chat/storage/ZavorthOutboxStorageService.ts";
import * as ScopeContractModule from "./outbox-store-scope.ts";
import * as CodecContractModule from "./outbox-store-codec.ts";

export type StoredComposerRecovery = CodecContractModule.StoredComposerRecovery;
export type StoredComposerState = CodecContractModule.StoredComposerState;
export const storedChatOutboxScopeKey = ScopeContractModule.storedChatOutboxScopeKey;
export type ChatComposerScope = OutboxDomainStorage.ChatComposerScope;

export const hasStoredComposerDraftInput = OutboxDomainStorage.hasStoredComposerDraftInput;
export const clearStoredComposerDraftInput = OutboxDomainStorage.clearStoredComposerDraftInput;
export const parseStoredChatOutboxScope = OutboxDomainStorage.parseStoredChatOutboxScope;
export const applyStoredChatOutboxScope = OutboxDomainStorage.applyStoredChatOutboxScope;

export const notifyDraftPresence = (
  priorPayload: Parameters<typeof OutboxDomainStorage.hasStoredComposerDraftInput>[0],
  nextPayload: Parameters<typeof OutboxDomainStorage.hasStoredComposerDraftInput>[0],
): void => void (OutboxDomainStorage.hasStoredComposerDraftInput(priorPayload) !== OutboxDomainStorage.hasStoredComposerDraftInput(nextPayload) && OutboxDomainStorage.ZavorthOutboxStorageService.notify());

export const subscribeStoredChatOutboxChanges = (subscriber: () => void): (() => void) =>
  OutboxDomainStorage.ZavorthOutboxStorageService.subscribe(subscriber);

export const notifyStoredChatOutboxChanges = (): void => OutboxDomainStorage.ZavorthOutboxStorageService.notify();

export const storageTargetForGateway = (
  remoteUrl: string | null | undefined,
  isolationScope?: string,
): ScopeContractModule.ComposerStorageTarget => OutboxDomainStorage.ZavorthOutboxStorageService.computeTargetDescriptors(remoteUrl, isolationScope);

export const storageTargetForComposer = (activeScope: OutboxDomainStorage.ChatComposerScope): ScopeContractModule.ComposerStorageTarget =>
  OutboxDomainStorage.ZavorthOutboxStorageService.resolveStorageTarget(activeScope);

export const resolvePendingComposerSessions = (stateStore: CodecContractModule.StoredComposerState, hostScope: OutboxDomainStorage.ChatComposerScope): boolean =>
  OutboxDomainStorage.ZavorthOutboxStorageService.reconcilePendingDefaults(stateStore, hostScope);

export const captureChatOutboxAdmission = (hostScope: OutboxDomainStorage.ChatComposerScope, key: string, delegatedAgent?: string) =>
  OutboxDomainStorage.ZavorthOutboxStorageService.buildAdmissionContext(hostScope, key, delegatedAgent);

export const chatOutboxDeliveryKey = (host: OutboxDomainStorage.ChatComposerScope, scope: ScopeContractModule.StoredChatOutboxScope, runIdentifier = ""): string =>
  OutboxDomainStorage.ZavorthOutboxStorageService.assembleDeliveryKey(host, scope, runIdentifier);

export const readStoredOutboxStore = (deviceStore: Storage, descriptor: ScopeContractModule.ComposerStorageTarget): CodecContractModule.StoredComposerState =>
  OutboxDomainStorage.ZavorthOutboxStorageService.loadStoreSnapshot(deviceStore, descriptor);

export const readProjectedOutboxStore = (deviceStore: Storage, descriptor: ScopeContractModule.ComposerStorageTarget): CodecContractModule.StoredComposerState =>
  OutboxDomainStorage.ZavorthOutboxStorageService.loadStoreSnapshot(deviceStore, descriptor);

export const writeStoredOutboxStore = (
  deviceStore: Storage,
  descriptor: ScopeContractModule.ComposerStorageTarget,
  snapshot: CodecContractModule.StoredComposerState,
  commitHooks: { requiredSessionKey?: string; beforeCommit?: () => void } = {},
): void => OutboxDomainStorage.ZavorthOutboxStorageService.commitStoreSnapshot(deviceStore, descriptor, snapshot, commitHooks);
