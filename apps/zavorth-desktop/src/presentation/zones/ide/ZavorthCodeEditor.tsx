import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Compartment, EditorState } from '@codemirror/state';
import {
  EditorView,
  crosshairCursor,
  drawSelection,
  dropCursor,
  highlightActiveLine,
  highlightActiveLineGutter,
  highlightSpecialChars,
  keymap,
  lineNumbers,
  rectangularSelection,
} from '@codemirror/view';
import {
  defaultKeymap,
  history,
  historyKeymap,
  indentWithTab,
} from '@codemirror/commands';
import {
  HighlightStyle,
  bracketMatching,
  foldGutter,
  foldKeymap,
  indentOnInput,
  syntaxHighlighting,
} from '@codemirror/language';
import { languages } from '@codemirror/language-data';
import { highlightSelectionMatches, openSearchPanel, searchKeymap } from '@codemirror/search';
import { autocompletion, closeBrackets, closeBracketsKeymap, completionKeymap } from '@codemirror/autocomplete';
import { tags } from '@lezer/highlight';
import {
  IconCheck,
  IconChevronRight,
  IconCode,
  IconLayoutSidebarRight,
  IconSearch,
  IconTextWrap,
  IconX,
} from '@tabler/icons-react';

export interface ZavorthCodeEditorProps {
  readonly filePath: string;
  readonly value: string;
  readonly readOnly?: boolean;
  readonly proposedContent?: string | null;
  readonly onChange?: (next: string) => void;
  readonly onSave?: () => void;
  readonly onAcceptProposed?: (acceptedText: string) => void;
  readonly onRejectProposed?: () => void;
}

const zavorthHighlightStyle = HighlightStyle.define([
  { tag: [tags.keyword, tags.operatorKeyword, tags.controlKeyword], color: 'var(--zv-accent)', fontWeight: '500' },
  { tag: [tags.function(tags.variableName), tags.function(tags.propertyName)], color: 'var(--zv-info)' },
  { tag: [tags.className, tags.typeName, tags.namespace], color: 'var(--zv-success)' },
  { tag: [tags.string, tags.special(tags.string)], color: 'var(--zv-warning)' },
  { tag: [tags.number, tags.bool, tags.null, tags.atom], color: 'var(--zv-danger)' },
  { tag: [tags.comment, tags.lineComment, tags.blockComment], color: 'var(--zv-muted)', fontStyle: 'italic' },
  { tag: [tags.propertyName, tags.attributeName], color: 'var(--zv-info)' },
  { tag: [tags.tagName], color: 'var(--zv-danger)' },
  { tag: [tags.operator, tags.punctuation], color: 'var(--zv-secondary)' },
]);

const zavorthEditorTheme = EditorView.theme(
  {
    '&': {
      height: '100%',
      backgroundColor: 'var(--zv-alias-surface-canvas, #0d0e11)',
      color: 'var(--zv-alias-text-primary, #f3f4f6)',
      fontSize: '12.5px',
      fontFamily: 'var(--zv-font-mono, ui-monospace, SFMono-Regular, Menlo, Consolas, monospace)',
    },
    '.cm-scroller': {
      overflow: 'auto',
      lineHeight: '1.6',
      fontFamily: 'inherit',
    },
    '.cm-content': {
      padding: '10px 0 36px 0',
      caretColor: 'var(--zv-accent, #818cf8)',
    },
    '.cm-gutters': {
      backgroundColor: 'var(--zv-alias-surface-canvas, #0d0e11)',
      color: 'var(--zv-alias-text-muted, #6b7280)',
      borderRight: '1px solid var(--zv-alias-border-subtle, rgba(255,255,255,0.06))',
      paddingRight: '4px',
      userSelect: 'none',
    },
    '.cm-activeLineGutter': {
      backgroundColor: 'rgba(129, 140, 248, 0.08)',
      color: 'var(--zv-alias-text-primary, #f3f4f6)',
    },
    '.cm-activeLine': {
      backgroundColor: 'rgba(129, 140, 248, 0.06)',
    },
    '.cm-selectionBackground, ::selection': {
      backgroundColor: 'rgba(99, 102, 241, 0.28) !important',
    },
    '.cm-cursor, .cm-dropCursor': {
      borderLeftColor: 'var(--zv-accent, #818cf8)',
      borderLeftWidth: '2px',
    },
    '.cm-matchingBracket': {
      backgroundColor: 'rgba(99, 102, 241, 0.22)',
      outline: '1px solid rgba(129, 140, 248, 0.55)',
      borderRadius: '2px',
    },
    '.cm-panels': {
      backgroundColor: 'var(--zv-alias-surface-raised, #14161b)',
      color: 'var(--zv-alias-text-primary, #f3f4f6)',
      borderBottom: '1px solid var(--zv-alias-border-subtle, rgba(255,255,255,0.08))',
    },
    '.cm-searchMatch': {
      backgroundColor: 'rgba(251, 191, 36, 0.22)',
      outline: '1px solid rgba(251, 191, 36, 0.5)',
    },
    '.cm-searchMatch.cm-searchMatch-selected': {
      backgroundColor: 'rgba(99, 102, 241, 0.35)',
    },
  },
  { dark: true },
);

function detectActiveSymbol(content: string, lineNumber: number): string | null {
  const lines = content.split('\n');
  const start = Math.min(lines.length - 1, Math.max(0, lineNumber - 1));
  const pattern =
    /^\s*(?:export\s+)?(?:async\s+)?(?:function|class|interface|type|const|let|def|fn|struct|impl)\s+([A-Za-z0-9_$]+)/;
  for (let i = start; i >= 0; i -= 1) {
    const match = (lines[i] ?? '').match(pattern);
    if (match?.[1]) return match[1];
  }
  return null;
}

function detectLanguageLabel(filePath: string): string {
  const ext = (filePath.split('.').pop() || '').toLowerCase();
  const map: Record<string, string> = {
    ts: 'TypeScript',
    tsx: 'TypeScript JSX',
    js: 'JavaScript',
    jsx: 'JavaScript JSX',
    py: 'Python',
    rs: 'Rust',
    go: 'Go',
    json: 'JSON',
    html: 'HTML',
    css: 'CSS',
    md: 'Markdown',
    sql: 'SQL',
    yaml: 'YAML',
    yml: 'YAML',
    sh: 'Shell',
  };
  return map[ext] || (ext ? ext.toUpperCase() : 'Plain Text');
}

/**
 * 100% Zavorth-native CodeMirror 6 editor with Monaco-parity enhancements:
 * interactive minimap rail, breadcrumb path + active symbol, Go-to-Line (Ctrl+G),
 * Find & Replace (Ctrl+F/H), multi-cursor, code folding, and inline diff accept/reject.
 */
export const ZavorthCodeEditor: React.FC<ZavorthCodeEditorProps> = ({
  filePath,
  value,
  readOnly = false,
  proposedContent = null,
  onChange,
  onSave,
  onAcceptProposed,
  onRejectProposed,
}) => {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const viewRef = useRef<EditorView | null>(null);
  const minimapCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const langCompartmentRef = useRef(new Compartment());
  const wrapCompartmentRef = useRef(new Compartment());
  const readOnlyCompartmentRef = useRef(new Compartment());
  const onChangeRef = useRef(onChange);
  const onSaveRef = useRef(onSave);
  onChangeRef.current = onChange;
  onSaveRef.current = onSave;

  const [cursorPos, setCursorPos] = useState({ line: 1, col: 1 });
  const [wordWrap, setWordWrap] = useState(false);
  const [showMinimap, setShowMinimap] = useState(true);
  const [goToLineOpen, setGoToLineOpen] = useState(false);
  const [goToLineInput, setGoToLineInput] = useState('');
  const [scrollRatio, setScrollRatio] = useState(0);

  const pathSegments = useMemo(
    () => filePath.replace(/\\/g, '/').split('/').filter(Boolean).slice(-4),
    [filePath],
  );
  const activeSymbol = useMemo(
    () => detectActiveSymbol(value, cursorPos.line),
    [value, cursorPos.line],
  );
  const languageLabel = useMemo(() => detectLanguageLabel(filePath), [filePath]);

  const jumpToLine = useCallback((lineNum: number) => {
    const view = viewRef.current;
    if (!view) return;
    const clamped = Math.max(1, Math.min(view.state.doc.lines, lineNum));
    const line = view.state.doc.line(clamped);
    view.dispatch({
      selection: { anchor: line.from },
      scrollIntoView: true,
    });
    view.focus();
  }, []);

  // Mount CodeMirror 6 instance
  useEffect(() => {
    if (!hostRef.current) return;
    const langComp = langCompartmentRef.current;
    const wrapComp = wrapCompartmentRef.current;
    const roComp = readOnlyCompartmentRef.current;

    const state = EditorState.create({
      doc: value,
      extensions: [
        lineNumbers(),
        highlightActiveLineGutter(),
        highlightSpecialChars(),
        history(),
        foldGutter(),
        drawSelection(),
        dropCursor(),
        EditorState.allowMultipleSelections.of(true),
        indentOnInput(),
        syntaxHighlighting(zavorthHighlightStyle, { fallback: true }),
        bracketMatching(),
        closeBrackets(),
        autocompletion(),
        rectangularSelection(),
        crosshairCursor(),
        highlightActiveLine(),
        highlightSelectionMatches(),
        zavorthEditorTheme,
        langComp.of([]),
        wrapComp.of(wordWrap ? EditorView.lineWrapping : []),
        roComp.of(EditorState.readOnly.of(readOnly)),
        keymap.of([
          ...closeBracketsKeymap,
          ...defaultKeymap,
          ...searchKeymap,
          ...historyKeymap,
          ...foldKeymap,
          ...completionKeymap,
          indentWithTab,
          {
            key: 'Mod-s',
            run: () => {
              onSaveRef.current?.();
              return true;
            },
          },
          {
            key: 'Mod-g',
            run: () => {
              setGoToLineOpen(true);
              return true;
            },
          },
        ]),
        EditorView.updateListener.of((update) => {
          if (update.docChanged) {
            onChangeRef.current?.(update.state.doc.toString());
          }
          if (update.selectionSet || update.docChanged) {
            const head = update.state.selection.main.head;
            const line = update.state.doc.lineAt(head);
            setCursorPos({ line: line.number, col: head - line.from + 1 });
          }
        }),
        EditorView.domEventHandlers({
          scroll: (_ev, view) => {
            const dom = view.scrollDOM;
            const max = Math.max(1, dom.scrollHeight - dom.clientHeight);
            setScrollRatio(dom.scrollTop / max);
          },
        }),
      ],
    });

    const view = new EditorView({ state, parent: hostRef.current });
    viewRef.current = view;

    return () => {
      view.destroy();
      viewRef.current = null;
    };
  }, []);

  // Sync external value changes without losing cursor when identical
  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    const current = view.state.doc.toString();
    if (current !== value) {
      view.dispatch({
        changes: { from: 0, to: current.length, insert: value },
      });
    }
  }, [value]);

  // Dynamic syntax language loading from filename
  useEffect(() => {
    let cancelled = false;
    const desc = languages.find((l) => {
      const ext = (filePath.split('.').pop() || '').toLowerCase();
      return l.extensions.includes(ext);
    });
    if (!desc) {
      viewRef.current?.dispatch({ effects: langCompartmentRef.current.reconfigure([]) });
      return;
    }
    void desc.load().then((support) => {
      if (!cancelled && viewRef.current) {
        viewRef.current.dispatch({ effects: langCompartmentRef.current.reconfigure(support) });
      }
    });
    return () => {
      cancelled = true;
    };
  }, [filePath]);

  useEffect(() => {
    viewRef.current?.dispatch({
      effects: wrapCompartmentRef.current.reconfigure(wordWrap ? EditorView.lineWrapping : []),
    });
  }, [wordWrap]);

  useEffect(() => {
    viewRef.current?.dispatch({
      effects: readOnlyCompartmentRef.current.reconfigure(EditorState.readOnly.of(readOnly)),
    });
  }, [readOnly]);

  // Render Monaco-style interactive Minimap canvas
  useEffect(() => {
    if (!showMinimap || !minimapCanvasRef.current) return;
    const canvas = minimapCanvasRef.current;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const lines = value.split('\n');
    const width = 76;
    const height = Math.max(240, Math.min(680, lines.length * 3 + 20));
    canvas.width = width;
    canvas.height = height;

    ctx.clearRect(0, 0, width, height);
    const maxLines = Math.min(lines.length, Math.floor(height / 3));
    for (let i = 0; i < maxLines; i += 1) {
      const line = lines[i] ?? '';
      const trimmed = line.trim();
      if (!trimmed) continue;
      const indent = Math.min(18, (line.length - trimmed.length) * 1.4);
      const len = Math.min(width - indent - 4, trimmed.length * 0.72);
      if (trimmed.startsWith('//') || trimmed.startsWith('#') || trimmed.startsWith('/*')) {
        ctx.fillStyle = 'rgba(107, 114, 128, 0.42)';
      } else if (/^(export|import|function|class|interface|const|def|fn)\b/.test(trimmed)) {
        ctx.fillStyle = 'rgba(129, 140, 248, 0.72)';
      } else {
        ctx.fillStyle = 'rgba(203, 213, 225, 0.34)';
      }
      ctx.fillRect(4 + indent, 4 + i * 3, Math.max(2, len), 1.6);
    }
  }, [showMinimap, value]);

  const handleMinimapClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (e.clientY - rect.top) / Math.max(1, rect.height)));
    const totalLines = value.split('\n').length;
    jumpToLine(Math.max(1, Math.round(ratio * totalLines)));
  };

  return (
    <div data-testid="zavorth-code-editor" className="flex h-full w-full flex-col overflow-hidden bg-zv-canvas">
      {/* Breadcrumb Path + Live Active Symbol Bar (Monaco parity) */}
      <div className="flex h-7 shrink-0 items-center justify-between gap-2 border-b border-zv-line/65 bg-zv-raised/50 px-3 text-[11px] text-zv-muted">
        <div className="flex items-center gap-1 min-w-0 overflow-hidden">
          {pathSegments.map((seg, idx) => (
            <React.Fragment key={`${seg}-${idx}`}>
              {idx > 0 && <IconChevronRight size={11} className="shrink-0 opacity-50" />}
              <span
                className={
                  idx === pathSegments.length - 1
                    ? 'truncate font-medium text-zv-primary'
                    : 'truncate hover:text-zv-secondary'
                }
              >
                {seg}
              </span>
            </React.Fragment>
          ))}
          {activeSymbol && (
            <>
              <IconChevronRight size={11} className="shrink-0 opacity-50" />
              <span
                data-testid="zavorth-editor-active-symbol"
                className="inline-flex items-center gap-1 rounded bg-zv-accent/14 px-1.5 py-0.5 font-mono text-[10px] font-medium text-zv-accent"
              >
                <IconCode size={10} />
                {activeSymbol}
              </span>
            </>
          )}
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => {
              if (viewRef.current) openSearchPanel(viewRef.current);
            }}
            title="Find & Replace (Ctrl+F)"
            className="inline-flex size-5 items-center justify-center rounded text-zv-muted hover:bg-zv-hover hover:text-zv-primary cursor-pointer"
          >
            <IconSearch size={12} />
          </button>
          <button
            type="button"
            onClick={() => setWordWrap((w) => !w)}
            title="Toggle Word Wrap"
            className={`inline-flex size-5 items-center justify-center rounded cursor-pointer ${
              wordWrap ? 'bg-zv-accent/18 text-zv-accent' : 'text-zv-muted hover:bg-zv-hover hover:text-zv-primary'
            }`}
          >
            <IconTextWrap size={12} />
          </button>
          <button
            type="button"
            data-testid="zavorth-editor-minimap-toggle"
            onClick={() => setShowMinimap((m) => !m)}
            title="Toggle Minimap"
            className={`inline-flex size-5 items-center justify-center rounded cursor-pointer ${
              showMinimap ? 'bg-zv-accent/18 text-zv-accent' : 'text-zv-muted hover:bg-zv-hover hover:text-zv-primary'
            }`}
          >
            <IconLayoutSidebarRight size={12} />
          </button>
        </div>
      </div>

      {/* Inline Agent Proposed Diff Accept / Reject Bar */}
      {proposedContent !== null && proposedContent !== value && (
        <div
          data-testid="zavorth-editor-inline-diff-bar"
          className="flex shrink-0 items-center justify-between gap-2 border-b border-emerald-500/30 bg-emerald-500/10 px-3 py-1.5 text-[11px]"
        >
          <span className="font-medium text-emerald-300">
            Agent proposed inline edit ({proposedContent.split('\n').length} lines)
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => onAcceptProposed?.(proposedContent)}
              className="inline-flex items-center gap-1 rounded-md bg-emerald-500/25 px-2 py-0.5 font-medium text-emerald-200 hover:bg-emerald-500/35 cursor-pointer"
            >
              <IconCheck size={12} />
              Accept
            </button>
            <button
              type="button"
              onClick={() => onRejectProposed?.()}
              className="inline-flex items-center gap-1 rounded-md bg-rose-500/20 px-2 py-0.5 font-medium text-rose-200 hover:bg-rose-500/30 cursor-pointer"
            >
              <IconX size={12} />
              Reject
            </button>
          </div>
        </div>
      )}

      {/* Go-to-Line Command Pill (Ctrl+G) */}
      {goToLineOpen && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const n = parseInt(goToLineInput, 10);
            if (Number.isFinite(n)) jumpToLine(n);
            setGoToLineOpen(false);
            setGoToLineInput('');
          }}
          className="flex shrink-0 items-center gap-2 border-b border-zv-line bg-zv-raised px-3 py-1.5 text-[11px]"
        >
          <span className="font-mono text-zv-muted">Go to line:</span>
          <input
            type="number"
            min={1}
            autoFocus
            value={goToLineInput}
            onChange={(e) => setGoToLineInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') setGoToLineOpen(false);
            }}
            placeholder={`1–${value.split('\n').length}`}
            className="h-6 w-24 rounded border border-zv-line bg-zv-canvas px-2 font-mono text-[11px] text-zv-primary focus:border-zv-accent focus:outline-none"
          />
          <button type="submit" className="rounded bg-zv-accent px-2 py-0.5 text-[10.5px] font-medium text-white cursor-pointer">
            Jump
          </button>
        </form>
      )}

      {/* Main Editor + Interactive Minimap Rail */}
      <div className="relative flex min-h-0 flex-1 overflow-hidden">
        <div ref={hostRef} className="min-w-0 flex-1 overflow-hidden" />
        {showMinimap && (
          <div
            data-testid="zavorth-editor-minimap"
            className="relative w-[80px] shrink-0 overflow-hidden border-l border-zv-line/60 bg-zv-sunken/35 select-none"
          >
            <div
              className="pointer-events-none absolute inset-x-0 h-14 bg-white/[0.06] border-y border-white/[0.08] transition-all duration-75"
              style={{ top: `${Math.round(scrollRatio * 75)}%` }}
            />
            <canvas
              ref={minimapCanvasRef}
              onClick={handleMinimapClick}
              className="w-full cursor-pointer opacity-90"
            />
          </div>
        )}
      </div>

      {/* IDE Status Bar */}
      <div className="flex h-6 shrink-0 items-center justify-between border-t border-zv-line/65 bg-zv-raised/50 px-3 font-mono text-[10px] text-zv-muted">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => setGoToLineOpen((v) => !v)}
            className="hover:text-zv-primary cursor-pointer"
          >
            Ln {cursorPos.line}, Col {cursorPos.col}
          </button>
          <span>Spaces: 2</span>
          <span>UTF-8</span>
        </div>
        <div className="flex items-center gap-3">
          <span>{languageLabel}</span>
          {readOnly && <span>Read-Only</span>}
        </div>
      </div>
    </div>
  );
};
