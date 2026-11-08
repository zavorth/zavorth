import {
  ZavorthOutboxStorageService,
  hasStoredComposerDraftInput as checkDraftInput,
  clearStoredComposerDraftInput as clearDraftInputs,
  parseStoredChatOutboxScope as parseScope,
  applyStoredChatOutboxScope as applyScope,
  type ChatComposerScope,
} from "../../domains/chat/storage/ZavorthOutboxStorageService.ts";
import type { ComposerStorageTarget, StoredChatOutboxScope } from "./outbox-store-scope.ts";
import type { StoredComposerState } from "./outbox-store-codec.ts";

export type { StoredComposerRecovery, StoredComposerState } from "./outbox-store-codec.ts";
export { storedChatOutboxScopeKey } from "./outbox-store-scope.ts";
export type { ChatComposerScope };

export const hasStoredComposerDraftInput = checkDraftInput;
export const clearStoredComposerDraftInput = clearDraftInputs;
export const parseStoredChatOutboxScope = parseScope;
export const applyStoredChatOutboxScope = applyScope;

export const notifyDraftPresence = (
  priorPayload: Parameters<typeof checkDraftInput>[0],
  nextPayload: Parameters<typeof checkDraftInput>[0],
): void => {
  if (checkDraftInput(priorPayload) !== checkDraftInput(nextPayload)) {
    ZavorthOutboxStorageService.notify();
  }
};

export const subscribeStoredChatOutboxChanges = (subscriber: () => void): (() => void) =>
  ZavorthOutboxStorageService.subscribe(subscriber);

export const notifyStoredChatOutboxChanges = (): void => ZavorthOutboxStorageService.notify();

export const storageTargetForGateway = (
  remoteUrl: string | null | undefined,
  isolationScope?: string,
): ComposerStorageTarget => ZavorthOutboxStorageService.computeTargetDescriptors(remoteUrl, isolationScope);

export const storageTargetForComposer = (activeScope: ChatComposerScope): ComposerStorageTarget =>
  ZavorthOutboxStorageService.resolveStorageTarget(activeScope);

export const resolvePendingComposerSessions = (stateStore: StoredComposerState, hostScope: ChatComposerScope): boolean =>
  ZavorthOutboxStorageService.reconcilePendingDefaults(stateStore, hostScope);

export const captureChatOutboxAdmission = (hostScope: ChatComposerScope, key: string, delegatedAgent?: string) =>
  ZavorthOutboxStorageService.buildAdmissionContext(hostScope, key, delegatedAgent);

export const chatOutboxDeliveryKey = (host: ChatComposerScope, scope: StoredChatOutboxScope, runIdentifier = ""): string =>
  ZavorthOutboxStorageService.assembleDeliveryKey(host, scope, runIdentifier);

export const readStoredOutboxStore = (deviceStore: Storage, descriptor: ComposerStorageTarget): StoredComposerState =>
  ZavorthOutboxStorageService.loadStoreSnapshot(deviceStore, descriptor);

export const readProjectedOutboxStore = (deviceStore: Storage, descriptor: ComposerStorageTarget): StoredComposerState =>
  ZavorthOutboxStorageService.loadStoreSnapshot(deviceStore, descriptor);

export const writeStoredOutboxStore = (
  deviceStore: Storage,
  descriptor: ComposerStorageTarget,
  snapshot: StoredComposerState,
  commitHooks: { requiredSessionKey?: string; beforeCommit?: () => void } = {},
): void => {
  ZavorthOutboxStorageService.commitStoreSnapshot(deviceStore, descriptor, snapshot, commitHooks);
};
