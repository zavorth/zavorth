import React, { useEffect, useState } from 'react';
import { IconAppWindow } from '@tabler/icons-react';
import { useTranslator } from '@zavorth/ui';
import { desktopBridge } from '@/core/bridge/DesktopBridge';
import {
  readStoredArtifactWindowPayload,
  type ArtifactWindowPayload,
} from '@/core/studio/openArtifactWindow';

export interface ArtifactAppSurfaceProps {
  readonly surfaceId?: string;
}

export const ArtifactAppSurface: React.FC<ArtifactAppSurfaceProps> = ({ surfaceId = '' }) => {
  const t = useTranslator();
  const [payload] = useState<ArtifactWindowPayload | null>(() =>
    readStoredArtifactWindowPayload(surfaceId),
  );
  const [loadedText, setLoadedText] = useState<string | null>(null);

  useEffect(() => {
    if (!payload) return;
    document.title = payload.title || 'Zavorth';
    if (payload.html || payload.code || !payload.filePath) return;

    if (!desktopBridge.isElectron) return;
    let active = true;
    void desktopBridge
      .readFile({ path: payload.filePath })
      .then((res) => {
        if (active && typeof res?.content === 'string') {
          setLoadedText(res.content);
        }
      })
      .catch((err: unknown) => {
        console.warn('[ArtifactAppSurface] Failed to read artifact file:', err);
      });
    return () => {
      active = false;
    };
  }, [payload]);

  const rawContent = payload?.html ?? loadedText ?? payload?.code ?? null;
  const isHtml = Boolean(
    payload?.html ||
      payload?.filePath?.toLowerCase().endsWith('.html') ||
      payload?.filePath?.toLowerCase().endsWith('.htm') ||
      (rawContent && rawContent.trimStart().startsWith('<')),
  );

  return (
    <div
      data-testid="artifact-app-window"
      className="h-screen w-screen bg-zv-canvas text-zv-primary flex flex-col overflow-hidden select-none"
    >
      <header className="h-10 px-3.5 border-b border-zv-line bg-zv-raised/70 flex items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <IconAppWindow size={14} stroke={1.7} className="text-zv-accent-solid shrink-0" />
          <span className="text-[12.5px] font-medium text-zv-primary truncate">
            {payload?.title || t('studio.openInWindow')}
          </span>
        </div>
        {payload?.filePath && (
          <span className="text-[11px] font-mono text-zv-muted truncate max-w-[45%]">
            {payload.filePath}
          </span>
        )}
      </header>

      <main className="flex-1 min-h-0 bg-zv-canvas overflow-auto">
        {!payload ? (
          <div className="h-full flex items-center justify-center text-[12.5px] text-zv-muted">
            {t('common.empty')}
          </div>
        ) : rawContent && isHtml ? (
          <iframe
            title={payload.title}
            sandbox="allow-scripts allow-forms allow-modals"
            srcDoc={rawContent}
            className="w-full h-full border-0 bg-white"
          />
        ) : rawContent ? (
          <pre className="p-4 text-[12px] font-mono text-zv-primary whitespace-pre-wrap select-text leading-relaxed">
            {rawContent}
          </pre>
        ) : (
          <div className="h-full flex items-center justify-center text-[12.5px] text-zv-muted">
            {payload.filePath || t('common.empty')}
          </div>
        )}
      </main>
    </div>
  );
};
