export interface NamingKit {
  anchorOf(el: Element): string
  clamp(text: string, max: number): string
  cssEscape(value: string): string
  labelOf(el: Element): string
  selectorFor(el: Element): string
  slug(name: string): string
  stableOf(el: Element): string
  stemOf(role: string): string
  valueOf(el: Element): string
}

export function namingKit(doc: Document): NamingKit {
  const cssEscape = (value: string): string => {
    if (typeof CSS !== 'undefined' && typeof CSS.escape === 'function') {
      return CSS.escape(value)
    }
    return value.replace(/["\\]/g, '\\$&')
  }

  const clamp = (text: string, max: number): string => {
    if (text.length <= max) {
      return text
    }
    return text.slice(0, Math.max(0, max - 1)) + '…'
  }

  const labelOf = (el: Element): string => {
    const aria = el.getAttribute('aria-label')
    if (aria) {
      return clamp(aria, 80)
    }

    const labelledBy = el.getAttribute('aria-labelledby')
    const labelled = labelledBy ? doc.getElementById(labelledBy) : null
    const text = ((labelled || el).textContent || '').trim().replace(/\s+/g, ' ')
    if (text) {
      return clamp(text, 80)
    }

    const candidateAttrs = ['placeholder', 'title', 'alt', 'name', 'value'] as const
    for (const attr of candidateAttrs) {
      const val = el.getAttribute(attr)
      if (val) {
        return clamp(val, 80)
      }
    }

    return ''
  }

  const stableOf = (el: Element): string => {
    return (
      el.id ||
      el.getAttribute('data-testid') ||
      el.getAttribute('name') ||
      el.getAttribute('aria-label') ||
      ''
    )
  }

  const stemOf = (role: string): string => {
    switch (role) {
      case 'button':
      case 'summary':
        return 'btn'
      case 'a':
      case 'link':
        return 'lnk'
      case 'input:search':
      case 'searchbox':
        return 'srch'
      case 'input:checkbox':
      case 'checkbox':
        return 'chk'
      case 'input:radio':
      case 'radio':
        return 'rdo'
      case 'select':
      case 'combobox':
        return 'sel'
      case 'textarea':
        return 'txt'
      case 'switch':
        return 'sw'
      case 'tab':
        return 'tab'
      case 'menuitem':
        return 'mi'
      case 'option':
        return 'opt'
      default:
        return role.startsWith('input') || role === 'textbox' ? 'inp' : 'el'
    }
  }

  const slug = (name: string): string => {
    let result = ''
    let prevDash = false

    for (let i = 0; i < name.length && result.length < 24; i++) {
      const ch = name[i]
      if (/[a-zA-Z0-9]/.test(ch)) {
        result += ch.toLowerCase()
        prevDash = false
      } else if (!prevDash && result) {
        result += '-'
        prevDash = true
      }
    }

    return result.replace(/-+$/, '')
  }

  const anchorOf = (el: Element): string => {
    const landmark = el.closest(
      'main,nav,header,footer,aside,[role="main"],[role="navigation"],[role="banner"],' +
        '[role="contentinfo"],[role="complementary"],[role="search"],form[aria-label],section[aria-label]'
    )

    if (!landmark) {
      return 'root'
    }

    const named = landmark.getAttribute('aria-label') || ''
    return landmark.tagName.toLowerCase() + (named ? '#' + slug(named) : '')
  }

  const selectorFor = (el: Element): string => {
    if (el.id) {
      return '#' + cssEscape(el.id)
    }

    const testId = el.getAttribute('data-testid')
    return testId ? '[data-testid="' + cssEscape(testId) + '"]' : ''
  }

  const valueOf = (el: Element): string => {
    const control = el as HTMLInputElement
    const kind = (control.type || '').toLowerCase()

    if (kind === 'checkbox' || kind === 'radio') {
      return control.checked ? 'checked' : 'unchecked'
    }

    const role = el.getAttribute('role') || ''
    if (role === 'checkbox' || role === 'radio' || role === 'switch') {
      return el.getAttribute('aria-checked') === 'true' ? 'checked' : 'unchecked'
    }

    if (typeof control.value === 'string' && control.value) {
      return clamp(control.value, 60)
    }

    return ''
  }

  return {
    anchorOf,
    clamp,
    cssEscape,
    labelOf,
    selectorFor,
    slug,
    stableOf,
    stemOf,
    valueOf
  }
}
