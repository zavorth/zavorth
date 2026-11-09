import React, { useState, useMemo } from 'react';

export interface PreviewArtifactData {
  readonly id: string;
  readonly title: string;
  readonly kind: 'html' | 'markdown' | 'svg' | 'text';
  readonly content: string;
  readonly version: number;
  readonly maxVersion: number;
  readonly versions: Record<number, string>;
}

export interface PreviewArtifactProps {
  readonly artifact: PreviewArtifactData;
  readonly themeTokens?: {
    readonly bgEditor?: string;
    readonly textPrimary?: string;
    readonly border?: string;
  };
  readonly onVersionChange?: (newVersion: number) => void;
  readonly onClose?: () => void;
}

export function injectThemePrelude(
  rawHtml: string,
  tokens?: { bgEditor?: string; textPrimary?: string; border?: string },
): string {
  const bg = tokens?.bgEditor || '#0d1117';
  const text = tokens?.textPrimary || '#c9d1d9';
  const border = tokens?.border || '#30363d';

  const styleTag = `
<style id="zavorth-theme-prelude">
  :root {
    --ui-bg-editor: ${bg};
    --ui-text-primary: ${text};
    --ui-border: ${border};
  }
  html, body {
    background-color: ${bg} !important;
    color: ${text} !important;
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
    margin: 0;
    padding: 12px;
  }
</style>
`;

  if (rawHtml.includes('</head>')) {
    return rawHtml.replace('</head>', `${styleTag}</head>`);
  }
  return `${styleTag}${rawHtml}`;
}

export const PreviewArtifact: React.FC<PreviewArtifactProps> = ({
  artifact,
  themeTokens,
  onVersionChange,
  onClose,
}) => {
  const [currentVersion, setCurrentVersion] = useState<number>(artifact.version);
  const [mode, setMode] = useState<'rendered' | 'source'>('rendered');
  const [copied, setCopied] = useState<boolean>(false);

  const activeContent = useMemo(() => {
    return artifact.versions[currentVersion] || artifact.content;
  }, [artifact, currentVersion]);

  const themedHtml = useMemo(() => {
    return injectThemePrelude(activeContent, themeTokens);
  }, [activeContent, themeTokens]);

  const handlePrev = (): void => {
    if (currentVersion > 1) {
      const next = currentVersion - 1;
      setCurrentVersion(next);
      onVersionChange?.(next);
    }
  };

  const handleNext = (): void => {
    if (currentVersion < artifact.maxVersion) {
      const next = currentVersion + 1;
      setCurrentVersion(next);
      onVersionChange?.(next);
    }
  };

  const handleCopy = async (): Promise<void> => {
    try {
      await navigator.clipboard.writeText(activeContent);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Fallback
    }
  };

  return (
    <div className="flex flex-col h-full bg-[#0d1117] text-[#c9d1d9] border-l border-[#30363d] select-none">
      {/* Header */}
      <div className="flex items-center justify-between px-3 py-2 border-b border-[#30363d] bg-[#161b22]">
        <div className="flex items-center gap-2 overflow-hidden">
          <span className="font-semibold text-xs tracking-wide truncate text-[#f0f6fc]">
            {artifact.title}
          </span>
          <span className="text-[10px] uppercase font-mono px-1.5 py-0.5 rounded bg-[#21262d] text-[#8b949e]">
            {artifact.kind}
          </span>
        </div>

        {/* Actions */}
        <div className="flex items-center gap-2">
          {/* Stepper */}
          <div className="flex items-center bg-[#21262d] border border-[#30363d] rounded text-xs">
            <button
              onClick={handlePrev}
              disabled={currentVersion <= 1}
              className="px-2 py-0.5 hover:bg-[#30363d] disabled:opacity-40 disabled:cursor-not-allowed"
              title="Previous version"
            >
              &lt;
            </button>
            <span className="px-2 font-mono text-[11px] text-[#8b949e]">
              v{currentVersion}/{artifact.maxVersion}
            </span>
            <button
              onClick={handleNext}
              disabled={currentVersion >= artifact.maxVersion}
              className="px-2 py-0.5 hover:bg-[#30363d] disabled:opacity-40 disabled:cursor-not-allowed"
              title="Next version"
            >
              &gt;
            </button>
          </div>

          {/* Mode Switcher */}
          <div className="flex bg-[#21262d] border border-[#30363d] rounded text-xs p-0.5">
            <button
              onClick={() => setMode('rendered')}
              className={`px-2 py-0.5 rounded transition-colors ${
                mode === 'rendered' ? 'bg-[#30363d] text-[#f0f6fc] font-medium' : 'text-[#8b949e]'
              }`}
            >
              Preview
            </button>
            <button
              onClick={() => setMode('source')}
              className={`px-2 py-0.5 rounded transition-colors ${
                mode === 'source' ? 'bg-[#30363d] text-[#f0f6fc] font-medium' : 'text-[#8b949e]'
              }`}
            >
              Source
            </button>
          </div>

          {/* Copy Button */}
          <button
            onClick={handleCopy}
            className="p-1 hover:bg-[#21262d] rounded text-[#8b949e] hover:text-[#f0f6fc] text-xs"
            title="Copy content"
          >
            {copied ? '✓' : 'Copy'}
          </button>

          {/* Close Button */}
          {onClose && (
            <button
              onClick={onClose}
              className="p-1 hover:bg-[#21262d] rounded text-[#8b949e] hover:text-[#f0f6fc] text-xs"
              title="Close artifact"
            >
              ✕
            </button>
          )}
        </div>
      </div>

      {/* Main Content Area */}
      <div className="flex-1 relative overflow-hidden bg-[#0d1117]">
        {mode === 'rendered' ? (
          <iframe
            srcDoc={themedHtml}
            sandbox="allow-scripts"
            className="w-full h-full border-none"
            title={artifact.title}
          />
        ) : (
          <pre className="p-4 font-mono text-xs overflow-auto h-full text-[#c9d1d9] whitespace-pre-wrap">
            {activeContent}
          </pre>
        )}
      </div>
    </div>
  );
};
