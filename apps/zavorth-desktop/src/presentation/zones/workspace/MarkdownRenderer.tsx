import React, { memo, useCallback } from 'react';
import { useStore } from '@nanostores/react';
import { redactSecretsText } from '@/core/settings/DomainRuntimeConsumers';
import {
  RichMessageBody,
  useStreamingReveal,
  type ChatAttachment,
  type EmbedOutcome,
  type ChatFirstActionSpec,
  type MediaLightboxItem,
  type ParsedCitation,
  type RichCodeBlockSlotProps,
  type RichLinkPreviewMetadata,
  type RichWidgetSpecPayload,
} from '@zavorth/ui/features/chat';
import { desktopBridge } from '@/core/bridge/DesktopBridge';
import { createGatewayGroup, openGroupChatSession } from '@/core/gateway/GatewayStores';
import { getRendererGatewayClient } from '@/core/gateway/RendererGatewayClient';
import { selectRoomConversation } from '@/core/conversation/ConversationStore';
import {
  saveBot,
  selectedBotIdStore,
  selectedGroupIdStore,
  setSelectedBotId,
  setSidebarTab,
  spawnBotSession,
} from '@/core/session/SessionBus';
import { openSurface } from '@/core/shell/SurfaceBus';
import { openFileInStudio } from '@/core/studio/StudioStore';
import { openRightPaneTab } from '@/core/workspace/workspaceLayoutStorage';
import {
  $browserNavigationNonce,
  $browserTargetUrl,
  openFileExternally,
  openFileInSidePanel,
  openMediaLightbox,
  openSourcesInRightRail,
  openUrlExternally,
  openUrlInEmbeddedBrowser,
  resolveFaviconDataUrl,
} from '@/core/workspace/surfaceNavigationStore';
import { $desktopWidgets, recordDesktopWidgetOutcome, upsertDesktopWidget } from '@/core/prism/widgetsStore';
import { CodeSyntaxView } from './CodeSyntaxView';
import { PrismWidgetCard } from './prism/PrismWidgetCard';
import { rendererLogger } from '../../../core/logging/rendererLogger.js';

const linkPreviewCache = new Map<string, Promise<RichLinkPreviewMetadata | null>>();

function fetchCachedLinkPreview(url: string): Promise<RichLinkPreviewMetadata | null> {
  const existing = linkPreviewCache.get(url);
  if (existing) return existing;
  const req = desktopBridge
    .fetchBrowserReader(url)
    .then((res) => {
      if (!res || !res.ok) return null;
      return {
        title: res.title || undefined,
        description: res.description || res.paragraphs?.[0] || undefined,
        imageUrl: res.heroImageUrl || undefined,
        faviconUrl: res.faviconUrl || undefined,
        host: res.host || undefined,
        finalUrl: res.finalUrl || url,
      };
    })
    .catch(() => null);
  linkPreviewCache.set(url, req);
  return req;
}

export interface MarkdownRendererProps {
  readonly content: string;
  readonly attachments?: readonly ChatAttachment[] | undefined;
  readonly widgetIds?: readonly string[] | undefined;
  readonly isStreaming?: boolean | undefined;
  readonly className?: string | undefined;
  readonly onOpenLightbox?: ((item: MediaLightboxItem) => void) | undefined;
  readonly onOpenInFiles?: ((filePath: string) => void) | undefined;
  readonly onOpenFileExternal?: ((filePath: string) => void) | undefined;
  readonly onOpenUrl?: ((url: string) => void) | undefined;
  readonly onOpenSources?: ((sources: readonly ParsedCitation[]) => void) | undefined;
  readonly onOpenExternalUrl?: ((url: string) => void) | undefined;
  readonly resolveFaviconUrl?: ((url: string) => Promise<string | null>) | undefined;
  readonly onWidgetIntent?: ((prompt: string) => void) | undefined;
}

const MARKDOWN_RENDERER_COMPARE_KEYS: readonly (keyof MarkdownRendererProps)[] = [
  'content', 'attachments', 'widgetIds', 'isStreaming', 'className',
  'onOpenLightbox', 'onOpenInFiles', 'onOpenFileExternal', 'onOpenUrl',
  'onOpenSources', 'onOpenExternalUrl', 'resolveFaviconUrl', 'onWidgetIntent',
];

/**
 * Value equality for memoization: content compares directly; attachment and
 * widget id lists compare element-wise (the transcript rebuilds these arrays
 * on store ticks while the message itself is unchanged); callbacks compare
 * by reference (callers stabilize them).
 */
function markdownRendererPropsEqual(previous: MarkdownRendererProps, next: MarkdownRendererProps): boolean {
  for (const key of MARKDOWN_RENDERER_COMPARE_KEYS) {
    const before = previous[key];
    const after = next[key];
    if (before === after) continue;
    if (key === 'widgetIds' || key === 'attachments') {
      const a = [...((before as readonly unknown[] | undefined) ?? [])];
      const b = [...((after as readonly unknown[] | undefined) ?? [])];
      if (a.length === b.length && a.every((value, index) => value === b[index])) continue;
      return false;
    }
    return false;
  }
  return true;
}

const MarkdownRendererInner: React.FC<MarkdownRendererProps> = ({
  content,
  attachments,
  widgetIds,
  isStreaming = false,
  className = '',
  onOpenLightbox,
  onOpenInFiles,
  onOpenFileExternal,
  onOpenUrl,
  onOpenSources,
  onOpenExternalUrl,
  resolveFaviconUrl,
  onWidgetIntent,
}) => {
  const widgets = useStore($desktopWidgets);
  const revealedContent = useStreamingReveal(content, isStreaming);

  const handleRenderCodeContent = useCallback(
    ({ language, code, isWrapped }: RichCodeBlockSlotProps) => (
      <CodeSyntaxView content={code} language={language} isWrapped={isWrapped} />
    ),
    [],
  );

  const handleRenderWidget = useCallback(
    (specOrId: RichWidgetSpecPayload | string) => {
      if (typeof specOrId === 'string') {
        const stored = widgets[specOrId];
        if (!stored) {
          return null;
        }
        return (
          <PrismWidgetCard
            spec={stored}
            variant="inline"
            onIntent={onWidgetIntent}
            onOpenLightbox={onOpenLightbox}
          />
        );
      }
      return (
        <PrismWidgetCard
          spec={{
            id: specOrId.id,
            title: specOrId.title,
            template: specOrId.template,
            widgetCode: specOrId.widgetCode,
            report: specOrId.report,
            size: specOrId.size ?? 'inline',
            state: specOrId.state,
          }}
          variant="inline"
          onIntent={onWidgetIntent}
          onOpenLightbox={onOpenLightbox}
        />
      );
    },
    [widgets, onWidgetIntent, onOpenLightbox],
  );

  // Embeds (sheet/map) report structured outcomes; persist them through the
  // same widget store Prism widgets use, so an embed result is durable and
  // auditable exactly like a widget outcome.
  const handleEmbedOutcome = useCallback((outcome: EmbedOutcome) => {
    const raw = `${outcome.kind}::${outcome.summary}`;
    let hash = 5381;
    for (let i = 0; i < raw.length; i += 1) {
      hash = (hash * 33) ^ raw.charCodeAt(i);
    }
    const widgetId = `embed_${(hash >>> 0).toString(36)}`;
    upsertDesktopWidget({
      id: widgetId,
      title: outcome.kind,
      template: outcome.kind === 'sheet' ? 'data-table' : outcome.kind === 'map-marker' ? 'map-view' : undefined,
      report: outcome.data,
    });
    recordDesktopWidgetOutcome(widgetId, outcome);
  }, []);

  const handleChatFirstAction = useCallback(async (spec: ChatFirstActionSpec) => {
    const isBotGroup = spec.kind === 'create-bot-group' || (spec.kind === 'create-room' && spec.scope === 'bots');
    if (isBotGroup) {
      const group = await createGatewayGroup(spec.title, spec.members ?? []);
      setSidebarTab('bots');
      selectedBotIdStore.set(null);
      selectedGroupIdStore.set(group.id);
      openGroupChatSession(group.id, group.memberIds);
      openSurface('workspace');
      return;
    }
    if (spec.kind === 'create-room') {
      const client = getRendererGatewayClient() as
        | {
            readonly createConversation?: (params: {
              readonly name: string;
              readonly visibility: 'public';
              readonly topic?: string;
            }) => Promise<{ readonly conversation?: { readonly id: string; readonly memberSessionIds?: readonly string[] } }>;
            readonly call?: <T>(method: string, params: Record<string, unknown>) => Promise<T>;
          }
        | null;
      let createdRoomId: string | null = null;
      let createdMembers: readonly string[] = spec.members ?? [];
      try {
        const payload = {
          name: spec.title,
          visibility: 'public' as const,
          ...(spec.description ? { topic: spec.description } : {}),
        };
        const created = client?.createConversation
          ? await client.createConversation(payload)
          : client?.call
            ? await client.call<{
                readonly conversation?: { readonly id: string; readonly memberSessionIds?: readonly string[] };
              }>('conversation.create', payload)
            : null;
        if (created?.conversation?.id) {
          createdRoomId = created.conversation.id;
          createdMembers = created.conversation.memberSessionIds ?? createdMembers;
        }
      } catch (error) { rendererLogger.debug('Fallback to gateway group creation if conversation.create is unavailable', error); }
      if (!createdRoomId) {
        const group = await createGatewayGroup(spec.title, spec.members ?? []);
        createdRoomId = group.id;
        createdMembers = group.memberIds;
      }
      selectRoomConversation({
        id: createdRoomId,
        memberSessionIds: createdMembers,
      });
      openSurface('conversations');
      return;
    }
    if (spec.kind === 'create-bot') {
      const slug = spec.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || `bot-${Date.now()}`;
      const botId = `bot-${slug}`;
      const mandate = (spec.description ?? spec.title).trim().replace(/\.+$/, '');
      saveBot({
        id: botId,
        name: spec.title,
        role: mandate,
        avatar: 'bot',
        composition: 'specialist',
        isolationMode: 'direct',
        presence: 'idle',
        mandate,
        agentsMd: spec.instructions ?? spec.description ?? '',
        shape: 'gumdrop',
        color: 'var(--zv-alias-success-solid)',
      });
      setSidebarTab('bots');
      setSelectedBotId(botId);
      openSurface('workspace');
      void spawnBotSession(botId);
    }
  }, []);

  const handleOpenCodeInStudio = useCallback(
    ({ language, code }: { readonly language: string; readonly code: string }) => {
      const ext = language.trim().toLowerCase() === 'htm' ? 'htm' : 'html';
      openFileInStudio(`chat-preview.${ext}`, code, 'html');
      openRightPaneTab('studio');
    },
    [],
  );

  const handleOpenCodeInBrowser = useCallback(
    ({ code }: { readonly language: string; readonly code: string }) => {
      const dataUrl = `data:text/html;charset=utf-8,${encodeURIComponent(code)}`;
      $browserTargetUrl.set(dataUrl);
      $browserNavigationNonce.set($browserNavigationNonce.get() + 1);
      openRightPaneTab('browser');
    },
    [],
  );

  const safeContent = redactSecretsText(revealedContent);

  return (
    <RichMessageBody
      content={safeContent}
      attachments={attachments}
      widgetIds={widgetIds}
      isStreaming={isStreaming}
      className={className}
      onOpenLightbox={onOpenLightbox ?? openMediaLightbox}
      onOpenInFiles={onOpenInFiles ?? openFileInSidePanel}
      onOpenFileExternal={onOpenFileExternal ?? openFileExternally}
      onOpenUrl={onOpenUrl ?? openUrlInEmbeddedBrowser}
      onOpenSources={onOpenSources ?? openSourcesInRightRail}
      onOpenExternalUrl={onOpenExternalUrl ?? openUrlExternally}
      resolveFaviconUrl={resolveFaviconUrl ?? resolveFaviconDataUrl}
      resolveLinkPreview={fetchCachedLinkPreview}
      renderCodeContent={handleRenderCodeContent}
      renderWidget={handleRenderWidget}
      onChatFirstAction={handleChatFirstAction}
      onEmbedOutcome={handleEmbedOutcome}
      onSelectAskOption={onWidgetIntent}
      onSelectFollowUp={onWidgetIntent}
      onVisualizeTable={onWidgetIntent}
      onOpenCodeInStudio={handleOpenCodeInStudio}
      onOpenCodeInBrowser={handleOpenCodeInBrowser}
    />
  );
};

/**
 * Memoized renderer: a settled message must not be re-parsed (markdown, and
 * KaTeX when it contains math) just because a sibling message was appended
 * or a token streamed elsewhere in the transcript.
 */
export const MarkdownRenderer = memo(MarkdownRendererInner, markdownRendererPropsEqual);
