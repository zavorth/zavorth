export interface MonacoThemeRule {
  readonly token: string;
  readonly foreground?: string;
  readonly background?: string;
  readonly fontStyle?: string;
}

export interface MonacoThemeData {
  readonly base: 'vs-dark';
  readonly inherit: boolean;
  readonly rules: readonly MonacoThemeRule[];
  readonly colors: Record<string, string>;
}

export const ZAVORTH_DARK_GOLD_THEME: MonacoThemeData = {
  base: 'vs-dark',
  inherit: true,
  rules: [
    { token: '', foreground: 'f7f4ea', background: '070707' },
    { token: 'comment', foreground: '8e8d94', fontStyle: 'italic' },
    { token: 'keyword', foreground: 'f5b51b', fontStyle: 'bold' },
    { token: 'identifier', foreground: 'f7f4ea' },
    { token: 'string', foreground: '4ade80' },
    { token: 'number', foreground: '38bdf8' },
    { token: 'type', foreground: 'c084fc' },
    { token: 'function', foreground: '60a5fa' },
    { token: 'delimiter', foreground: 'a1a1aa' },
    { token: 'tag', foreground: 'f5b51b' },
    { token: 'attribute.name', foreground: '38bdf8' },
    { token: 'attribute.value', foreground: '4ade80' },
  ],
  colors: {
    'editor.background': '#070707',
    'editor.foreground': '#f7f4ea',
    'editorLineNumber.foreground': '#52525b',
    'editorLineNumber.activeForeground': '#f5b51b',
    'editorCursor.foreground': '#f5b51b',
    'editor.selectionBackground': '#f5b51b33',
    'editor.inactiveSelectionBackground': '#f5b51b1a',
    'editor.lineHighlightBackground': '#f5b51b0d',
    'editor.lineHighlightBorder': '#00000000',
    'editorIndentGuide.background': '#27272a',
    'editorIndentGuide.activeBackground': '#3f3f46',
    'editorWhitespace.foreground': '#27272a',
    'editorWidget.background': '#121318',
    'editorWidget.border': 'rgba(255, 255, 255, 0.1)',
  },
};
