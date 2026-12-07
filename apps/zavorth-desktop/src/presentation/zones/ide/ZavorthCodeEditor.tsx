import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslator } from '@zavorth/ui';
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
  IconLoader2,
  IconSearch,
  IconSparkles,
  IconTextWrap,
  IconX,
} from '@tabler/icons-react';
import './ide-cursor-theme.css';

export interface EditorSelectionRange {
  readonly startLine: number;
  readonly endLine: number;
  readonly text: string;
}

export interface ZavorthCodeEditorProps {
  readonly filePath: string;
  readonly value: string;
  readonly readOnly?: boolean;
  readonly proposedContent?: string | null;
  readonly jumpToLineRequest?: { readonly line: number; readonly seq: number } | null;
  readonly onChange?: (next: string) => void;
  readonly onSave?: () => void;
  readonly onSelectionChange?: (selection: EditorSelectionRange | null) => void;
  readonly onInlineEditSubmit?: (instruction: string, selection: EditorSelectionRange | null) => Promise<void> | void;
  readonly onAcceptProposed?: (acceptedText: string) => void;
  readonly onRejectProposed?: () => void;
}

const zavorthHighlightStyle = HighlightStyle.define([
  { tag: [tags.controlKeyword, tags.moduleKeyword, tags.operatorKeyword], color: 'var(--ide-syn-control)' },
  { tag: [tags.keyword, tags.definitionKeyword, tags.modifier], color: 'var(--ide-syn-keyword)' },
  { tag: [tags.function(tags.variableName), tags.function(tags.propertyName)], color: 'var(--ide-syn-function)' },
  { tag: [tags.className, tags.typeName, tags.namespace, tags.standard(tags.typeName)], color: 'var(--ide-syn-type)' },
  { tag: [tags.string, tags.special(tags.string), tags.regexp], color: 'var(--ide-syn-string)' },
  { tag: [tags.number, tags.integer, tags.float], color: 'var(--ide-syn-number)' },
  { tag: [tags.bool, tags.null, tags.atom, tags.self], color: 'var(--ide-syn-keyword)' },
  { tag: [tags.comment, tags.lineComment, tags.blockComment, tags.docComment], color: 'var(--ide-syn-comment)', fontStyle: 'italic' },
  { tag: [tags.variableName, tags.propertyName, tags.attributeName], color: 'var(--ide-syn-variable)' },
  { tag: [tags.definition(tags.variableName)], color: 'var(--ide-syn-variable)' },
  { tag: [tags.tagName], color: 'var(--ide-syn-keyword)' },
  { tag: [tags.operator, tags.punctuation, tags.bracket], color: 'var(--ide-syn-operator)' },
]);

const zavorthEditorTheme = EditorView.theme(
  {
    '&': {
      height: '100%',
      backgroundColor: 'var(--ide-bg-editor)',
      color: 'var(--ide-fg)',
      fontSize: '13px',
      fontFamily:
        '"JetBrains Mono", "Cascadia Code", "Fira Code", ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
      fontFeatureSettings: '"liga" 1, "calt" 1',
      WebkitFontSmoothing: 'antialiased',
    },
    '.cm-scroller': {
      overflow: 'auto',
      lineHeight: '1.62',
      fontFamily: 'inherit',
    },
    '.cm-content': {
      padding: '8px 0 40px 0',
      caretColor: 'var(--ide-caret)',
    },
    '.cm-gutters': {
      backgroundColor: 'var(--ide-bg-editor)',
      color: 'var(--ide-gutter)',
      borderRight: 'none',
      paddingLeft: '8px',
      paddingRight: '8px',
      userSelect: 'none',
    },
    '.cm-lineNumbers .cm-gutterElement': {
      minWidth: '28px',
      paddingRight: '8px',
      fontSize: '12px',
    },
    '.cm-foldGutter .cm-gutterElement': {
      color: 'var(--ide-gutter)',
      paddingLeft: '2px',
      paddingRight: '4px',
      opacity: '0.7',
    },
    '.cm-activeLineGutter': {
      backgroundColor: 'transparent',
      color: 'var(--ide-gutter-active)',
    },
    '.cm-activeLine': {
      backgroundColor: 'rgba(255, 255, 255, 0.032)',
    },
    '.cm-selectionBackground, ::selection': {
      backgroundColor: 'rgba(38, 79, 120, 0.65) !important',
    },
    '.cm-cursor, .cm-dropCursor': {
      borderLeftColor: 'var(--ide-caret)',
      borderLeftWidth: '1.5px',
    },
    '.cm-matchingBracket': {
      backgroundColor: 'rgba(86, 156, 214, 0.18)',
      outline: '1px solid rgba(136, 136, 136, 0.5)',
      borderRadius: '1px',
    },
    '.cm-panels': {
      backgroundColor: 'var(--ide-bg-panel)',
      color: 'var(--ide-gutter-active)',
      borderBottom: '1px solid var(--ide-border)',
    },
    '.cm-searchMatch': {
      backgroundColor: 'rgba(234, 179, 8, 0.22)',
      outline: '1px solid rgba(234, 179, 8, 0.45)',
    },
    '.cm-searchMatch.cm-searchMatch-selected': {
      backgroundColor: 'rgba(59, 130, 246, 0.35)',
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
  jumpToLineRequest = null,
  onChange,
  onSave,
  onSelectionChange,
  onInlineEditSubmit,
  onAcceptProposed,
  onRejectProposed,
}) => {
  const t = useTranslator();
  const hostRef = useRef<HTMLDivElement | null>(null);
  const viewRef = useRef<EditorView | null>(null);
  const minimapCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const langCompartmentRef = useRef(new Compartment());
  const wrapCompartmentRef = useRef(new Compartment());
  const readOnlyCompartmentRef = useRef(new Compartment());
  const onChangeRef = useRef(onChange);
  const onSaveRef = useRef(onSave);
  const onSelectionChangeRef = useRef(onSelectionChange);
  onChangeRef.current = onChange;
  onSaveRef.current = onSave;
  onSelectionChangeRef.current = onSelectionChange;

  const [cursorPos, setCursorPos] = useState({ line: 1, col: 1 });
  const [selectionRange, setSelectionRange] = useState<EditorSelectionRange | null>(null);
  const [wordWrap, setWordWrap] = useState(false);
  const [showMinimap, setShowMinimap] = useState(true);
  const [goToLineOpen, setGoToLineOpen] = useState(false);
  const [goToLineInput, setGoToLineInput] = useState('');
  const [inlineEditOpen, setInlineEditOpen] = useState(false);
  const [inlineEditPrompt, setInlineEditPrompt] = useState('');
  const [inlineEditSending, setInlineEditSending] = useState(false);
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
          {
            key: 'Mod-k',
            run: () => {
              setInlineEditOpen((prev) => !prev);
              return true;
            },
          },
        ]),
        EditorView.updateListener.of((update) => {
          if (update.docChanged) {
            onChangeRef.current?.(update.state.doc.toString());
          }
          if (update.selectionSet || update.docChanged) {
            const sel = update.state.selection.main;
            const head = sel.head;
            const line = update.state.doc.lineAt(head);
            setCursorPos({ line: line.number, col: head - line.from + 1 });
            if (!sel.empty) {
              const startLine = update.state.doc.lineAt(sel.from).number;
              const endLine = update.state.doc.lineAt(sel.to).number;
              const nextSel: EditorSelectionRange = {
                startLine,
                endLine,
                text: update.state.sliceDoc(sel.from, sel.to),
              };
              setSelectionRange(nextSel);
              onSelectionChangeRef.current?.(nextSel);
            } else {
              setSelectionRange(null);
              onSelectionChangeRef.current?.(null);
            }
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

  useEffect(() => {
    if (jumpToLineRequest && Number.isFinite(jumpToLineRequest.line)) {
      jumpToLine(jumpToLineRequest.line);
    }
  }, [jumpToLine, jumpToLineRequest]);

  // Render Monaco-style interactive Minimap canvas
  useEffect(() => {
    if (!showMinimap || !minimapCanvasRef.current) return;
    const canvas = minimapCanvasRef.current;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const lines = value.split('\n');
    const width = 68;
    const height = Math.max(240, Math.min(680, lines.length * 3 + 20));
    canvas.width = width;
    canvas.height = height;

    ctx.clearRect(0, 0, width, height);
    const maxLines = Math.min(lines.length, Math.floor(height / 3));
    for (let i = 0; i < maxLines; i += 1) {
      const line = lines[i] ?? '';
      const trimmed = line.trim();
      if (!trimmed) continue;
      const indent = Math.min(16, (line.length - trimmed.length) * 1.2);
      const len = Math.min(width - indent - 6, trimmed.length * 0.65);
      if (trimmed.startsWith('//') || trimmed.startsWith('#') || trimmed.startsWith('/*')) {
        ctx.fillStyle = 'rgba(106, 153, 85, 0.45)';
      } else if (/^(import|export|return|if|throw)\b/.test(trimmed)) {
        ctx.fillStyle = 'rgba(197, 134, 192, 0.58)';
      } else if (/^(function|class|interface|type|const|let|def|fn)\b/.test(trimmed)) {
        ctx.fillStyle = 'rgba(86, 156, 214, 0.62)';
      } else {
        ctx.fillStyle = 'rgba(212, 212, 212, 0.28)';
      }
      ctx.fillRect(4 + indent, 4 + i * 3, Math.max(2, len), 1.5);
    }
  }, [showMinimap, value]);

  const handleMinimapClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (e.clientY - rect.top) / Math.max(1, rect.height)));
    const totalLines = value.split('\n').length;
    jumpToLine(Math.max(1, Math.round(ratio * totalLines)));
  };

  return (
    <div data-testid="zavorth-code-editor" className="flex h-full w-full flex-col overflow-hidden bg-[#181818]">
      {/* Cursor / VS Code Minimalist Breadcrumbs Bar */}
      <div className="flex h-6 shrink-0 items-center justify-between gap-2 bg-[#181818] px-3 text-[11.5px] text-[#85858A]">
        <div className="flex items-center gap-1 min-w-0 overflow-hidden">
          {pathSegments.map((seg, idx) => (
            <React.Fragment key={`${seg}-${idx}`}>
              {idx > 0 && <IconChevronRight size={11} className="shrink-0 opacity-45" />}
              <span
                className={
                  idx === pathSegments.length - 1
                    ? 'truncate text-[#CCCCCC]'
                    : 'truncate hover:text-[#CCCCCC] transition-colors'
                }
              >
                {seg}
              </span>
            </React.Fragment>
          ))}
          {activeSymbol && (
            <>
              <IconChevronRight size={11} className="shrink-0 opacity-45" />
              <span
                data-testid="zavorth-editor-active-symbol"
                className="inline-flex items-center gap-1 truncate text-[11.5px] text-[#9E9EA6]"
              >
                <IconCode size={11} className="shrink-0 text-[#4EC9B0]" />
                <span className="truncate">{activeSymbol}</span>
              </span>
            </>
          )}
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {onInlineEditSubmit && !readOnly && (
            <button
              type="button"
              data-testid="zavorth-editor-ctrl-k-btn"
              onClick={() => setInlineEditOpen((v) => !v)}
              title="Inline Agent Edit (Ctrl+K)"
              className={`inline-flex h-5 items-center gap-1 rounded px-1.5 text-[10.5px] transition-colors cursor-pointer ${
                inlineEditOpen
                  ? 'bg-[#2563EB]/20 text-[#93C5FD]'
                  : 'text-[#85858D] hover:bg-white/[0.06] hover:text-[#E4E4E7]'
              }`}
            >
              <IconSparkles size={11} />
              <span>Ctrl+K</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              if (viewRef.current) openSearchPanel(viewRef.current);
            }}
            title="Find & Replace (Ctrl+F)"
            className="inline-flex size-5 items-center justify-center rounded text-[#7A7A82] hover:bg-white/[0.06] hover:text-[#E4E4E7] transition-colors cursor-pointer"
          >
            <IconSearch size={12} />
          </button>
          <button
            type="button"
            onClick={() => setWordWrap((w) => !w)}
            title="Toggle Word Wrap"
            className={`inline-flex size-5 items-center justify-center rounded transition-colors cursor-pointer ${
              wordWrap ? 'bg-white/[0.08] text-[#E4E4E7]' : 'text-[#7A7A82] hover:bg-white/[0.06] hover:text-[#E4E4E7]'
            }`}
          >
            <IconTextWrap size={12} />
          </button>
          <button
            type="button"
            data-testid="zavorth-editor-minimap-toggle"
            onClick={() => setShowMinimap((m) => !m)}
            title="Toggle Minimap"
            className={`inline-flex size-5 items-center justify-center rounded transition-colors cursor-pointer ${
              showMinimap ? 'bg-white/[0.08] text-[#E4E4E7]' : 'text-[#7A7A82] hover:bg-white/[0.06] hover:text-[#E4E4E7]'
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
          className="flex shrink-0 items-center justify-between gap-2 border-y border-zv-success/30 bg-zv-success/10 px-3 py-1.5 text-[11px]"
        >
          <span className="font-medium text-zv-success">
            Agent proposed inline edit ({proposedContent.split('\n').length} lines)
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => onAcceptProposed?.(proposedContent)}
              className="inline-flex items-center gap-1 rounded bg-zv-success/20 px-2 py-0.5 font-medium text-zv-success hover:bg-zv-success/30 cursor-pointer"
            >
              <IconCheck size={12} />
              {t('studio.marginalia.accept')}
            </button>
            <button
              type="button"
              onClick={() => onRejectProposed?.()}
              className="inline-flex items-center gap-1 rounded bg-zv-danger/20 px-2 py-0.5 font-medium text-zv-danger hover:bg-zv-danger/30 cursor-pointer"
            >
              <IconX size={12} />
              {t('studio.marginalia.reject')}
            </button>
          </div>
        </div>
      )}

      {/* Cursor-style Inline Agent Edit Floating Bar (Ctrl+K) */}
      {inlineEditOpen && onInlineEditSubmit && (
        <form
          data-testid="zavorth-editor-inline-edit-bar"
          onSubmit={async (e) => {
            e.preventDefault();
            const instruction = inlineEditPrompt.trim();
            if (!instruction || inlineEditSending) return;
            setInlineEditSending(true);
            try {
              await onInlineEditSubmit(instruction, selectionRange);
              setInlineEditPrompt('');
              setInlineEditOpen(false);
            } finally {
              setInlineEditSending(false);
            }
          }}
          className="flex shrink-0 items-center gap-2 border-y border-[#3B82F6]/35 bg-[#1B1D24] px-3 py-1.5 text-[11.5px]"
        >
          <IconSparkles size={13} className="shrink-0 text-[#60A5FA]" />
          <input
            type="text"
            autoFocus
            value={inlineEditPrompt}
            onChange={(e) => setInlineEditPrompt(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') setInlineEditOpen(false);
            }}
            placeholder={
              selectionRange
                ? `Edit lines ${selectionRange.startLine}-${selectionRange.endLine} with agent...`
                : 'Edit this file with agent (e.g. refactor, add types, explain)...'
            }
            className="h-6 min-w-0 flex-1 bg-transparent text-[12px] text-[#F4F4F5] placeholder:text-[#7A7A82] focus:outline-none"
          />
          <button
            type="submit"
            disabled={!inlineEditPrompt.trim() || inlineEditSending}
            className="inline-flex h-6 items-center gap-1 rounded bg-[#2563EB] px-2.5 text-[11px] font-medium text-white hover:bg-[#1D4ED8] disabled:opacity-40 cursor-pointer"
          >
            {inlineEditSending ? <IconLoader2 size={11} className="animate-spin" /> : null}
            <span>{t('action.apply')}</span>
          </button>
          <button
            type="button"
            onClick={() => setInlineEditOpen(false)}
            className="inline-flex size-5 items-center justify-center rounded text-[#7A7A82] hover:text-[#E4E4E7] cursor-pointer"
            aria-label={t('action.dismiss')}
          >
            <IconX size={12} />
          </button>
        </form>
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
          className="flex shrink-0 items-center gap-2 border-b border-[#262629] bg-[#1E1E20] px-3 py-1.5 text-[11px]"
        >
          <span className="font-mono text-[#8E8E93]">Go to line:</span>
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
            className="h-6 w-24 rounded border border-[#323236] bg-[#141416] px-2 font-mono text-[11px] text-[#E4E4E7] focus:border-[#3B82F6] focus:outline-none"
          />
          <button type="submit" className="rounded bg-[#2563EB] px-2 py-0.5 text-[10.5px] font-medium text-white cursor-pointer">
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
            className="relative w-[72px] shrink-0 overflow-hidden bg-[#181818] select-none"
          >
            <div
              className="pointer-events-none absolute inset-x-0 h-14 bg-white/[0.045] transition-all duration-75"
              style={{ top: `${Math.round(scrollRatio * 75)}%` }}
            />
            <canvas
              ref={minimapCanvasRef}
              onClick={handleMinimapClick}
              className="w-full cursor-pointer opacity-85"
            />
          </div>
        )}
      </div>

      {/* Cursor-style Minimalist Editor Footer Strip */}
      <div className="flex h-[22px] shrink-0 items-center justify-between border-t border-[#242426] bg-[#141414] px-3 text-[10.5px] text-[#7A7A82]">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => setGoToLineOpen((v) => !v)}
            className="hover:text-[#D4D4D8] transition-colors cursor-pointer"
          >
            Ln {cursorPos.line}, Col {cursorPos.col}
          </button>
          <span>Spaces: 2</span>
          <span>UTF-8</span>
        </div>
        <div className="flex items-center gap-3">
          <span className="text-[#9E9EA6]">{languageLabel}</span>
          {readOnly && <span>Read-Only</span>}
        </div>
      </div>
    </div>
  );
};
