import { HighlightStyle, syntaxHighlighting } from '@codemirror/language'
import type { Extension } from '@codemirror/state'
import { EditorView } from '@codemirror/view'
import { tags as t } from '@lezer/highlight'

export interface EditorThemePalette {
  comment: string
  constant: string
  entity: string
  fg: string
  keyword: string
  number: string
  string: string
  tag: string
  type: string
}

const DARK_PALETTE: EditorThemePalette = {
  comment: '#8b949e',
  constant: '#79c0ff',
  entity: '#d2a8ff',
  fg: '#e6edf3',
  keyword: '#ff7b72',
  number: '#79c0ff',
  string: '#a5d6ff',
  tag: '#7ee787',
  type: '#ffa657'
}

const LIGHT_PALETTE: EditorThemePalette = {
  comment: '#6e7781',
  constant: '#0550ae',
  entity: '#8250df',
  fg: '#1f2328',
  keyword: '#cf222e',
  number: '#0550ae',
  string: '#0a3069',
  tag: '#116329',
  type: '#953800'
}

function constructHighlightStyle(palette: EditorThemePalette): HighlightStyle {
  return HighlightStyle.define([
    {
      color: palette.keyword,
      tag: [t.keyword, t.modifier, t.controlKeyword, t.operatorKeyword, t.moduleKeyword]
    },
    { color: palette.string, tag: [t.string, t.special(t.string), t.attributeValue] },
    { color: palette.tag, tag: [t.regexp, t.escape] },
    {
      color: palette.comment,
      fontStyle: 'italic',
      tag: [t.comment, t.lineComment, t.blockComment, t.docComment]
    },
    {
      color: palette.entity,
      tag: [
        t.function(t.variableName),
        t.function(t.propertyName),
        t.definition(t.function(t.variableName)),
        t.labelName
      ]
    },
    { color: palette.number, tag: [t.number, t.bool, t.atom] },
    { color: palette.constant, tag: [t.constant(t.variableName), t.standard(t.variableName)] },
    { color: palette.type, tag: [t.typeName, t.className, t.namespace] },
    { color: palette.tag, tag: [t.tagName] },
    { color: palette.constant, tag: [t.attributeName, t.propertyName] },
    { color: palette.fg, tag: [t.variableName] },
    {
      color: palette.fg,
      tag: [t.operator, t.punctuation, t.separator, t.bracket, t.angleBracket, t.derefOperator]
    },
    { color: palette.comment, tag: [t.meta, t.processingInstruction] },
    { color: palette.constant, tag: [t.link, t.url], textDecoration: 'underline' },
    { color: palette.constant, fontWeight: 'bold', tag: [t.heading] },
    { fontWeight: 'bold', tag: [t.strong] },
    { fontStyle: 'italic', tag: [t.emphasis] },
    { color: palette.keyword, tag: [t.deleted, t.invalid] }
  ])
}

const DARK_HIGHLIGHT_STYLE = constructHighlightStyle(DARK_PALETTE)
const LIGHT_HIGHLIGHT_STYLE = constructHighlightStyle(LIGHT_PALETTE)

export function githubEditorTheme(isDark: boolean): Extension {
  const activePalette = isDark ? DARK_PALETTE : LIGHT_PALETTE

  return [
    EditorView.theme(
      {
        '&': {
          backgroundColor: 'transparent',
          color: activePalette.fg
        },
        '&.cm-focused .cm-selectionBackground, .cm-content ::selection, .cm-selectionBackground': {
          backgroundColor: isDark ? 'rgba(56,139,253,0.25)' : 'rgba(84,174,255,0.28)'
        },
        '.cm-content': { caretColor: activePalette.fg },
        '.cm-cursor, .cm-dropCursor': { borderLeftColor: activePalette.fg },
        '.cm-gutters': { backgroundColor: 'transparent', border: 'none' }
      },
      { dark: isDark }
    ),
    syntaxHighlighting(isDark ? DARK_HIGHLIGHT_STYLE : LIGHT_HIGHLIGHT_STYLE)
  ]
}
