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
  const cssEscape = (rawText: string): string =>
    typeof CSS !== 'undefined' && CSS.escape ? CSS.escape(rawText) : rawText.replace(/["\\]/g, '\\$&')

  const clamp = (rawText: string, maxLen: number): string =>
    rawText.length > maxLen ? rawText.slice(0, maxLen - 1) + '…' : rawText

  const labelOf = (element: Element): string => {
    const directAria = element.getAttribute('aria-label')
    if (directAria) {
      return clamp(directAria, 80)
    }

    const ariaLabelledById = element.getAttribute('aria-labelledby')
    const referencedElement = ariaLabelledById ? doc.getElementById(ariaLabelledById) : null
    const aggregatedText = ((referencedElement || element).textContent || '').trim().replace(/\s+/g, ' ')

    if (aggregatedText) {
      return clamp(aggregatedText, 80)
    }

    const fallbackAttributes = ['placeholder', 'title', 'alt', 'name', 'value']
    for (let i = 0; i < fallbackAttributes.length; i += 1) {
      const attrVal = element.getAttribute(fallbackAttributes[i])
      if (attrVal) {
        return clamp(attrVal, 80)
      }
    }

    return ''
  }

  const stableOf = (element: Element): string =>
    element.id ||
    element.getAttribute('data-testid') ||
    element.getAttribute('name') ||
    element.getAttribute('aria-label') ||
    ''

  const stemOf = (elementRole: string): string => {
    if (elementRole === 'button' || elementRole === 'summary') {
      return 'btn'
    }
    if (elementRole === 'a' || elementRole === 'link') {
      return 'lnk'
    }
    if (elementRole === 'input:search' || elementRole === 'searchbox') {
      return 'srch'
    }
    if (elementRole === 'input:checkbox' || elementRole === 'checkbox') {
      return 'chk'
    }
    if (elementRole === 'input:radio' || elementRole === 'radio') {
      return 'rdo'
    }
    if (elementRole === 'select' || elementRole === 'combobox') {
      return 'sel'
    }
    if (elementRole === 'textarea') {
      return 'txt'
    }
    if (elementRole === 'switch') {
      return 'sw'
    }
    if (elementRole === 'tab' || elementRole === 'menuitem' || elementRole === 'option') {
      return elementRole === 'menuitem' ? 'mi' : elementRole === 'option' ? 'opt' : 'tab'
    }

    return elementRole.indexOf('input') === 0 || elementRole === 'textbox' ? 'inp' : 'el'
  }

  const slug = (rawTitle: string): string => {
    let result = ''
    let isPreviousDash = false

    for (let index = 0; index < rawTitle.length && result.length < 24; index += 1) {
      const char = rawTitle[index]
      if (/[a-zA-Z0-9]/.test(char)) {
        result += char.toLowerCase()
        isPreviousDash = false
      } else if (!isPreviousDash && result.length > 0) {
        result += '-'
        isPreviousDash = true
      }
    }

    return result.replace(/-+$/, '')
  }

  const anchorOf = (element: Element): string => {
    const parentContainer = element.closest(
      'main,nav,header,footer,aside,[role="main"],[role="navigation"],[role="banner"],' +
        '[role="contentinfo"],[role="complementary"],[role="search"],form[aria-label],section[aria-label]'
    )

    if (!parentContainer) {
      return 'root'
    }

    const explicitLabel = parentContainer.getAttribute('aria-label') || ''
    return parentContainer.tagName.toLowerCase() + (explicitLabel ? '#' + slug(explicitLabel) : '')
  }

  const selectorFor = (element: Element): string => {
    if (element.id) {
      return '#' + cssEscape(element.id)
    }

    const testIdentity = element.getAttribute('data-testid')
    return testIdentity ? '[data-testid="' + cssEscape(testIdentity) + '"]' : ''
  }

  const valueOf = (element: Element): string => {
    const formInput = element as HTMLInputElement
    const inputType = (formInput.type || '').toLowerCase()

    if (inputType === 'checkbox' || inputType === 'radio') {
      return formInput.checked ? 'checked' : 'unchecked'
    }

    const roleName = element.getAttribute('role') || ''
    if (roleName === 'checkbox' || roleName === 'radio' || roleName === 'switch') {
      return element.getAttribute('aria-checked') === 'true' ? 'checked' : 'unchecked'
    }

    if (typeof formInput.value === 'string' && formInput.value) {
      return clamp(formInput.value, 60)
    }

    return ''
  }

  return { anchorOf, clamp, cssEscape, labelOf, selectorFor, slug, stableOf, stemOf, valueOf }
}
