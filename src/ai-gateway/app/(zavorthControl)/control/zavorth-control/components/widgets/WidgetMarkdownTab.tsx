'use client';

/**
 * WidgetMarkdownTab — the Tab 2 live Markdown preview of the Zavorth
 * Studio canvas, extracted verbatim from ZavorthControlCanvasPanel
 * (FASE 3), including the panel's lightweight markdown renderer. Client-
 * pure presentation: data and callbacks arrive exclusively via props.
 */
import type * as React from 'react';
import { CopyIcon } from './canvasStudioIcons.js';

export interface WidgetMarkdownTabProps {
  markdownViewStyle: 'preview' | 'split' | 'source';
  setMarkdownViewStyle: (style: 'preview' | 'split' | 'source') => void;
  localMarkdown: string;
  leftPaneWidthPct: string;
  rightPaneWidthPct: string;
  handleMarkdownChange: (newMarkdown: string) => void;
  handleMouseDown: () => void;
  handleResizerDoubleClick: () => void;
}
/**
 * Lightweight safe Markdown live preview parser.
 */
function renderMarkdownContent(rawMarkdown: string): React.ReactNode {
  if (!rawMarkdown || !rawMarkdown.trim()) {
    return <p className="zv-canvas-markdown-empty">No markdown content to preview.</p>;
  }

  const lines = rawMarkdown.split(/\r?\n/);
  const elements: React.ReactNode[] = [];
  let inCodeBlock = false;
  let codeBlockLang = '';
  let codeBlockLines: string[] = [];
  let inTable = false;
  let tableHeaders: string[] = [];
  let tableRows: string[][] = [];

  const flushTable = (key: string) => {
    if (inTable && tableHeaders.length > 0) {
      elements.push(
        <div key={key} className="zv-canvas-md-table-wrap">
          <table className="zv-canvas-md-table">
            <thead>
              <tr>
                {tableHeaders.map((th, thIdx) => (
                  <th key={thIdx}>{th.trim()}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {tableRows.map((row, rIdx) => (
                <tr key={rIdx}>
                  {row.map((cell, cIdx) => (
                    <td key={cIdx}>{renderInlineMarkdown(cell.trim())}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
      inTable = false;
      tableHeaders = [];
      tableRows = [];
    }
  };

  const flushCodeBlock = (key: string) => {
    if (inCodeBlock) {
      elements.push(
        <pre key={key} className="zv-canvas-md-code-block">
          <code className={`language-${codeBlockLang || 'text'}`}>
            {codeBlockLines.join('\n')}
          </code>
        </pre>
      );
      inCodeBlock = false;
      codeBlockLang = '';
      codeBlockLines = [];
    }
  };

  for (let idx = 0; idx < lines.length; idx++) {
    const line = lines[idx];
    const key = `md-line-${idx}`;

    // Code block toggle
    if (line.trim().startsWith('```')) {
      if (inCodeBlock) {
        flushCodeBlock(key);
      } else {
        flushTable(`flush-tbl-${idx}`);
        inCodeBlock = true;
        codeBlockLang = line.trim().slice(3).trim();
        codeBlockLines = [];
      }
      continue;
    }

    if (inCodeBlock) {
      codeBlockLines.push(line);
      continue;
    }

    // Table detection: line with pipes
    if (line.trim().startsWith('|') && line.trim().endsWith('|')) {
      const cells = line
        .trim()
        .slice(1, -1)
        .split('|');

      // Check if this is a separator line (|---|---|)
      const isSeparator = cells.every((c) => /^[\s-:]+$/.test(c));

      if (isSeparator) {
        // Just formatting separator
        continue;
      }

      if (!inTable) {
        inTable = true;
        tableHeaders = cells;
        tableRows = [];
      } else {
        tableRows.push(cells);
      }
      continue;
    } else if (inTable) {
      flushTable(key);
    }

    // Headings
    if (line.startsWith('# ')) {
      elements.push(<h1 key={key} className="zv-canvas-md-h1">{renderInlineMarkdown(line.slice(2))}</h1>);
      continue;
    }
    if (line.startsWith('## ')) {
      elements.push(<h2 key={key} className="zv-canvas-md-h2">{renderInlineMarkdown(line.slice(3))}</h2>);
      continue;
    }
    if (line.startsWith('### ')) {
      elements.push(<h3 key={key} className="zv-canvas-md-h3">{renderInlineMarkdown(line.slice(4))}</h3>);
      continue;
    }
    if (line.startsWith('#### ')) {
      elements.push(<h4 key={key} className="zv-canvas-md-h4">{renderInlineMarkdown(line.slice(5))}</h4>);
      continue;
    }

    // Task Checklist items
    const taskMatch = line.match(/^(\s*[-*]\s+)\[([ xX])\]\s+(.*)$/);
    if (taskMatch) {
      const checked = taskMatch[2].toLowerCase() === 'x';
      const labelText = taskMatch[3];
      elements.push(
        <div key={key} className={`zv-canvas-md-task ${checked ? 'zv-canvas-md-task--checked' : ''}`}>
          <input type="checkbox" checked={checked} readOnly className="zv-canvas-md-checkbox" />
          <span>{renderInlineMarkdown(labelText)}</span>
        </div>
      );
      continue;
    }

    // Unordered list item
    if (/^\s*[-*]\s+/.test(line)) {
      const listContent = line.replace(/^\s*[-*]\s+/, '');
      elements.push(
        <li key={key} className="zv-canvas-md-li">
          {renderInlineMarkdown(listContent)}
        </li>
      );
      continue;
    }

    // Blockquote
    if (line.startsWith('> ')) {
      elements.push(
        <blockquote key={key} className="zv-canvas-md-blockquote">
          {renderInlineMarkdown(line.slice(2))}
        </blockquote>
      );
      continue;
    }

    // Empty line
    if (!line.trim()) {
      elements.push(<div key={key} className="zv-canvas-md-spacer" />);
      continue;
    }

    // Standard paragraph
    elements.push(
      <p key={key} className="zv-canvas-md-p">
        {renderInlineMarkdown(line)}
      </p>
    );
  }

  if (inTable) flushTable('flush-final-tbl');
  if (inCodeBlock) flushCodeBlock('flush-final-code');

  return <div className="zv-canvas-markdown-body">{elements}</div>;
}

/**
 * Formats inline bold, italic, code, and strikethrough.
 */
function renderInlineMarkdown(text: string): React.ReactNode {
  // Simple token splitting for inline code and bold
  const tokens = text.split(/(`[^`]+`|\*\*[^*]+\*\*|\*[^*]+\*)/g);
  return tokens.map((tok, i) => {
    if (tok.startsWith('`') && tok.endsWith('`') && tok.length > 2) {
      return (
        <code key={i} className="zv-canvas-md-inline-code">
          {tok.slice(1, -1)}
        </code>
      );
    }
    if (tok.startsWith('**') && tok.endsWith('**') && tok.length > 4) {
      return <strong key={i}>{tok.slice(2, -2)}</strong>;
    }
    if (tok.startsWith('*') && tok.endsWith('*') && tok.length > 2) {
      return <em key={i}>{tok.slice(1, -1)}</em>;
    }
    return tok;
  });
}


export function WidgetMarkdownTab({
  markdownViewStyle,
  setMarkdownViewStyle,
  localMarkdown,
  leftPaneWidthPct,
  rightPaneWidthPct,
  handleMarkdownChange,
  handleMouseDown,
  handleResizerDoubleClick,
}: WidgetMarkdownTabProps) {
  return (
          <div id="zv-canvas-markdown-panel" role="tabpanel" className="zv-canvas-view-container zv-canvas-markdown-view" data-testid="zv-canvas-markdown-view">
            <div className="zv-canvas-markdown-toolbar">
              <div className="zv-canvas-markdown-view-toggle">
                <button
                  type="button"
                  className={`zv-btn zv-btn--xs ${markdownViewStyle === 'split' ? 'zv-btn--primary' : 'zv-btn--ghost'}`}
                  onClick={() => setMarkdownViewStyle('split')}
                >
                  Split View
                </button>
                <button
                  type="button"
                  className={`zv-btn zv-btn--xs ${markdownViewStyle === 'preview' ? 'zv-btn--primary' : 'zv-btn--ghost'}`}
                  onClick={() => setMarkdownViewStyle('preview')}
                >
                  Rendered Preview
                </button>
                <button
                  type="button"
                  className={`zv-btn zv-btn--xs ${markdownViewStyle === 'source' ? 'zv-btn--primary' : 'zv-btn--ghost'}`}
                  onClick={() => setMarkdownViewStyle('source')}
                >
                  Raw Markdown
                </button>
              </div>

              <div className="zv-canvas-markdown-actions">
                <button
                  type="button"
                  className="zv-btn zv-btn--xs zv-btn--ghost"
                  onClick={() => {
                    if (typeof navigator !== 'undefined' && navigator.clipboard) {
                      navigator.clipboard.writeText(localMarkdown);
                    }
                  }}
                >
                  <span className="zv-btn-icon"><CopyIcon /></span> Copy Markdown
                </button>
              </div>
            </div>

            <div className="zv-canvas-markdown-container">
              {markdownViewStyle === 'split' ? (
                <div className="zv-canvas-split-container">
                  <div className="zv-canvas-split-pane zv-canvas-split-pane--left" style={{ width: leftPaneWidthPct }}>
                    <textarea
                      className="zv-canvas-textarea zv-canvas-markdown-input"
                      value={localMarkdown}
                      onChange={(e) => handleMarkdownChange(e.target.value)}
                      placeholder="Write markdown here..."
                      spellCheck={false}
                      aria-label="Markdown Source"
                      data-testid="zv-canvas-markdown-input"
                    />
                  </div>
                  <div
                    className="zv-canvas-resizer"
                    onMouseDown={handleMouseDown}
                    onDoubleClick={handleResizerDoubleClick}
                    role="separator"
                    aria-label="Resize Split View"
                  />
                  <div className="zv-canvas-split-pane zv-canvas-split-pane--right" style={{ width: rightPaneWidthPct }}>
                    <div className="zv-canvas-markdown-rendered-pane" data-testid="zv-canvas-markdown-preview">
                      {renderMarkdownContent(localMarkdown)}
                    </div>
                  </div>
                </div>
              ) : markdownViewStyle === 'preview' ? (
                <div className="zv-canvas-markdown-rendered-pane zv-canvas-markdown-rendered-pane--full" data-testid="zv-canvas-markdown-preview">
                  {renderMarkdownContent(localMarkdown)}
                </div>
              ) : (
                <textarea
                  className="zv-canvas-textarea zv-canvas-markdown-input zv-canvas-markdown-input--full"
                  value={localMarkdown}
                  onChange={(e) => handleMarkdownChange(e.target.value)}
                  spellCheck={false}
                  aria-label="Markdown Source"
                />
              )}
            </div>
          </div>
  );
}
