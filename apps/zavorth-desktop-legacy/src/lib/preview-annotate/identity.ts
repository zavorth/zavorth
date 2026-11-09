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

const MAX_TEXT_LEN = 80
const MAX_SELECTOR_LEN = 180
const MAX_CSS_VALUE_LEN = 80

const SEMANTIC_HTML_TAGS = new Set([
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

function truncateString(raw: string, maxLen: number): string {
  const normalized = raw.replace(/\s+/g, ' ').trim()
  if (normalized.length <= maxLen) {
    return normalized
  }
  return `${normalized.slice(0, Math.max(0, maxLen - 1))}…`
}

function truncateHtmlString(rawHtml: string): string {
  return truncateString(rawHtml, ANNOTATE_HTML_BUDGET)
}

export function compactIdentity(snapshot: ElementSnapshot): CompactIdentity {
  const cssMap: Record<string, string> = {}

  for (const cssKey of ANNOTATE_CSS_KEYS) {
    const camelKey = cssKey.replace(/-([a-z])/g, (_, letter: string) => letter.toUpperCase())
    const rawValue = snapshot.css[cssKey] || snapshot.css[camelKey]

    if (!rawValue || rawValue === 'normal' || rawValue === 'none' || rawValue === 'auto' || rawValue === '0px') {
      continue
    }

    cssMap[cssKey] = truncateString(rawValue, MAX_CSS_VALUE_LEN)
  }

  const tagName = (snapshot.tag || 'div').toLowerCase()
  const selector = truncateString(snapshot.selector || tagName, MAX_SELECTOR_LEN)
  const textContent = truncateString(snapshot.text || '', MAX_TEXT_LEN)
  const markup = truncateHtmlString(snapshot.html || '')

  return {
    css: cssMap,
    html: markup,
    selector,
    tag: tagName,
    text: textContent
  }
}

export function formatIdentityLine(identity: CompactIdentity): string {
  if (!identity.text) {
    return identity.selector || identity.tag
  }

  const quotedText = `"${identity.text}"`
  return SEMANTIC_HTML_TAGS.has(identity.tag) ? `${identity.tag} ${quotedText}` : quotedText
}
