import React, { useState, useMemo } from 'react';
import {
  IconSearch,
  IconChevronRight,
  IconChevronDown,
  IconCopy,
  IconCheck,
  IconCode,
  IconListTree,
} from '@tabler/icons-react';

export interface StudioJsonViewerProps {
  readonly content: string;
  readonly onChange?: ((newContent: string) => void) | undefined;
}

interface JsonNodeProps {
  readonly nodeKey?: string | undefined;
  readonly value: unknown;
  readonly path: string;
  readonly depth?: number | undefined;
  readonly searchQuery?: string | undefined;
}

const JsonNode: React.FC<JsonNodeProps> = ({
  nodeKey,
  value,
  path,
  depth = 0,
  searchQuery = '',
}) => {
  const [isExpanded, setIsExpanded] = useState<boolean>(depth < 2);
  const [copiedPath, setCopiedPath] = useState<boolean>(false);

  const isObject = value !== null && typeof value === 'object';
  const isArray = Array.isArray(value);

  const handleCopyPath = (e: React.MouseEvent) => {
    e.stopPropagation();
    navigator.clipboard.writeText(path);
    setCopiedPath(true);
    setTimeout(() => setCopiedPath(false), 1500);
  };

  // Primitive value rendering
  if (!isObject) {
    const valType = typeof value;
    const formatted =
      valType === 'string'
        ? `"${value}"`
        : value === null
        ? 'null'
        : String(value);

    const valColor =
      valType === 'string'
        ? 'text-zv-success'
        : valType === 'number'
        ? 'text-zv-info'
        : valType === 'boolean'
        ? 'text-zv-violet'
        : 'text-zv-danger';

    return (
      <div
        className="group flex items-center py-0.5 px-1 rounded hover:bg-zv-hover/50 font-mono text-[11px] leading-5"
        style={{ paddingLeft: `${depth * 16 + 4}px` }}
      >
        {nodeKey !== undefined && (
          <span className="text-zv-secondary font-medium mr-1.5">{nodeKey}:</span>
        )}
        <span className={`${valColor} break-all`}>{formatted}</span>
        <button
          type="button"
          onClick={handleCopyPath}
          className="ml-2 opacity-0 group-hover:opacity-100 p-0.5 rounded text-zv-muted hover:text-zv-primary transition-opacity"
          title={`Copy path: ${path}`}
        >
          {copiedPath ? <IconCheck size={10} className="text-zv-success" /> : <IconCopy size={10} />}
        </button>
      </div>
    );
  }

  const entries = Object.entries(value as Record<string, unknown>);
  const childCount = entries.length;

  return (
    <div className="font-mono text-[11px] leading-5">
      <div
        onClick={() => setIsExpanded(!isExpanded)}
        className="group flex items-center py-0.5 px-1 rounded hover:bg-zv-hover/60 cursor-pointer select-none"
        style={{ paddingLeft: `${depth * 16}px` }}
      >
        <span className="text-zv-muted mr-1">
          {isExpanded ? <IconChevronDown size={12} /> : <IconChevronRight size={12} />}
        </span>

        {nodeKey !== undefined && (
          <span className="text-zv-accent font-semibold mr-1.5">{nodeKey}:</span>
        )}

        <span className="text-zv-muted">
          {isArray ? `[${childCount}]` : `{${childCount}}`}
        </span>

        <button
          type="button"
          onClick={handleCopyPath}
          className="ml-2 opacity-0 group-hover:opacity-100 p-0.5 rounded text-zv-muted hover:text-zv-primary transition-opacity"
          title={`Copy path: ${path}`}
        >
          {copiedPath ? <IconCheck size={10} className="text-zv-success" /> : <IconCopy size={10} />}
        </button>
      </div>

      {isExpanded && (
        <div className="border-l border-zv-line/40 ml-2">
          {entries.map(([k, v]) => (
            <JsonNode
              key={k}
              nodeKey={k}
              value={v}
              path={path ? `${path}.${k}` : k}
              depth={depth + 1}
              searchQuery={searchQuery}
            />
          ))}
        </div>
      )}
    </div>
  );
};

export const StudioJsonViewer: React.FC<StudioJsonViewerProps> = ({
  content,
  onChange,
}) => {
  const [viewMode, setViewMode] = useState<'tree' | 'raw'>('tree');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [copiedAll, setCopiedAll] = useState<boolean>(false);

  const { parsedJson, parseError } = useMemo(() => {
    try {
      const parsed = JSON.parse(content);
      return { parsedJson: parsed, parseError: null };
    } catch (err) {
      return {
        parsedJson: null,
        parseError: err instanceof Error ? err.message : 'Invalid JSON format',
      };
    }
  }, [content]);

  const handleCopyFormatted = () => {
    try {
      const formatted = JSON.stringify(parsedJson, null, 2);
      navigator.clipboard.writeText(formatted);
      setCopiedAll(true);
      setTimeout(() => setCopiedAll(false), 2000);
    } catch {
      navigator.clipboard.writeText(content);
    }
  };

  return (
    <div data-testid="studio-json-viewer" className="flex-1 flex flex-col overflow-hidden bg-zv-code">
      {/* JSON Viewer Header */}
      <header className="h-8 px-3 bg-zv-canvas/70 border-b border-zv-line flex items-center justify-between text-[11px] text-zv-muted shrink-0 select-none font-mono">
        {/* Left: View Mode Toggle */}
        <div className="flex items-center gap-1.5">
          <div className="flex items-center gap-0.5 bg-zv-sunken p-0.5 rounded border border-zv-line font-sans text-[10.5px]">
            <button
              type="button"
              onClick={() => setViewMode('tree')}
              className={`flex items-center gap-1 px-2 py-0.5 rounded transition-colors cursor-pointer ${
                viewMode === 'tree' ? 'bg-zv-raised text-zv-primary font-medium shadow-xs' : 'text-zv-muted hover:text-zv-primary'
              }`}
            >
              <IconListTree size={12} />
              <span>Tree</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('raw')}
              className={`flex items-center gap-1 px-2 py-0.5 rounded transition-colors cursor-pointer ${
                viewMode === 'raw' ? 'bg-zv-raised text-zv-primary font-medium shadow-xs' : 'text-zv-muted hover:text-zv-primary'
              }`}
            >
              <IconCode size={12} />
              <span>Raw</span>
            </button>
          </div>

          {parseError ? (
            <span className="text-zv-danger text-[10px] bg-zv-danger-soft px-2 py-0.5 rounded border border-zv-line-danger/20">
              Parse Error
            </span>
          ) : (
            <span className="text-zv-success text-[10px] bg-zv-success-soft px-2 py-0.5 rounded border border-zv-line-success/20">
              Valid JSON
            </span>
          )}
        </div>

        {/* Right: Search & Copy */}
        <div className="flex items-center gap-2">
          {viewMode === 'tree' && (
            <div className="flex items-center gap-1 bg-zv-sunken px-2 py-0.5 rounded border border-zv-line">
              <IconSearch size={11} className="text-zv-muted" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search keys/values..."
                className="bg-transparent border-none outline-none text-[10.5px] text-zv-primary w-28 focus:w-40 transition-all font-sans"
              />
            </div>
          )}

          <button
            type="button"
            onClick={handleCopyFormatted}
            className="flex items-center gap-1 px-2 py-0.5 rounded bg-zv-sunken border border-zv-line hover:text-zv-primary transition-colors cursor-pointer text-[10.5px]"
          >
            {copiedAll ? <IconCheck size={12} className="text-zv-success" /> : <IconCopy size={12} />}
            <span>{copiedAll ? 'Copied' : 'Copy'}</span>
          </button>
        </div>
      </header>

      {/* Main Body */}
      <div className="flex-1 overflow-auto p-4 scrollbar-thin">
        {parseError ? (
          <div className="p-4 rounded-xl bg-zv-danger-soft border border-zv-line-danger/30 text-zv-danger text-[12px] font-mono">
            <strong>JSON Syntax Error:</strong>
            <p className="mt-1 text-[11px]">{parseError}</p>
          </div>
        ) : viewMode === 'tree' ? (
          <div className="max-w-3xl">
            <JsonNode value={parsedJson} path="$" searchQuery={searchQuery} />
          </div>
        ) : (
          <textarea
            value={content}
            onChange={(e) => onChange?.(e.target.value)}
            className="w-full h-full bg-transparent text-zv-secondary resize-none outline-none font-mono text-[11.5px] leading-relaxed scrollbar-thin"
            spellCheck={false}
          />
        )}
      </div>
    </div>
  );
};
