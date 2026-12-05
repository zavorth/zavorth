/*
 * The assistant avatar hook.
 *
 * It joins the persisted value to the renderable face: the store supplies the
 * compact value and the assistant name, and an `image:` value is resolved to
 * a safe local URL through the same artifact resolver the rest of the desktop
 * uses. The renderer stays synchronous; the URL arrives when it is ready and
 * the initials hold the place until then.
 */

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useStore } from '@nanostores/react';
import type { AssistantAvatarImageOption, ChatAttachment } from '@zavorth/ui';
import { parseAssistantAvatarValue } from '@zavorth/ui';
import { $artifactsLibrary, loadArtifactsLibrary } from '../artifacts/ArtifactsLibraryBus';
import { uploadAttachmentToGateway } from '../conversation/DesktopConversationService';
import { resolveMediaSource } from '../gateway/ArtifactMediaResolver';
import { getRendererGatewayClient } from '../gateway/RendererGatewayClient';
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
  readonly imageOptions: readonly AssistantAvatarImageOption[];
  readonly imageUploadBusy: boolean;
  readonly imageUploadError: string | null;
  readonly uploadImageFile: (file: File) => Promise<boolean>;
  readonly setAvatar: (value: string) => Promise<boolean>;
  readonly reset: () => Promise<boolean>;
}

export function useAssistantAvatar(): UseAssistantAvatarResult {
  const state = useStore(assistantAvatarStore);
  const artifactsState = useStore($artifactsLibrary);
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [imageUploadBusy, setImageUploadBusy] = useState(false);
  const [imageUploadError, setImageUploadError] = useState<string | null>(null);

  useEffect(() => {
    void ensureAssistantAvatarLoaded();
    if (artifactsState.items.length === 0 && !artifactsState.loading) {
      void loadArtifactsLibrary();
    }
  }, [artifactsState.items.length, artifactsState.loading]);

  const imageOptions = useMemo<readonly AssistantAvatarImageOption[]>(
    () =>
      artifactsState.items
        .filter((item) => item.category === 'image')
        .map((item) => ({
          artifactId: item.id,
          title: item.title,
          previewUrl: item.previewUrl,
        })),
    [artifactsState.items],
  );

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
      if (parsed?.kind === 'image' && parsed.payload === artifactId && imageUrl) {
        return imageUrl;
      }
      return imageOptions.find((option) => option.artifactId === artifactId)?.previewUrl ?? null;
    },
    [state.value, imageUrl, imageOptions],
  );

  const uploadImageFile = useCallback(async (file: File): Promise<boolean> => {
    const client = getRendererGatewayClient();
    if (!client || client.state !== 'connected') {
      setImageUploadError('Gateway is disconnected.');
      return false;
    }
    setImageUploadBusy(true);
    setImageUploadError(null);
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const receipt = await uploadAttachmentToGateway(client, {
        name: file.name,
        mimeType: file.type || 'image/png',
        bytes,
      });
      const saved = await saveAssistantAvatar(`image:${receipt.uploadId}`);
      if (saved) {
        void loadArtifactsLibrary();
      }
      return saved;
    } catch (error: unknown) {
      setImageUploadError(error instanceof Error ? error.message : 'Failed to upload image.');
      return false;
    } finally {
      setImageUploadBusy(false);
    }
  }, []);

  return {
    ...state,
    imageUrl,
    resolveImage,
    imageOptions,
    imageUploadBusy,
    imageUploadError,
    uploadImageFile,
    setAvatar: saveAssistantAvatar,
    reset: resetAssistantAvatar,
  };
}
