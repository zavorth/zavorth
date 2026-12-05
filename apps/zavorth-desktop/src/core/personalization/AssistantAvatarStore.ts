/*
 * The assistant avatar store.
 *
 * One value, loaded once from the persona identity and written back through
 * the same endpoint. Saving is optimistic for responsiveness, but the status
 * stays `saving` until the server confirms and rolls back to the previous
 * value on failure — the UI never presents an unpersisted choice as saved.
 */

import { atom } from 'nanostores';
import {
  fetchAssistantAvatarIdentity,
  patchAssistantAvatar,
} from '../gateway/PersonalizationClient';

export type AssistantAvatarStatus = 'idle' | 'loading' | 'ready' | 'saving' | 'error';

export interface AssistantAvatarState {
  readonly value: string | null;
  readonly name: string;
  readonly status: AssistantAvatarStatus;
  readonly error: string | null;
}

const INITIAL_STATE: AssistantAvatarState = {
  value: null,
  name: 'Zavorth',
  status: 'idle',
  error: null,
};

export const assistantAvatarStore = atom<AssistantAvatarState>(INITIAL_STATE);

let loadPromise: Promise<void> | null = null;
let saveSequence = 0;

/**
 * Loads the stored avatar once. Concurrent callers share the same request;
 * a failed load is retried on the next call.
 */
export function ensureAssistantAvatarLoaded(): Promise<void> {
  const current = assistantAvatarStore.get();
  if (current.status === 'ready' || current.status === 'saving') {
    return Promise.resolve();
  }
  if (loadPromise) return loadPromise;

  loadPromise = (async () => {
    assistantAvatarStore.set({
      ...assistantAvatarStore.get(),
      status: 'loading',
      error: null,
    });

    const result = await fetchAssistantAvatarIdentity();
    if (!result.ok) {
      assistantAvatarStore.set({
        ...assistantAvatarStore.get(),
        status: 'error',
        error: result.error,
      });
      return;
    }

    assistantAvatarStore.set({
      value: result.identity.avatar,
      name: result.identity.name,
      status: 'ready',
      error: null,
    });
  })().finally(() => {
    loadPromise = null;
  });

  return loadPromise;
}

/**
 * Applies an avatar value, or clears it when `value` is null.
 *
 * The new value is visible immediately with status `saving`; a failed write
 * restores the previous value and surfaces the error.
 */
export async function saveAssistantAvatar(value: string | null): Promise<boolean> {
  const previousState = assistantAvatarStore.get();
  const requestId = ++saveSequence;

  assistantAvatarStore.set({
    ...previousState,
    value,
    status: 'saving',
    error: null,
  });

  const result = await patchAssistantAvatar(value);
  if (requestId !== saveSequence) {
    return false;
  }

  if (!result.ok) {
    assistantAvatarStore.set({
      ...previousState,
      status: 'ready',
      error: result.error,
    });
    return false;
  }

  assistantAvatarStore.set({
    ...previousState,
    value: result.current,
    status: 'ready',
    error: null,
  });
  return true;
}

export function resetAssistantAvatar(): Promise<boolean> {
  return saveAssistantAvatar(null);
}

/** Forces a fresh read from the server, e.g. after the agent changed it. */
export function refreshAssistantAvatar(): Promise<void> {
  assistantAvatarStore.set({
    ...assistantAvatarStore.get(),
    status: 'idle',
    error: null,
  });
  return ensureAssistantAvatarLoaded();
}
