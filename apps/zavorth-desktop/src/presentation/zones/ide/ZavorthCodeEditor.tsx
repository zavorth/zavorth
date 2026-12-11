import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslator } from '@zavorth/ui';
import { Compartment, EditorState, RangeSetBuilder } from '@codemirror/state';
import {
  Decoration,
  EditorView,
  GutterMarker,
  WidgetType,
  crosshairCursor,
  drawSelection,
  dropCursor,
  gutter,
  highlightActiveLine,
  highlightActiveLineGutter,
  highlightSpecialChars,
  hoverTooltip,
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
  IconArrowUp,
  IconCheck,
  IconChevronRight,
  IconCode,
  IconLayoutSidebarRight,
  IconLoader2,
  IconMessagePlus,
  IconMicrophone,
  IconPlayerStop,
  IconQuote,
  IconSearch,
  IconSparkles,
  IconTextWrap,
  IconX,
} from '@tabler/icons-react';
import { useVoiceDictation } from '@/core/voice/useVoiceDictation';
import { DiffEngine } from '@/core/workbench/DiffEngine';
import './ide-cursor-theme.css';
import { rendererLogger } from '../../../core/logging/rendererLogger.js';

export interface EditorSelectionRange {
  readonly startLine: number;
  readonly endLine: number;
  readonly text: string;
}

export interface EditorDiagnostic {
  readonly line: number;
  readonly severity: 'error' | 'warning';
  readonly message: string;
}

export interface ZavorthCodeEditorProps {
  readonly filePath: string;
  readonly value: string;
  readonly readOnly?: boolean;
  readonly proposedContent?: string | null;
  readonly diagnostics?: readonly EditorDiagnostic[];
  readonly jumpToLineRequest?: { readonly line: number; readonly seq: number } | null;
  readonly onChange?: (next: string) => void;
  readonly onSave?: () => void;
  readonly onSelectionChange?: (selection: EditorSelectionRange | null) => void;
  readonly onAddSelectionToChat?: (selection: EditorSelectionRange) => void;
  readonly onAddSelectionComment?: (selection: EditorSelectionRange, comment: string) => void;
  readonly onInlineEditSubmit?: (instruction: string, selection: EditorSelectionRange | null) => Promise<void> | void;
  readonly onCodeLensAction?: (
    action: 'explain' | 'tests' | 'refactor',
    symbolName: string,
    lineNumber: number,
  ) => void;
  readonly toggleMinimapSeq?: number;
  readonly onOpenDiffView?: () => void;
  readonly onAcceptProposed?: (acceptedText: string) => void;
  readonly onRejectProposed?: () => void;
  readonly onGoToDefinition?: (line: number, character: number) => void;
  readonly onHoverInfo?: (line: number, character: number) => Promise<string | null> | string | null;
  readonly onRequestCompletions?: (
    line: number,
    character: number,
    prefix: string,
  ) => Promise<readonly { readonly label: string; readonly detail?: string; readonly insertText?: string }[]>;
  readonly onFindReferences?: (line: number, character: number) => void;
  readonly onRenameSymbol?: (line: number, character: number, newName: string) => Promise<void> | void;
  readonly onQuickFixDiagnostic?: (diagnostic: EditorDiagnostic) => void;
  readonly hideInlineDiffBar?: boolean;
  readonly blameText?: string | null;
  readonly breakpoints?: readonly number[];
  readonly onToggleBreakpoint?: (line: number) => void;
}

class BreakpointGutterMarker extends GutterMarker {
  override toDOM(): HTMLElement {
    const dot = document.createElement('span');
    dot.style.cssText =
      'display:inline-block;width:7px;height:7px;border-radius:9999px;background:#EF4444;margin-left:3px;vertical-align:middle;';
    return dot;
  }
}

const breakpointMarkerInstance = new BreakpointGutterMarker();

class AiCodeLensWidget extends WidgetType {
  constructor(
    private readonly symbolName: string,
    private readonly lineNumber: number,
    private readonly onAction: (action: 'explain' | 'tests' | 'refactor', symbolName: string, line: number) => void,
  ) {
    super();
  }
  override eq(other: AiCodeLensWidget): boolean {
    return other.symbolName === this.symbolName && other.lineNumber === this.lineNumber;
  }
  override toDOM(): HTMLElement {
    const row = document.createElement('div');
    row.setAttribute('data-testid', 'zavorth-ai-codelens');
    row.style.cssText =
      'display:flex;align-items:center;gap:6px;padding:0 0 2px 12px;font-size:10px;line-height:1.1;color:#5C5C66;user-select:none;font-family:Inter,sans-serif;';
    const actions: readonly { id: 'explain' | 'tests' | 'refactor'; label: string }[] = [
      { id: 'explain', label: 'Explain' },
      { id: 'tests', label: 'Add Tests' },
      { id: 'refactor', label: 'Refactor' },
    ];
    actions.forEach((act, idx) => {
      if (idx > 0) {
        const dot = document.createElement('span');
        dot.textContent = '·';
        dot.style.opacity = '0.45';
        row.appendChild(dot);
      }
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.textContent = act.label;
      btn.style.cssText =
        'background:none;border:none;padding:0;color:#7A7A84;cursor:pointer;font-size:10.5px;font-family:inherit;transition:color 120ms;';
      btn.onmouseenter = () => {
        btn.style.color = '#93C5FD';
      };
      btn.onmouseleave = () => {
        btn.style.color = '#7A7A84';
      };
      btn.onmousedown = (ev) => {
        ev.preventDefault();
        this.onAction(act.id, this.symbolName, this.lineNumber);
      };
      row.appendChild(btn);
    });
    return row;
  }
}

class GhostCompletionWidget extends WidgetType {
  constructor(private readonly text: string) {
    super();
  }
  override toDOM(): HTMLElement {
    const span = document.createElement('span');
    span.textContent = this.text;
    span.style.color = '#6E6E77';
    span.style.fontStyle = 'italic';
    span.style.pointerEvents = 'none';
    span.setAttribute('data-testid', 'zavorth-ghost-completion');
    return span;
  }
}

function predictGhostCompletion(lineText: string, col: number): string {
  const before = lineText.slice(0, Math.max(0, col - 1));
  const trimmed = before.trim();
  if (!trimmed || lineText.slice(col - 1).trim().length > 0) return '';
  if (trimmed === 'if (' || trimmed.endsWith('if (')) return '!match) {';
  if (trimmed.startsWith('export async function ') && !trimmed.includes('{')) return '() {\n  \n}';
  if (trimmed.startsWith('try') && trimmed === 'try') return ' {\n  \n} catch (err) {\n  rendererLogger.error(err);\n}';
  if (trimmed === 'return' || trimmed === 'return ') return ' { ok: true };';
  return '';
}

const ideDiffEngine = new DiffEngine();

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
  diagnostics = [],
  jumpToLineRequest = null,
  onChange,
  onSave,
  onSelectionChange,
  onAddSelectionToChat,
  onAddSelectionComment,
  onInlineEditSubmit,
  onCodeLensAction,
  toggleMinimapSeq = 0,
  onOpenDiffView,
  onAcceptProposed,
  onRejectProposed,
  onGoToDefinition,
  onHoverInfo,
  onRequestCompletions,
  onFindReferences,
  onRenameSymbol,
  onQuickFixDiagnostic,
  hideInlineDiffBar = false,
  blameText = null,
  breakpoints = [],
  onToggleBreakpoint,
}) => {
  const t = useTranslator();
  const hostRef = useRef<HTMLDivElement | null>(null);
  const viewRef = useRef<EditorView | null>(null);
  const minimapCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const langCompartmentRef = useRef(new Compartment());
  const wrapCompartmentRef = useRef(new Compartment());
  const readOnlyCompartmentRef = useRef(new Compartment());
  const diagCompartmentRef = useRef(new Compartment());
  const diffHunkCompartmentRef = useRef(new Compartment());
  const breakpointCompartmentRef = useRef(new Compartment());
  const ghostCompartmentRef = useRef(new Compartment());
  const codeLensCompartmentRef = useRef(new Compartment());
  const ghostTextRef = useRef('');
  const onChangeRef = useRef(onChange);
  const onSaveRef = useRef(onSave);
  const onSelectionChangeRef = useRef(onSelectionChange);
  const onGoToDefinitionRef = useRef(onGoToDefinition);
  const onHoverInfoRef = useRef(onHoverInfo);
  const onRequestCompletionsRef = useRef(onRequestCompletions);
  const onFindReferencesRef = useRef(onFindReferences);
  const onRenameSymbolRef = useRef(onRenameSymbol);
  const onQuickFixDiagnosticRef = useRef(onQuickFixDiagnostic);
  const onToggleBreakpointRef = useRef(onToggleBreakpoint);
  onGoToDefinitionRef.current = onGoToDefinition;
  onHoverInfoRef.current = onHoverInfo;
  onRequestCompletionsRef.current = onRequestCompletions;
  onFindReferencesRef.current = onFindReferences;
  onRenameSymbolRef.current = onRenameSymbol;
  onQuickFixDiagnosticRef.current = onQuickFixDiagnostic;
  onToggleBreakpointRef.current = onToggleBreakpoint;
  const onCodeLensActionRef = useRef(onCodeLensAction);
  onChangeRef.current = onChange;
  onSaveRef.current = onSave;
  onSelectionChangeRef.current = onSelectionChange;
  onCodeLensActionRef.current = onCodeLensAction;

  const [cursorPos, setCursorPos] = useState({ line: 1, col: 1 });
  const [selectionRange, setSelectionRange] = useState<EditorSelectionRange | null>(null);
  const [selectionCoords, setSelectionCoords] = useState<{ readonly top: number; readonly left: number } | null>(null);
  const [commentPopoverOpen, setCommentPopoverOpen] = useState(false);
  const [commentDraft, setCommentDraft] = useState('');
  const [wordWrap, setWordWrap] = useState(false);
  const [showMinimap, setShowMinimap] = useState(false);
  const [goToLineOpen, setGoToLineOpen] = useState(false);
  const [goToLineInput, setGoToLineInput] = useState('');
  const [inlineEditOpen, setInlineEditOpen] = useState(false);
  const [inlineEditPrompt, setInlineEditPrompt] = useState('');
  const [inlineEditSending, setInlineEditSending] = useState(false);
  const [renameOpen, setRenameOpen] = useState(false);
  const [renameTargetPos, setRenameTargetPos] = useState<{ readonly line: number; readonly character: number } | null>(null);
  const [renameInput, setRenameInput] = useState('');
  const [stickyScope, setStickyScope] = useState<{ readonly label: string; readonly line: number } | null>(null);
  const [scrollRatio, setScrollRatio] = useState(0);
  const inlinePromptRef = useRef(inlineEditPrompt);
  inlinePromptRef.current = inlineEditPrompt;

  const inlineVoice = useVoiceDictation({
    onTranscript: (spoken) => {
      const cur = inlinePromptRef.current.trim();
      setInlineEditPrompt(cur ? `${cur} ${spoken}` : spoken);
    },
  });
  const inlineVoiceToggleRef = useRef(inlineVoice.toggle);
  inlineVoiceToggleRef.current = inlineVoice.toggle;

  const pathSegments = useMemo(
    () => filePath.replace(/\\/g, '/').split('/').filter(Boolean).slice(-2),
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
        breakpointCompartmentRef.current.of([]),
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
        autocompletion({
          override: [
            async (ctx) => {
              const word = ctx.matchBefore(/[A-Za-z_$][A-Za-z0-9_$]*/);
              if (!word && !ctx.explicit) return null;
              const prefix = word?.text ?? '';
              const lineObj = ctx.state.doc.lineAt(ctx.pos);
              const char = ctx.pos - lineObj.from;
              const remoteItems = onRequestCompletionsRef.current
                ? await onRequestCompletionsRef.current(lineObj.number, char, prefix).catch(() => [])
                : [];
              const docWords = new Set<string>();
              const text = ctx.state.doc.toString();
              const matches = text.match(/\b[A-Za-z_$][A-Za-z0-9_$]{2,}\b/g) ?? [];
              for (const m of matches) {
                if (m !== prefix && (!prefix || m.toLowerCase().startsWith(prefix.toLowerCase()))) {
                  docWords.add(m);
                  if (docWords.size >= 20) break;
                }
              }
              const options = [
                ...remoteItems.map((it) => ({
                  label: it.label,
                  detail: it.detail,
                  apply: it.insertText || it.label,
                  type: 'property',
                })),
                ...[...docWords]
                  .filter((w) => !remoteItems.some((r) => r.label === w))
                  .map((w) => ({ label: w, type: 'text' })),
              ];
              if (options.length === 0) return null;
              return { from: word ? word.from : ctx.pos, options };
            },
          ],
        }),
        hoverTooltip(async (view, pos) => {
          if (!onHoverInfoRef.current) return null;
          const lineObj = view.state.doc.lineAt(pos);
          const text = await Promise.resolve(onHoverInfoRef.current(lineObj.number, pos - lineObj.from)).catch(
            () => null,
          );
          if (!text) return null;
          return {
            pos,
            above: true,
            create: () => {
              const dom = document.createElement('div');
              dom.setAttribute('data-testid', 'zavorth-lsp-hover-tooltip');
              dom.style.cssText =
                'max-width:420px;padding:6px 10px;border-radius:8px;border:1px solid #2E2E36;background:#18181C;color:#E4E4E7;font-family:"JetBrains Mono",monospace;font-size:11px;line-height:1.45;box-shadow:0 12px 32px rgba(0,0,0,0.45);white-space:pre-wrap;';
              dom.textContent = text;
              return { dom };
            },
          };
        }),
        rectangularSelection(),
        crosshairCursor(),
        highlightActiveLine(),
        highlightSelectionMatches(),
        zavorthEditorTheme,
        langComp.of([]),
        wrapComp.of(wordWrap ? EditorView.lineWrapping : []),
        roComp.of(EditorState.readOnly.of(readOnly)),
        diagCompartmentRef.current.of([]),
        diffHunkCompartmentRef.current.of([]),
        ghostCompartmentRef.current.of([]),
        codeLensCompartmentRef.current.of([]),
        keymap.of([
          {
            key: 'F12',
            run: (view) => {
              if (!onGoToDefinitionRef.current) return false;
              const head = view.state.selection.main.head;
              const lineObj = view.state.doc.lineAt(head);
              onGoToDefinitionRef.current(lineObj.number, head - lineObj.from);
              return true;
            },
          },
          {
            key: 'Shift-F12',
            run: (view) => {
              if (!onFindReferencesRef.current) return false;
              const head = view.state.selection.main.head;
              const lineObj = view.state.doc.lineAt(head);
              onFindReferencesRef.current(lineObj.number, head - lineObj.from);
              return true;
            },
          },
          {
            key: 'F2',
            run: (view) => {
              const head = view.state.selection.main.head;
              const lineObj = view.state.doc.lineAt(head);
              const wordRange = view.state.wordAt(head);
              const currentWord = wordRange ? view.state.sliceDoc(wordRange.from, wordRange.to) : '';
              setRenameTargetPos({ line: lineObj.number, character: head - lineObj.from });
              setRenameInput(currentWord);
              setRenameOpen(true);
              return true;
            },
          },
          {
            key: 'Mod-.',
            run: (view) => {
              if (!onQuickFixDiagnosticRef.current) return false;
              const head = view.state.selection.main.head;
              const lineNum = view.state.doc.lineAt(head).number;
              const match = diagnostics.find((d) => d.line === lineNum) ?? diagnostics[0];
              if (!match) return false;
              onQuickFixDiagnosticRef.current(match);
              return true;
            },
          },
          {
            key: 'Tab',
            run: (view) => {
              const ghost = ghostTextRef.current;
              if (!ghost) return false;
              const head = view.state.selection.main.head;
              ghostTextRef.current = '';
              view.dispatch({
                changes: { from: head, to: head, insert: ghost },
                selection: { anchor: head + ghost.length },
                effects: ghostCompartmentRef.current.reconfigure([]),
              });
              return true;
            },
          },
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
          {
            key: 'Alt-v',
            run: () => {
              setInlineEditOpen(true);
              void inlineVoiceToggleRef.current();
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
              ghostTextRef.current = '';
              update.view.dispatch({ effects: ghostCompartmentRef.current.reconfigure([]) });
              const startLine = update.state.doc.lineAt(sel.from).number;
              const endLine = update.state.doc.lineAt(sel.to).number;
              const nextSel: EditorSelectionRange = {
                startLine,
                endLine,
                text: update.state.sliceDoc(sel.from, sel.to),
              };
              setSelectionRange(nextSel);
              onSelectionChangeRef.current?.(nextSel);
              const coords = update.view.coordsAtPos(sel.from);
              const hostRect = hostRef.current?.getBoundingClientRect();
              if (coords && hostRect) {
                setSelectionCoords({
                  top: Math.max(8, coords.top - hostRect.top - 36),
                  left: Math.max(40, Math.min(hostRect.width - 260, coords.left - hostRect.left)),
                });
              }
            } else {
              setSelectionRange(null);
              setSelectionCoords(null);
              setCommentPopoverOpen(false);
              onSelectionChangeRef.current?.(null);
              const col = head - line.from + 1;
              const suggestion = predictGhostCompletion(line.text, col);
              if (suggestion !== ghostTextRef.current) {
                ghostTextRef.current = suggestion;
                const builder = new RangeSetBuilder<Decoration>();
                if (suggestion) {
                  builder.add(head, head, Decoration.widget({ widget: new GhostCompletionWidget(suggestion), side: 1 }));
                }
                update.view.dispatch({
                  effects: ghostCompartmentRef.current.reconfigure(
                    EditorView.decorations.of(builder.finish()),
                  ),
                });
              }
            }
          }
        }),
        EditorView.domEventHandlers({
          scroll: (_ev, view) => {
            const dom = view.scrollDOM;
            const max = Math.max(1, dom.scrollHeight - dom.clientHeight);
            setScrollRatio(dom.scrollTop / max);
            const topPos = view.lineBlockAtHeight(dom.scrollTop + 4).from;
            const topLineNum = view.state.doc.lineAt(topPos).number;
            if (topLineNum > 2) {
              let foundScope: { readonly label: string; readonly line: number } | null = null;
              for (let ln = topLineNum - 1; ln >= Math.max(1, topLineNum - 80); ln -= 1) {
                const txt = view.state.doc.line(ln).text;
                const m = /^\s*(?:export\s+)?(?:async\s+)?(function|class|interface|const)\s+([A-Za-z_$][A-Za-z0-9_$]*)/.exec(txt);
                if (m?.[1] && m[2]) {
                  foundScope = { label: `${m[1]} ${m[2]}`, line: ln };
                  break;
                }
              }
              setStickyScope(foundScope);
            } else {
              setStickyScope(null);
            }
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

  // Inline diff hunk line highlights when agent proposes changes
  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    if (!proposedContent || proposedContent === value) {
      view.dispatch({ effects: diffHunkCompartmentRef.current.reconfigure([]) });
      return;
    }
    const hunks = ideDiffEngine.computeUnifiedDiff(value, proposedContent);
    const builder = new RangeSetBuilder<Decoration>();
    const totalLines = view.state.doc.lines;
    const marked = new Set<number>();
    for (const hunk of hunks) {
      for (const h of hunk.lines) {
        if (h.kind !== 'addition' && h.kind !== 'deletion') continue;
        const targetLine = Math.min(Math.max(1, h.oldLineNumber ?? h.newLineNumber ?? 1), totalLines);
        if (marked.has(targetLine)) continue;
        marked.add(targetLine);
        const lineObj = view.state.doc.line(targetLine);
        const cls = h.kind === 'deletion' ? 'bg-[#EF4444]/12 border-l-2 border-[#EF4444]/60' : 'bg-[#10B981]/12 border-l-2 border-[#10B981]/60';
        builder.add(lineObj.from, lineObj.from, Decoration.line({ attributes: { class: cls } }));
      }
    }
    view.dispatch({
      effects: diffHunkCompartmentRef.current.reconfigure(EditorView.decorations.of(builder.finish())),
    });
  }, [proposedContent, value]);

  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    const bpSet = new Set(breakpoints);
    const ext = gutter({
      class: 'cm-zavorth-breakpoints',
      lineMarker: (v, line) => {
        const lineNum = v.state.doc.lineAt(line.from).number;
        return bpSet.has(lineNum) ? breakpointMarkerInstance : null;
      },
      initialSpacer: () => breakpointMarkerInstance,
      domEventHandlers: {
        mousedown: (v, line) => {
          const lineNum = v.state.doc.lineAt(line.from).number;
          onToggleBreakpointRef.current?.(lineNum);
          return true;
        },
      },
    });
    view.dispatch({ effects: breakpointCompartmentRef.current.reconfigure(ext) });
  }, [breakpoints, filePath]);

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
    const view = viewRef.current;
    if (!view) return;
    const builder = new RangeSetBuilder<Decoration>();
    const sorted = [...diagnostics]
      .filter((d) => d.line >= 1 && d.line <= view.state.doc.lines)
      .sort((a, b) => a.line - b.line);
    for (const d of sorted) {
      const lineObj = view.state.doc.line(d.line);
      if (lineObj.length > 0) {
        builder.add(
          lineObj.from,
          lineObj.to,
          Decoration.mark({
            attributes: {
              title: d.message,
              style:
                d.severity === 'error'
                  ? 'text-decoration: underline wavy #F87171; text-underline-offset: 3px;'
                  : 'text-decoration: underline wavy #FBBF24; text-underline-offset: 3px;',
            },
          }),
        );
      }
    }
    view.dispatch({
      effects: diagCompartmentRef.current.reconfigure(EditorView.decorations.of(builder.finish())),
    });
  }, [diagnostics, value]);

  useEffect(() => {
    if (toggleMinimapSeq > 0) {
      setShowMinimap((m) => !m);
    }
  }, [toggleMinimapSeq]);

  // Render subtle AI CodeLens above exported functions, classes, and interfaces
  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    const builder = new RangeSetBuilder<Decoration>();
    const lensPattern =
      /^\s*(?:export\s+)?(?:async\s+)?(?:function|class|interface)\s+([A-Za-z0-9_$]+)/;
    for (let ln = Math.min(cursorPos.line, view.state.doc.lines); ln >= Math.max(1, cursorPos.line - 20); ln -= 1) {
      const lineObj = view.state.doc.line(ln);
      const m = lineObj.text.match(lensPattern);
      if (!m?.[1]) continue;
      const sym = m[1];
      builder.add(
        lineObj.from,
        lineObj.from,
        Decoration.widget({
          widget: new AiCodeLensWidget(sym, ln, (action, name, lineNum) => {
            if (action === 'refactor') {
              setInlineEditPrompt(`Refactor ${name} (L${lineNum}) for clarity and performance`);
              setInlineEditOpen(true);
            } else {
              onCodeLensActionRef.current?.(action, name, lineNum);
            }
          }),
          side: -1,
          block: true,
        }),
      );
      break;
    }
    view.dispatch({
      effects: codeLensCompartmentRef.current.reconfigure(
        EditorView.decorations.of(builder.finish()),
      ),
    });
  }, [value, filePath, cursorPos.line]);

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
    <div data-testid="zavorth-code-editor" className="flex h-full w-full flex-col overflow-hidden bg-[#161618]">
      {/* Cursor / VS Code Minimalist Breadcrumbs Bar */}
      <div className="flex h-7 shrink-0 items-center justify-between gap-2 bg-[#161618] px-3 text-[11px] text-[#7A7A82]">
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
                  : 'text-[#7A7A82] hover:bg-white/[0.06] hover:text-[#E4E4E7]'
              }`}
            >
              <IconSparkles size={11} />
              <span>Ctrl+K</span>
            </button>
          )}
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

      {/* Sticky Scroll Enclosing Scope Header */}
      {stickyScope && (
        <button
          type="button"
          data-testid="zavorth-editor-sticky-scroll"
          onClick={() => jumpToLine(stickyScope.line)}
          className="flex h-[22px] w-full shrink-0 items-center gap-1.5 border-b border-[#222226] bg-[#161618] px-3 text-left font-mono text-[10.5px] text-[#8E8E96] hover:bg-[#1C1C20] hover:text-[#E4E4E7] transition-colors cursor-pointer"
        >
          <IconCode size={11} className="shrink-0 text-[#60A5FA]" />
          <span className="truncate">{stickyScope.label}</span>
          <span className="ml-auto text-[9.5px] text-[#5A5A62]">L{stickyScope.line}</span>
        </button>
      )}

      {/* Main Editor + Floating Selection Pill + Sleek Ctrl+K, Rename & Diff Review Pills + Interactive Minimap */}
      <div className="relative flex min-h-0 flex-1 overflow-hidden">
        {/* Compact Floating Rename Symbol Popover (F2) */}
        {renameOpen && renameTargetPos && (
          <form
            data-testid="zavorth-editor-rename-bar"
            onSubmit={(e) => {
              e.preventDefault();
              if (!renameInput.trim() || !onRenameSymbolRef.current) {
                setRenameOpen(false);
                return;
              }
              void Promise.resolve(
                onRenameSymbolRef.current(renameTargetPos.line, renameTargetPos.character, renameInput.trim()),
              ).finally(() => setRenameOpen(false));
            }}
            className="absolute left-6 top-3 z-40 flex w-[280px] items-center gap-1.5 rounded-lg border border-white/[0.1] bg-[#18181C]/95 px-2.5 py-1.5 text-[11px] shadow-2xl backdrop-blur-xl"
          >
            <span className="font-mono text-[10px] text-[#7A7A82]">F2</span>
            <input
              type="text"
              autoFocus
              value={renameInput}
              onChange={(e) => setRenameInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Escape') setRenameOpen(false);
              }}
              className="h-6 min-w-0 flex-1 rounded bg-[#111114] px-2 font-mono text-[11px] text-[#E4E4E7] focus:outline-none"
            />
            <button
              type="submit"
              className="rounded bg-[#E4E4E7] px-2 py-0.5 text-[10.5px] font-medium text-[#141414] cursor-pointer"
            >
              {t('cockpit.devices.rename')}
            </button>
          </form>
        )}
        <div ref={hostRef} className="min-w-0 flex-1 overflow-hidden" />

        {/* Sleek Cursor-style Floating Diff Review Pill (Accept / Reject) */}
        {!hideInlineDiffBar && proposedContent !== null && proposedContent !== value && !inlineEditOpen && (() => {
          const hunks = ideDiffEngine.computeUnifiedDiff(value, proposedContent);
          const summary = ideDiffEngine.computeSummary(hunks);
          return (
            <div
              data-testid="zavorth-editor-inline-diff-bar"
              className="absolute bottom-5 left-1/2 z-30 flex -translate-x-1/2 items-center gap-3 rounded-full border border-[#34343D] bg-[#16161A]/95 px-3.5 py-1.5 text-[11.5px] shadow-2xl backdrop-blur-xl animate-in fade-in slide-in-from-bottom-2 duration-150"
            >
              <div className="flex items-center gap-2">
                <IconSparkles size={13} className="shrink-0 text-[#93C5FD]" />
                <span className="font-medium text-[#E4E4E7]">Proposed edit</span>
                <span className="inline-flex items-center gap-1 font-mono text-[10.5px]">
                  <span className="text-zv-success">+{summary.additions}</span>
                  <span className="text-[#5A5A62]">/</span>
                  <span className="text-zv-danger">-{summary.deletions}</span>
                </span>
              </div>

              <div className="h-3.5 w-px bg-[#2C2C34]" />

              <div className="flex items-center gap-1.5">
                {onOpenDiffView && (
                  <button
                    type="button"
                    data-testid="zavorth-diff-open-split-btn"
                    onClick={onOpenDiffView}
                    className="inline-flex h-6 items-center gap-1 rounded-full border border-[#2E2E36] bg-white/[0.04] px-2.5 text-[11px] text-[#93C5FD] transition-colors hover:bg-white/[0.08] cursor-pointer"
                  >
                    <span>{t('studio.modeDiff')}</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => onAcceptProposed?.(proposedContent)}
                  className="inline-flex h-6 items-center gap-1 rounded-full bg-[#E4E4E7] px-2.5 text-[11px] font-medium text-[#141414] transition-opacity hover:opacity-90 cursor-pointer"
                >
                  <IconCheck size={11.5} stroke={2.2} />
                  <span>{t('studio.marginalia.accept')}</span>
                </button>
                <button
                  type="button"
                  onClick={() => onRejectProposed?.()}
                  className="inline-flex h-6 items-center gap-1 rounded-full border border-[#2E2E36] bg-white/[0.04] px-2.5 text-[11px] text-[#B4B4BC] transition-colors hover:bg-white/[0.08] hover:text-[#F4F4F5] cursor-pointer"
                >
                  <IconX size={11.5} />
                  <span>{t('studio.marginalia.reject')}</span>
                </button>
              </div>
            </div>
          );
        })()}

        {/* 1. Floating Selection Action Pill (Add to Chat · Comment · Ctrl+K) */}
        {selectionRange && selectionCoords && !inlineEditOpen && (
          <div
            data-testid="zavorth-editor-selection-pill"
            style={{ top: `${selectionCoords.top}px`, left: `${selectionCoords.left}px` }}
            className="absolute z-30 flex flex-col gap-1.5 animate-in fade-in zoom-in-95 duration-150"
          >
            <div className="inline-flex items-center gap-0.5 rounded-full border border-[#32323A] bg-[#18181C]/95 p-1 text-[11px] shadow-xl backdrop-blur-md">
              {onAddSelectionToChat && (
                <button
                  type="button"
                  data-testid="zavorth-selection-add-to-chat"
                  onClick={() => onAddSelectionToChat(selectionRange)}
                  className="inline-flex h-6 items-center gap-1 rounded-full px-2.5 text-[#E4E4E7] hover:bg-white/[0.08] transition-colors cursor-pointer"
                >
                  <IconQuote size={11.5} className="text-[#8E8E98]" />
                  <span>Add to Chat</span>
                </button>
              )}
              {onAddSelectionComment && (
                <button
                  type="button"
                  data-testid="zavorth-selection-comment"
                  onClick={() => setCommentPopoverOpen((v) => !v)}
                  className={`inline-flex h-6 items-center gap-1 rounded-full px-2.5 transition-colors cursor-pointer ${
                    commentPopoverOpen
                      ? 'bg-white/[0.12] text-white'
                      : 'text-[#D4D4D8] hover:bg-white/[0.08]'
                  }`}
                >
                  <IconMessagePlus size={11.5} className="text-[#8E8E98]" />
                  <span>Comment</span>
                </button>
              )}
              {onInlineEditSubmit && !readOnly && (
                <button
                  type="button"
                  onClick={() => setInlineEditOpen(true)}
                  className="inline-flex h-6 items-center gap-1 rounded-full px-2.5 text-[#D4D4D8] hover:bg-white/[0.08] transition-colors cursor-pointer"
                >
                  <IconSparkles size={11.5} className="text-[#8E8E98]" />
                  <span>Ctrl+K</span>
                </button>
              )}
            </div>

            {commentPopoverOpen && onAddSelectionComment && (
              <form
                data-testid="zavorth-selection-comment-popover"
                onSubmit={(e) => {
                  e.preventDefault();
                  const clean = commentDraft.trim();
                  if (!clean) return;
                  onAddSelectionComment(selectionRange, clean);
                  setCommentDraft('');
                  setCommentPopoverOpen(false);
                }}
                className="flex items-center gap-1.5 rounded-full border border-[#32323A] bg-[#18181C]/95 px-3 py-1 shadow-xl backdrop-blur-md"
              >
                <input
                  type="text"
                  autoFocus
                  value={commentDraft}
                  onChange={(e) => setCommentDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape') setCommentPopoverOpen(false);
                  }}
                  placeholder={`Comment on L${selectionRange.startLine}-${selectionRange.endLine}...`}
                  className="h-6 w-56 bg-transparent text-[11.5px] text-[#F4F4F5] placeholder:text-[#7A7A82] focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={!commentDraft.trim()}
                  className="inline-flex size-6 items-center justify-center rounded-full bg-[#E4E4E7] text-[#141414] disabled:opacity-30 cursor-pointer"
                  aria-label="Add comment"
                >
                  <IconArrowUp size={12} stroke={2.2} />
                </button>
              </form>
            )}
          </div>
        )}

        {/* 2. Sleek Floating Glass Ctrl+K Popover (Centered for editing open document) */}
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
            className="absolute bottom-5 left-1/2 z-30 flex w-[min(520px,calc(100%-32px))] -translate-x-1/2 items-center gap-2 rounded-2xl border border-[#34343D] bg-[#16161A]/95 px-3.5 py-2 shadow-2xl backdrop-blur-xl animate-in fade-in slide-in-from-bottom-2 duration-150"
          >
            <IconSparkles size={14} className="shrink-0 text-[#93C5FD]" />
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
                  ? `Edit L${selectionRange.startLine}-${selectionRange.endLine} in ${pathSegments[pathSegments.length - 1] || 'file'}...`
                  : `Edit ${pathSegments[pathSegments.length - 1] || 'open file'}...`
              }
              className="h-7 min-w-0 flex-1 bg-transparent text-[12.5px] text-[#F4F4F5] placeholder:text-[#7A7A82] focus:outline-none"
            />
            <button
              type="button"
              disabled={inlineVoice.isTranscribing}
              onClick={() => void inlineVoice.toggle()}
              aria-label="Dictate edit"
              className={`inline-flex size-6 items-center justify-center rounded-full transition-colors cursor-pointer ${
                inlineVoice.isRecording
                  ? 'bg-zv-danger/20 text-zv-danger animate-pulse'
                  : 'text-[#85858D] hover:bg-white/[0.08] hover:text-[#F4F4F5]'
              }`}
            >
              {inlineVoice.isTranscribing ? (
                <IconLoader2 size={12.5} className="animate-spin" />
              ) : inlineVoice.isRecording ? (
                <IconPlayerStop size={11.5} />
              ) : (
                <IconMicrophone size={13} />
              )}
            </button>
            <button
              type="submit"
              disabled={!inlineEditPrompt.trim() || inlineEditSending}
              aria-label={t('action.apply')}
              className="inline-flex size-6 items-center justify-center rounded-full bg-[#E4E4E7] text-[#141414] transition-opacity hover:opacity-90 disabled:opacity-25 cursor-pointer"
            >
              {inlineEditSending ? (
                <IconLoader2 size={12} className="animate-spin" />
              ) : (
                <IconArrowUp size={13} stroke={2.2} />
              )}
            </button>
            <button
              type="button"
              onClick={() => setInlineEditOpen(false)}
              className="inline-flex size-6 items-center justify-center rounded-full text-[#7A7A82] hover:bg-white/[0.06] hover:text-[#E4E4E7] cursor-pointer"
              aria-label={t('action.dismiss')}
            >
              <IconX size={12.5} />
            </button>
          </form>
        )}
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
      <div className="flex h-[22px] shrink-0 items-center justify-between border-t border-white/[0.06] bg-[#111113] px-3 text-[10.5px] text-[#6E6E77]">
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
        <div className="flex items-center gap-3 min-w-0">
          {blameText && (
            <span className="max-w-[260px] truncate text-[#6E6E77]" title={blameText}>
              {blameText}
            </span>
          )}
          <span className="text-[#9E9EA6]">{languageLabel}</span>
          {readOnly && <span>Read-Only</span>}
        </div>
      </div>
    </div>
  );
};
