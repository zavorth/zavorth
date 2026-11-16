import React, { useState, useMemo } from 'react';
import {
  IconCopy,
  IconCheck,
  IconTextWrap,
  IconSearch,
} from '@tabler/icons-react';

export interface StudioCodeViewerProps {
  readonly content: string;
  readonly language: string;
  readonly onChange?: ((newContent: string) => void) | undefined;
  readonly isReadOnly?: boolean | undefined;
}

export const StudioCodeViewer: React.FC<StudioCodeViewerProps> = ({
  content,
  language,
  onChange,
  isReadOnly = false,
}) => {
  const [isWrapped, setIsWrapped] = useState<boolean>(true);
  const [copied, setCopied] = useState<boolean>(false);
  const [searchQuery, setSearchQuery] = useState<string>('');

  const lines = useMemo(() => content.split('\n'), [content]);

  const handleCopy = () => {
    navigator.clipboard.writeText(content);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const estimatedTokens = Math.ceil(content.length / 4);

  return (
    <div data-testid="studio-code-viewer" className="flex-1 flex flex-col overflow-hidden bg-zv-code font-mono text-[11.5px] leading-relaxed">
      {/* Code Viewer Secondary Toolbar */}
      <header className="h-7 px-3 bg-zv-canvas/70 border-b border-zv-line flex items-center justify-between text-[11px] text-zv-muted shrink-0 select-none">
        {/* Left: Language & Stats */}
        <div className="flex items-center gap-3 font-mono">
          <span className="uppercase text-zv-accent font-semibold text-[10.5px]">{language}</span>
          <span className="text-zv-line">|</span>
          <span>{lines.length} lines</span>
          <span>{content.length} chars</span>
          <span className="text-zv-muted">â‰ˆ {estimatedTokens} tokens</span>
        </div>

        {/* Right: Search + Word Wrap + Copy */}
        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1 bg-zv-sunken px-2 py-0.5 rounded border border-zv-line">
            <IconSearch size={11} className="text-zv-muted" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Filter buffer..."
              className="bg-transparent border-none outline-none text-[10.5px] text-zv-primary w-24 focus:w-36 transition-all font-sans"
            />
          </div>

          <button
            type="button"
            onClick={() => setIsWrapped(!isWrapped)}
            className="flex items-center gap-1 hover:text-zv-primary transition-colors cursor-pointer text-[10.5px]"
            title="Toggle Soft Word Wrap"
          >
            <IconTextWrap size={12} />
            <span>Wrap: {isWrapped ? 'ON' : 'OFF'}</span>
          </button>

          <button
            type="button"
            onClick={handleCopy}
            className="flex items-center gap-1 hover:text-zv-primary transition-colors cursor-pointer text-[10.5px]"
            title="Copy buffer to clipboard"
          >
            {copied ? <IconCheck size={12} className="text-zv-success" /> : <IconCopy size={12} />}
            <span>{copied ? 'Copied' : 'Copy'}</span>
          </button>
        </div>
      </header>

      {/* Main Gutter & Code Buffer */}
      <div className="flex-1 flex min-h-0 overflow-auto">
        {/* Line Numbers Gutter */}
        <div className="w-12 py-3 pr-3 pl-2 select-none text-zv-disabled text-right border-r border-zv-line/40 bg-zv-canvas/40 shrink-0 font-mono text-[11px]">
          {lines.map((_, idx) => (
            <div key={idx} className="h-5 leading-5">
              {idx + 1}
            </div>
          ))}
        </div>

        {/* Text Area Code Buffer */}
        <textarea
          value={content}
          readOnly={isReadOnly}
          onChange={(e) => onChange?.(e.target.value)}
          wrap={isWrapped ? 'soft' : 'off'}
          className="flex-1 h-full p-3 bg-transparent text-zv-secondary resize-none outline-none font-mono text-[11.5px] leading-5 scrollbar-thin scrollbar-thumb-zv-scrollbar"
          spellCheck={false}
          placeholder="Code buffer..."
        />
      </div>
    </div>
  );
};
