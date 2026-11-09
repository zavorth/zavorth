import { afterEach, beforeAll, describe, expect, it } from 'vitest'

import { registry } from '@/contrib/registry'
import { $routeTiles, closeRouteTile, openRouteTile } from '@/store/route-tiles'

import { watchRouteTiles } from './route-tile'

const resolvePaneTitleByPath = (path: string) =>
  registry.getArea('panes').find(contribution => contribution.id === `route-tile:${path}`)?.title

beforeAll(() => {
  watchRouteTiles()
})

afterEach(() => {
  for (const activeTile of $routeTiles.get()) {
    closeRouteTile(activeTile.path)
  }
})

describe('Route Tile Title Sync', () => {
  it('refreshes the tile title when its route registers after the tile opened', () => {
    openRouteTile('/late-atlas')
    expect(resolvePaneTitleByPath('/late-atlas')).toBe('Late Atlas')

    const disposeHandle = registry.register({
      area: 'routes',
      id: 'late-atlas:page',
      title: 'Atlas of Everything',
      data: { path: '/late-atlas' },
      render: () => null
    })

    expect(resolvePaneTitleByPath('/late-atlas')).toBe('Atlas of Everything')
    disposeHandle()
  })
})
