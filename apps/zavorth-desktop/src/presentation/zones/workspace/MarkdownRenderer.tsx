import React, { useCallback } from 'react';
import { useStore } from '@nanostores/react';
import {
  RichMessageBody,
  type ChatAttachment,
  type MediaLightboxItem,
  type ParsedCitation,
  type RichCodeBlockSlotProps,
  type RichWidgetSpecPayload,
} from '@zavorth/ui/features/chat';
import { $desktopWidgets } from '@/core/prism/widgetsStore';
import { CodeSyntaxView } from './CodeSyntaxView';
import { PrismWidgetCard } from './prism/PrismWidgetCard';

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

export const MarkdownRenderer: React.FC<MarkdownRendererProps> = ({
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

  return (
    <RichMessageBody
      content={content}
      attachments={attachments}
      widgetIds={widgetIds}
      isStreaming={isStreaming}
      className={className}
      onOpenLightbox={onOpenLightbox}
      onOpenInFiles={onOpenInFiles}
      onOpenFileExternal={onOpenFileExternal}
      onOpenUrl={onOpenUrl}
      onOpenSources={onOpenSources}
      onOpenExternalUrl={onOpenExternalUrl}
      resolveFaviconUrl={resolveFaviconUrl}
      renderCodeContent={handleRenderCodeContent}
      renderWidget={handleRenderWidget}
    />
  );
};
