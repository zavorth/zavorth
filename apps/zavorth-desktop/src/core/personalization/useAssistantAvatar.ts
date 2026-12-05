/*
 * The assistant avatar hook.
 *
 * It joins the persisted value to the renderable face: the store supplies the
 * compact value and the assistant name, and an `image:` value is resolved to
 * a safe local URL through the same artifact resolver the rest of the desktop
 * uses. The renderer stays synchronous; the URL arrives when it is ready and
 * the initials hold the place until then.
 */

import { useCallback, useEffect, useState } from 'react';
import { useStore } from '@nanostores/react';
import type { ChatAttachment } from '@zavorth/ui';
import { parseAssistantAvatarValue } from '@zavorth/ui';
import { resolveMediaSource } from '../gateway/ArtifactMediaResolver';
import { getWorkspaceGatewayPort } from '../gateway/IWorkspaceGatewayPort';
import {
  assistantAvatarStore,
  ensureAssistantAvatarLoaded,
  resetAssistantAvatar,
  saveAssistantAvatar,
  type AssistantAvatarState,
} from './AssistantAvatarStore';

export interface UseAssistantAvatarResult extends AssistantAvatarState {
  /** The resolved URL for an `image:` avatar, or null while loading or missing. */
  readonly imageUrl: string | null;
  /** Pass to `AssistantAvatar`; resolves the current artifact only. */
  readonly resolveImage: (artifactId: string) => string | null;
  readonly setAvatar: (value: string) => Promise<boolean>;
  readonly reset: () => Promise<boolean>;
}

export function useAssistantAvatar(): UseAssistantAvatarResult {
  const state = useStore(assistantAvatarStore);
  const [imageUrl, setImageUrl] = useState<string | null>(null);

  useEffect(() => {
    void ensureAssistantAvatarLoaded();
  }, []);

  useEffect(() => {
    const parsed = parseAssistantAvatarValue(state.value);
    if (parsed?.kind !== 'image') {
      setImageUrl(null);
      return;
    }

    let cancelled = false;
    const attachment: ChatAttachment = {
      id: `assistant-avatar:${parsed.payload}`,
      kind: 'image',
      name: parsed.payload,
      mimeType: 'image/png',
      artifactId: parsed.payload,
      origin: 'artifact',
    };

    void resolveMediaSource(attachment, getWorkspaceGatewayPort()).then((url) => {
      if (!cancelled) setImageUrl(url);
    });

    return () => {
      cancelled = true;
    };
  }, [state.value]);

  const resolveImage = useCallback(
    (artifactId: string): string | null => {
      const parsed = parseAssistantAvatarValue(state.value);
      return parsed?.kind === 'image' && parsed.payload === artifactId ? imageUrl : null;
    },
    [state.value, imageUrl],
  );

  return {
    ...state,
    imageUrl,
    resolveImage,
    setAvatar: saveAssistantAvatar,
    reset: resetAssistantAvatar,
  };
}
