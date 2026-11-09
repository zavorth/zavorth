import { beforeEach, describe, expect, it } from 'vitest'

import { identityKit } from './identity'
import { namingKit } from './naming'
import type { PreviewActBinding } from './types'

const createNaming = () => namingKit(document)

function createDomElement(html: string): Element {
  document.body.innerHTML = html
  return document.body.firstElementChild!
}

function createBinding(overrides: Partial<PreviewActBinding>): PreviewActBinding {
  return {
    el: document.body,
    label: '',
    name: '',
    off: false,
    path: 'root',
    ref: 'btn-x',
    role: 'button',
    stable: '',
    value: '',
    ...overrides
  }
}

beforeEach(() => {
  document.body.innerHTML = ''
})

describe('PreviewAct NamingKit: slug', () => {
  it('converts label into a human-readable slug', () => {
    const naming = createNaming()
    expect(naming.slug('Sign In')).toBe('sign-in')
    expect(naming.slug('  Add to cart!  ')).toBe('add-to-cart')
  })

  it('collapses runs of punctuation without consecutive hyphens', () => {
    const naming = createNaming()
    expect(naming.slug('Save — and / continue')).toBe('save-and-continue')
  })

  it('truncates to at most 24 characters without trailing dash', () => {
    const naming = createNaming()
    const result = naming.slug('Subscribe to our weekly newsletter for updates')
    expect(result.length).toBeLessThanOrEqual(24)
    expect(result.endsWith('-')).toBe(false)
  })

  it('returns empty string for punctuation-only names', () => {
    const naming = createNaming()
    expect(naming.slug('!!!')).toBe('')
  })
})

describe('PreviewAct NamingKit: stemOf', () => {
  it('assigns standard stems for interactive elements', () => {
    const { stemOf } = createNaming()
    expect(stemOf('button')).toBe('btn')
    expect(stemOf('a')).toBe('lnk')
    expect(stemOf('input:search')).toBe('srch')
    expect(stemOf('input:checkbox')).toBe('chk')
    expect(stemOf('select')).toBe('sel')
  })

  it('groups generic input fields under inp stem', () => {
    const { stemOf } = createNaming()
    expect(stemOf('input:email')).toBe('inp')
    expect(stemOf('input:date')).toBe('inp')
    expect(stemOf('textbox')).toBe('inp')
  })

  it('falls back to generic el stem for unmapped roles', () => {
    expect(createNaming().stemOf('marquee')).toBe('el')
  })
})

describe('PreviewAct NamingKit: labelOf', () => {
  it('prioritizes aria-label when present', () => {
    expect(createNaming().labelOf(createDomElement('<button aria-label="Close dialog">×</button>'))).toBe('Close dialog')
  })

  it('resolves aria-labelledby target text', () => {
    document.body.innerHTML = '<h2 id="t">Billing</h2><button aria-labelledby="t">→</button>'
    expect(createNaming().labelOf(document.querySelector('button')!)).toBe('Billing')
  })

  it('falls back through placeholder and title attributes', () => {
    expect(createNaming().labelOf(createDomElement('<input placeholder="Your email" />'))).toBe('Your email')
    expect(createNaming().labelOf(createDomElement('<a href="/x" title="Help"></a>'))).toBe('Help')
    expect(createNaming().labelOf(createDomElement('<button></button>'))).toBe('')
  })

  it('normalizes extra whitespace in element content', () => {
    expect(createNaming().labelOf(createDomElement('<button>\n  Save\n  changes\n</button>'))).toBe('Save changes')
  })
})

describe('PreviewAct NamingKit: selectorFor', () => {
  it('builds identity selector for element id and testid', () => {
    const { selectorFor } = createNaming()
    expect(selectorFor(createDomElement('<button id="save">S</button>'))).toBe('#save')
    expect(selectorFor(createDomElement('<button data-testid="save">S</button>'))).toBe('[data-testid="save"]')
    expect(selectorFor(createDomElement('<button class="btn primary">S</button>'))).toBe('')
  })
})

describe('PreviewAct NamingKit: valueOf', () => {
  it('extracts input control current value', () => {
    const input = createDomElement('<input value="shoes" />')
    expect(createNaming().valueOf(input)).toBe('shoes')
  })

  it('extracts checkbox boolean state as checked or unchecked', () => {
    const box = createDomElement('<input type="checkbox" />') as HTMLInputElement
    expect(createNaming().valueOf(box)).toBe('unchecked')
    box.checked = true
    expect(createNaming().valueOf(box)).toBe('checked')
  })

  it('reports checkbox state regardless of value attribute', () => {
    const box = createDomElement('<input type="checkbox" value="weekly" />') as HTMLInputElement
    box.checked = true
    expect(createNaming().valueOf(box)).toBe('checked')
  })

  it('extracts radio button state', () => {
    const radio = createDomElement('<input type="radio" name="plan" value="pro" />') as HTMLInputElement
    expect(createNaming().valueOf(radio)).toBe('unchecked')
  })
})

describe('PreviewAct NamingKit: anchorOf', () => {
  it('resolves closest landmark container', () => {
    document.body.innerHTML = '<nav><div><div><button>Home</button></div></div></nav>'
    expect(createNaming().anchorOf(document.querySelector('button')!)).toBe('nav')
  })

  it('distinguishes landmarks with aria-label', () => {
    document.body.innerHTML = '<nav aria-label="Primary nav"><button>Home</button></nav>'
    expect(createNaming().anchorOf(document.querySelector('button')!)).toBe('nav#primary-nav')
  })

  it('returns root when outside landmark containers', () => {
    expect(createNaming().anchorOf(createDomElement('<button>Home</button>'))).toBe('root')
  })
})

describe('PreviewAct IdentityKit: alike', () => {
  const { alike } = identityKit(createNaming())

  it('matches labels across badges and minor edits', () => {
    expect(alike('Inbox', 'Inbox (3)')).toBe(true)
    expect(alike('Save changes', 'Save your changes')).toBe(true)
  })

  it('distinguishes unrelated labels', () => {
    expect(alike('Sign in', 'Delete account')).toBe(false)
    expect(alike('Save', '')).toBe(false)
  })
})

describe('PreviewAct IdentityKit: affinity', () => {
  const { affinity } = identityKit(createNaming())

  it('returns maximum score for identical stable attributes', () => {
    expect(affinity(createBinding({ stable: 'save' }), createBinding({ stable: 'save' }))).toBe(1)
  })

  it('returns zero score for conflicting stable attributes', () => {
    expect(affinity(createBinding({ stable: 'save' }), createBinding({ stable: 'cancel' }))).toBe(0)
  })

  it('returns zero score across role changes', () => {
    const was = createBinding({ name: 'Save', role: 'button' })
    const now = createBinding({ name: 'Save', role: 'a' })
    expect(affinity(was, now)).toBe(0)
  })

  it('requires both name and path matching to clear confidence threshold', () => {
    const named = affinity(createBinding({ name: 'Save', path: 'main' }), createBinding({ name: 'Save', path: 'main' }))
    const placed = affinity(createBinding({ name: 'Save', path: 'main' }), createBinding({ name: 'Publish', path: 'main' }))
    expect(named).toBeGreaterThanOrEqual(0.6)
    expect(placed).toBeLessThan(0.6)
  })
})

describe('PreviewAct IdentityKit: coin', () => {
  const setupMint = () => {
    const { coin } = identityKit(createNaming())
    const coinedRegistry: Record<string, number> = {}
    return (role: string, name: string) => coin(coinedRegistry, role, name)
  }

  it('generates slugged handles according to role and label', () => {
    const coin = setupMint()
    expect(coin('button', 'Sign in')).toBe('btn-sign-in')
    expect(coin('input:email', 'Email')).toBe('inp-email')
  })

  it('disambiguates recurring handles with sequential indices', () => {
    const coin = setupMint()
    expect(coin('button', 'Edit')).toBe('btn-edit')
    expect(coin('button', 'Edit')).toBe('btn-edit-1')
    expect(coin('button', 'Edit')).toBe('btn-edit-2')
  })

  it('preserves uniqueness counter monotonicity across removals', () => {
    const coin = setupMint()
    coin('button', 'Edit')
    coin('button', 'Edit')
    expect(coin('button', 'Edit')).toBe('btn-edit-2')
  })

  it('generates role fallback when label is empty', () => {
    expect(setupMint()('button', '')).toBe('btn')
  })
})
