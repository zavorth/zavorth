import {
  ZavorthComposerDraftStorageService,
  type DurableComposerDraftReadResult,
  type DurableComposerDraftWriteResult,
  type DurableComposerRecoveryEntry,
  type ReadDurableComposerDraft,
} from "../../domains/chat/storage/ZavorthComposerDraftStorageService.ts";

export type {
  DurableChatDraftPresence,
  DurableComposerDraft,
  DurableComposerDraftScope,
  DurableDraftModelSelection,
  DurableQuestionDraft,
} from "./chat-types.ts";

export { subscribeDurableComposerDraftChanges } from "./composer-draft-changes.ts";

export type {
  DurableComposerDraftReadResult,
  DurableComposerDraftWriteResult,
  DurableComposerRecoveryEntry,
  ReadDurableComposerDraft,
};

export const listDurableChatDraftPresence = ZavorthComposerDraftStorageService.queryActivePresence.bind(ZavorthComposerDraftStorageService);
export const prepareDurableComposerRecovery = ZavorthComposerDraftStorageService.prepareRecovery.bind(ZavorthComposerDraftStorageService);
export const discardDurableComposerRecovery = ZavorthComposerDraftStorageService.discardRecovery.bind(ZavorthComposerDraftStorageService);
export const restoreDurableComposerRecovery = ZavorthComposerDraftStorageService.restoreRecovery.bind(ZavorthComposerDraftStorageService);
export const readDurableComposerDraft = ZavorthComposerDraftStorageService.retrieveDraft.bind(ZavorthComposerDraftStorageService);
export const writeDurableComposerDraft = ZavorthComposerDraftStorageService.commitDraft.bind(ZavorthComposerDraftStorageService);
export const retireDurableComposerDraft = ZavorthComposerDraftStorageService.retireSingleDraft.bind(ZavorthComposerDraftStorageService);
export const retireDurableComposerDrafts = ZavorthComposerDraftStorageService.retireBatch.bind(ZavorthComposerDraftStorageService);
