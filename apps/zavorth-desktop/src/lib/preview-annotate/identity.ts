import { ANNOTATE_CSS_KEYS, ANNOTATE_HTML_BUDGET } from './tokens'

export interface ElementSnapshot {
  className?: string
  css: Record<string, string>
  html?: string
  id?: string
  role?: string
  selector: string
  tag: string
  text: string
}

export interface CompactIdentity {
  css: Record<string, string>
  html: string
  selector: string
  tag: string
  text: string
}

const MAX_TEXT_LENGTH = 80
const MAX_SELECTOR_LENGTH = 180
const MAX_CSS_PROP_LENGTH = 80

const STANDARD_SEMANTIC_TAGS = new Set([
  'a',
  'button',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'img',
  'input',
  'label',
  'select',
  'textarea'
])

function truncateString(rawVal: string, maxLen: number): string {
  const normalized = rawVal.replace(/\s+/g, ' ').trim()
  if (normalized.length <= maxLen) {
    return normalized
  }

  return `${normalized.slice(0, maxLen - 1)}…`
}

function truncateHtmlFragment(rawHtml: string): string {
  return truncateString(rawHtml, ANNOTATE_HTML_BUDGET)
}

export function compactIdentity(snapshot: ElementSnapshot): CompactIdentity {
  const compactCss: Record<string, string> = {}

  for (let i = 0; i < ANNOTATE_CSS_KEYS.length; i += 1) {
    const key = ANNOTATE_CSS_KEYS[i]
    const camelCasedKey = key.replace(/-([a-z])/g, (_, letter: string) => letter.toUpperCase())
    const rawValue = snapshot.css[key] || snapshot.css[camelCasedKey]

    if (!rawValue || rawValue === 'normal' || rawValue === 'none' || rawValue === 'auto' || rawValue === '0px') {
      continue
    }

    compactCss[key] = truncateString(rawValue, MAX_CSS_PROP_LENGTH)
  }

  const normalizedTag = (snapshot.tag || 'div').toLowerCase()
  const selector = truncateString(snapshot.selector || normalizedTag, MAX_SELECTOR_LENGTH)
  const text = truncateString(snapshot.text || '', MAX_TEXT_LENGTH)
  const html = truncateHtmlFragment(snapshot.html || '')

  return { css: compactCss, html, selector, tag: normalizedTag, text }
}

export function formatIdentityLine(identity: CompactIdentity): string {
  if (!identity.text) {
    return identity.selector || identity.tag
  }

  const quotedText = `"${identity.text}"`
  return STANDARD_SEMANTIC_TAGS.has(identity.tag) ? `${identity.tag} ${quotedText}` : quotedText
}
