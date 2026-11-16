import React, { useState, useMemo } from 'react';
import {
  IconCopy,
  IconCheck,
  IconColumns,
  IconEye,
  IconEdit,
  IconMathFunction,
  IconTable,
  IconListCheck,
  IconQuote,
  IconCode,
} from '@tabler/icons-react';

export interface StudioMarkdownViewerProps {
  readonly content: string;
  readonly onChange?: ((newContent: string) => void) | undefined;
}

export const StudioMarkdownViewer: React.FC<StudioMarkdownViewerProps> = ({
  content,
  onChange,
}) => {
  const [layoutMode, setLayoutMode] = useState<'split' | 'preview' | 'edit'>('split');
  const [copiedCodeIdx, setCopiedCodeIdx] = useState<number | null>(null);

  const handleCopyCode = (snippet: string, idx: number) => {
    navigator.clipboard.writeText(snippet);
    setCopiedCodeIdx(idx);
    setTimeout(() => setCopiedCodeIdx(null), 2000);
  };

  const handleInsertText = (snippet: string) => {
    if (onChange) {
      onChange(content ? `${content}\n${snippet}` : snippet);
    }
  };

  // Render markdown blocks
  const renderedBlocks = useMemo(() => {
    const blocks = content.split(/\n\n+/);
    return blocks.map((block, idx) => {
      const trimmed = block.trim();

      // Math Block ($$...$$)
      if (trimmed.startsWith('$$') && trimmed.endsWith('$$')) {
        const mathExpr = trimmed.slice(2, -2).trim();
        return (
          <div
            key={idx}
            className="my-4 p-4 rounded-xl bg-zv-raised border border-zv-line-accent/30 text-center font-mono text-zv-accent shadow-xs overflow-x-auto"
          >
            <div className="text-[10px] uppercase tracking-wider text-zv-muted mb-1 font-sans flex items-center justify-center gap-1.5">
              <IconMathFunction size={12} className="text-zv-accent" />
              <span>KaTeX Mathematical Expression</span>
            </div>
            <div className="text-[15px] font-semibold tracking-wide py-1">{mathExpr}</div>
          </div>
        );
      }

      // GitHub Style Alerts
      if (trimmed.startsWith('> [!NOTE]') || trimmed.startsWith('> [!TIP]') || trimmed.startsWith('> [!IMPORTANT]') || trimmed.startsWith('> [!WARNING]') || trimmed.startsWith('> [!CAUTION]')) {
        const match = trimmed.match(/^>\s+\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\]\s*\n?([\s\S]*)$/i);
        const type = (match?.[1] || 'NOTE').toUpperCase();
        const text = (match?.[2] || trimmed).replace(/^>\s?/gm, '').trim();

        const badgeColor =
          type === 'WARNING' || type === 'CAUTION'
            ? 'border-zv-line-danger/40 bg-zv-danger-soft text-zv-danger'
            : type === 'TIP'
            ? 'border-zv-line-success/40 bg-zv-success-soft text-zv-success'
            : type === 'IMPORTANT'
            ? 'border-zv-line-violet/40 bg-zv-violet-soft text-zv-violet'
            : 'border-zv-line-accent/40 bg-zv-accent-soft text-zv-accent';

        return (
          <div key={idx} className={`my-3 p-3.5 rounded-xl border ${badgeColor} text-[12px] leading-relaxed`}>
            <div className="font-semibold uppercase tracking-wider text-[10px] mb-1 font-mono">
              [!{type}]
            </div>
            <div className="text-zv-primary">{text}</div>
          </div>
        );
      }

      // Code Block (```lang ... ```)
      if (trimmed.startsWith('```')) {
        const lines = trimmed.split('\n');
        const lang = lines[0].replace(/^```/, '').trim() || 'code';
        const code = lines.slice(1, -1).join('\n');
        const isCopied = copiedCodeIdx === idx;

        return (
          <div key={idx} className="my-4 rounded-xl border border-zv-line bg-zv-code overflow-hidden shadow-xs">
            <div className="h-7 px-3 bg-zv-canvas/60 border-b border-zv-line flex items-center justify-between text-[10.5px] font-mono text-zv-muted">
              <span className="uppercase text-zv-accent">{lang}</span>
              <button
                type="button"
                onClick={() => handleCopyCode(code, idx)}
                className="flex items-center gap-1 hover:text-zv-primary transition-colors cursor-pointer"
              >
                {isCopied ? <IconCheck size={12} className="text-zv-success" /> : <IconCopy size={12} />}
                <span>{isCopied ? 'Copied' : 'Copy'}</span>
              </button>
            </div>
            <pre className="p-3 text-[11.5px] font-mono text-zv-secondary overflow-x-auto leading-5 scrollbar-thin">
              <code>{code}</code>
            </pre>
          </div>
        );
      }

      // Headings
      if (trimmed.startsWith('# ')) {
        return (
          <h1 key={idx} className="text-[20px] font-bold text-zv-primary border-b border-zv-line pb-2.5 mt-5 mb-3 flex items-center justify-between">
            <span>{trimmed.slice(2)}</span>
            <span className="text-[10px] font-mono font-normal text-zv-muted">H1</span>
          </h1>
        );
      }
      if (trimmed.startsWith('## ')) {
        return (
          <h2 key={idx} className="text-[16px] font-semibold text-zv-primary mt-4 mb-2 flex items-center justify-between">
            <span>{trimmed.slice(3)}</span>
            <span className="text-[9.5px] font-mono font-normal text-zv-muted">H2</span>
          </h2>
        );
      }
      if (trimmed.startsWith('### ')) {
        return (
          <h3 key={idx} className="text-[13.5px] font-semibold text-zv-secondary mt-3 mb-1.5 flex items-center justify-between">
            <span>{trimmed.slice(4)}</span>
            <span className="text-[9px] font-mono font-normal text-zv-muted">H3</span>
          </h3>
        );
      }

      // Checklists (- [x] or - [ ])
      if (trimmed.includes('- [ ]') || trimmed.includes('- [x]')) {
        const items = trimmed.split('\n');
        return (
          <div key={idx} className="my-3 space-y-1.5">
            {items.map((line, lineIdx) => {
              const isChecked = line.includes('- [x]');
              const itemText = line.replace(/^-\s*\[[ x]\]\s*/, '');
              return (
                <div key={lineIdx} className="flex items-center gap-2 text-[12px] text-zv-secondary">
                  <span
                    className={`size-3.5 rounded flex items-center justify-center border text-[9px] ${
                      isChecked
                        ? 'bg-zv-success-solid text-white border-transparent'
                        : 'border-zv-line bg-zv-sunken'
                    }`}
                  >
                    {isChecked ? 'âœ“' : ''}
                  </span>
                  <span className={isChecked ? 'line-through text-zv-muted' : ''}>{itemText}</span>
                </div>
              );
            })}
          </div>
        );
      }

      // Bullet List
      if (trimmed.startsWith('- ') || trimmed.startsWith('* ')) {
        return (
          <ul key={idx} className="list-disc pl-5 my-2.5 space-y-1 text-[12px] text-zv-secondary leading-relaxed">
            {trimmed.split('\n').map((item, itemIdx) => (
              <li key={itemIdx}>{item.replace(/^[-*]\s+/, '')}</li>
            ))}
          </ul>
        );
      }

      // Blockquote
      if (trimmed.startsWith('> ')) {
        return (
          <blockquote key={idx} className="border-l-2 border-zv-accent pl-3.5 my-3 italic text-zv-muted text-[12px] leading-relaxed">
            {trimmed.slice(2)}
          </blockquote>
        );
      }

      // Table (| col | col |)
      if (trimmed.startsWith('|') && trimmed.includes('\n|')) {
        const rows = trimmed.split('\n').filter((r) => r.trim().startsWith('|'));
        const headers = rows[0].split('|').map((c) => c.trim()).filter(Boolean);
        const dataRows = rows.slice(2).map((r) => r.split('|').map((c) => c.trim()).filter(Boolean));

        return (
          <div key={idx} className="my-3 overflow-x-auto rounded-xl border border-zv-line shadow-xs">
            <table className="w-full text-left text-[11.5px] border-collapse">
              <thead>
                <tr className="bg-zv-sunken/70 border-b border-zv-line">
                  {headers.map((h, hIdx) => (
                    <th key={hIdx} className="p-2.5 font-semibold text-zv-primary">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {dataRows.map((r, rIdx) => (
                  <tr key={rIdx} className="border-b border-zv-line/40 hover:bg-zv-hover/40 transition-colors">
                    {r.map((cell, cIdx) => (
                      <td key={cIdx} className="p-2.5 text-zv-secondary">
                        {cell}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        );
      }

      // Default paragraph with inline KaTeX formula support
      return (
        <p key={idx} className="text-[12.5px] text-zv-secondary leading-relaxed my-2">
          {trimmed.includes('$') ? (
            trimmed.split(/(\$[^$]+\$)/).map((part, pIdx) => {
              if (part.startsWith('$') && part.endsWith('$')) {
                return (
                  <code key={pIdx} className="px-1 py-0.5 rounded bg-zv-sunken text-zv-accent font-mono text-[11px] mx-0.5 border border-zv-line">
                    {part.slice(1, -1)}
                  </code>
                );
              }
              return part;
            })
          ) : (
            trimmed
          )}
        </p>
      );
    });
  }, [content, copiedCodeIdx]);

  return (
    <div data-testid="studio-markdown-viewer" className="flex-1 flex flex-col overflow-hidden bg-zv-canvas">
      {/* Markdown Toolbar */}
      <header className="h-8 px-3 bg-zv-sunken/40 border-b border-zv-line flex items-center justify-between text-[11px] text-zv-muted shrink-0 select-none">
        {/* Quick Insertion actions */}
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => handleInsertText('## Section Title\n')}
            className="px-2 py-0.5 rounded hover:bg-zv-hover hover:text-zv-primary font-semibold transition-colors cursor-pointer"
            title="Add Heading"
          >
            H2
          </button>
          <button
            type="button"
            onClick={() => handleInsertText('$$E = mc^2$$\n')}
            className="px-2 py-0.5 rounded hover:bg-zv-hover hover:text-zv-primary flex items-center gap-1 transition-colors cursor-pointer font-mono"
            title="Insert KaTeX Formula"
          >
            <IconMathFunction size={12} className="text-zv-accent" />
            <span>Math</span>
          </button>
          <button
            type="button"
            onClick={() => handleInsertText('- [ ] Pending item\n- [x] Completed item\n')}
            className="px-2 py-0.5 rounded hover:bg-zv-hover hover:text-zv-primary flex items-center gap-1 transition-colors cursor-pointer"
            title="Insert Checklist"
          >
            <IconListCheck size={12} />
            <span>Tasks</span>
          </button>
          <button
            type="button"
            onClick={() => handleInsertText('| Column 1 | Column 2 |\n|---|---|\n| Value A | Value B |\n')}
            className="px-2 py-0.5 rounded hover:bg-zv-hover hover:text-zv-primary flex items-center gap-1 transition-colors cursor-pointer"
            title="Insert Table"
          >
            <IconTable size={12} />
            <span>Table</span>
          </button>
          <button
            type="button"
            onClick={() => handleInsertText('> [!NOTE]\n> Highlights important contextual information.\n')}
            className="px-2 py-0.5 rounded hover:bg-zv-hover hover:text-zv-primary flex items-center gap-1 transition-colors cursor-pointer"
            title="Insert Callout Alert"
          >
            <IconQuote size={12} />
            <span>Callout</span>
          </button>
        </div>

        {/* Layout Switcher */}
        <div className="flex items-center gap-0.5 bg-zv-sunken p-0.5 rounded-md border border-zv-line">
          <button
            type="button"
            onClick={() => setLayoutMode('edit')}
            className={`px-2 py-0.5 rounded flex items-center gap-1 transition-colors cursor-pointer ${
              layoutMode === 'edit' ? 'bg-zv-raised text-zv-primary font-medium shadow-xs' : 'text-zv-muted hover:text-zv-primary'
            }`}
            title="Editor Only"
          >
            <IconEdit size={11} />
            <span>Edit</span>
          </button>
          <button
            type="button"
            onClick={() => setLayoutMode('split')}
            className={`px-2 py-0.5 rounded flex items-center gap-1 transition-colors cursor-pointer ${
              layoutMode === 'split' ? 'bg-zv-raised text-zv-primary font-medium shadow-xs' : 'text-zv-muted hover:text-zv-primary'
            }`}
            title="Split Editor & Preview"
          >
            <IconColumns size={11} />
            <span>Split</span>
          </button>
          <button
            type="button"
            onClick={() => setLayoutMode('preview')}
            className={`px-2 py-0.5 rounded flex items-center gap-1 transition-colors cursor-pointer ${
              layoutMode === 'preview' ? 'bg-zv-raised text-zv-primary font-medium shadow-xs' : 'text-zv-muted hover:text-zv-primary'
            }`}
            title="Preview Only"
          >
            <IconEye size={11} />
            <span>Read</span>
          </button>
        </div>
      </header>

      {/* Main Split Body */}
      <div className="flex-1 flex min-h-0 overflow-hidden divide-x divide-zv-line">
        {/* Editor Column */}
        {(layoutMode === 'edit' || layoutMode === 'split') && (
          <div className="flex-1 flex flex-col p-4 overflow-auto bg-zv-code">
            <textarea
              value={content}
              onChange={(e) => onChange?.(e.target.value)}
              className="flex-1 w-full bg-transparent text-zv-primary resize-none outline-none font-mono text-[11.5px] leading-relaxed scrollbar-thin scrollbar-thumb-zv-scrollbar"
              spellCheck={false}
              placeholder="Write Markdown and KaTeX content..."
            />
          </div>
        )}

        {/* Formatted Reader Column */}
        {(layoutMode === 'preview' || layoutMode === 'split') && (
          <div className="flex-1 p-6 overflow-y-auto bg-zv-canvas font-sans text-zv-primary select-text scrollbar-thin">
            <div className="max-w-2xl mx-auto space-y-2">{renderedBlocks}</div>
          </div>
        )}
      </div>
    </div>
  );
};
