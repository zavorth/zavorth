/**
 * Test suite: StripVisibility
 * Sovereign Zavorth Desktop Verification Contract
 */
import { afterEach, describe, expect, it } from 'vitest'

import type { Contribution } from '@/contrib/types'
import { setTabStripDefault } from '@/store/tabstrip-prefs'

import { resolveTabStripVisible, type StripPane, tabStripVisibleForZone } from './strip-visibility'

const tile = (): StripPane => ({ collapsePane: false, placement: 'main' })
const workspace = (): StripPane => ({ collapsePane: false, placement: 'main', uncloseable: true })
const toolPanel = (): StripPane => ({ collapsePane: true, placement: 'bottom' })
const sideChrome = (): StripPane => ({ collapsePane: false, placement: 'right' })

describe('auto (no stored choice)', () => {
  it('gives a lone workspace no strip and a stack of two a strip', () => {
    expect(resolveTabStripVisible({ shown: [workspace()] })).toBe(false)
    expect(resolveTabStripVisible({ shown: [workspace(), sideChrome()] })).toBe(true)
  })

  it('leaves standing side chrome alone in its own zone', () => {
    expect(resolveTabStripVisible({ shown: [sideChrome()] })).toBe(false)
  })

  it('has nothing to draw for an empty zone', () => {
    expect(resolveTabStripVisible({ shown: [] })).toBe(false)
  })
})

describe('the stored choice', () => {
  it('overrides auto in both directions', () => {
    expect(resolveTabStripVisible({ mode: 'always', shown: [workspace()] })).toBe(true)
    expect(resolveTabStripVisible({ mode: 'never', shown: [workspace(), sideChrome()] })).toBe(false)
  })
})

describe('no dead zone', () => {
  it('keeps the strip for a lone closeable tile even when the zone says never', () => {
    expect(resolveTabStripVisible({ mode: 'never', shown: [tile()] })).toBe(true)
  })

  it('keeps the strip for a lone tool panel even when the zone says never', () => {
    expect(resolveTabStripVisible({ mode: 'never', shown: [toolPanel()] })).toBe(true)
  })

  it('still suppresses a zone that cannot strand anything', () => {
    expect(resolveTabStripVisible({ mode: 'never', shown: [workspace()] })).toBe(false)
    expect(resolveTabStripVisible({ mode: 'never', shown: [toolPanel(), toolPanel()] })).toBe(false)
    expect(resolveTabStripVisible({ mode: 'never', shown: [sideChrome()] })).toBe(false)
    expect(resolveTabStripVisible({ mode: 'never', shown: [sideChrome(), sideChrome()] })).toBe(false)
  })
})

describe('hiding a stack that has other processes', () => {
  it('honors never once a closeable tile has a neighbor to cycle to', () => {
    expect(resolveTabStripVisible({ mode: 'never', shown: [workspace(), tile()] })).toBe(false)
    expect(resolveTabStripVisible({ mode: 'never', shown: [tile(), tile()] })).toBe(false)
    expect(resolveTabStripVisible({ mode: 'never', shown: [workspace(), tile(), tile()] })).toBe(false)
  })

  it('leaves those same stacks alone on auto', () => {
    expect(resolveTabStripVisible({ shown: [workspace(), tile()] })).toBe(true)
    expect(resolveTabStripVisible({ shown: [tile(), tile()] })).toBe(true)
  })
})

describe('a full-page view', () => {
  it('suppresses the strip regardless of what the zone holds or says', () => {
    expect(resolveTabStripVisible({ headerVeto: true, mode: 'always', shown: [tile()] })).toBe(false)
    expect(resolveTabStripVisible({ headerVeto: true, shown: [workspace(), tile()] })).toBe(false)
  })
})

describe('a lone main tile beside another main zone', () => {
  it('keeps its strip on auto, and only on auto', () => {
    expect(resolveTabStripVisible({ shown: [workspace()], siblingMainZone: true })).toBe(true)
    expect(resolveTabStripVisible({ shown: [workspace()], siblingMainZone: false })).toBe(false)
    expect(resolveTabStripVisible({ shown: [sideChrome()], siblingMainZone: true })).toBe(false)
    expect(resolveTabStripVisible({ mode: 'never', shown: [workspace()], siblingMainZone: true })).toBe(false)
  })
})

describe('tabStripVisibleForZone', () => {
  const contributions: Record<string, Contribution> = {
    terminal: { area: 'panes', data: { placement: 'bottom' }, id: 'terminal', render: () => null, title: 'terminal' },
    'tile:a': { area: 'panes', data: { placement: 'main' }, id: 'tile:a', render: () => null, title: 'tile' },
    workspace: {
      area: 'panes',
      data: { placement: 'main', uncloseable: true },
      id: 'workspace',
      render: () => null,
      title: 'chat'
    }
  }

  const visible = (shown: string[], mode?: 'always' | 'never') =>
    tabStripVisibleForZone({
      active: shown[0],
      isCollapsePane: id => id === 'terminal',
      mode,
      paneFor: id => contributions[id],
      shown,
      siblingMainZone: false
    })

  afterEach(() => setTabStripDefault('auto'))

  it('reads placement, uncloseable and collapse off the contributions', () => {
    expect(visible(['workspace'])).toBe(false)
    expect(visible(['tile:a'], 'never')).toBe(true)
    expect(visible(['terminal'], 'never')).toBe(true)
  })

  it('defaults to the app default when the zone has no choice', () => {
    setTabStripDefault('always')
    expect(visible(['workspace'])).toBe(true)

    setTabStripDefault('never')
    expect(visible(['workspace', 'terminal'])).toBe(false)
  })

  it("lets a zone's own choice beat the app default", () => {
    setTabStripDefault('never')
    expect(visible(['workspace'], 'always')).toBe(true)

    setTabStripDefault('always')
    expect(visible(['workspace'], 'never')).toBe(false)
  })
})
