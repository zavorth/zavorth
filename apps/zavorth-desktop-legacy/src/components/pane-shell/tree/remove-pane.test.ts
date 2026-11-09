import { describe, expect, it } from 'vitest'
import { findGroup, group, removePane, split } from './model'

describe('removePane neighbor selection logic', () => {
  it('advances active focus to adjacent right tab when removing active intermediate tab', () => {
    const initialGroup = group(['a', 'b', 'c'], { active: 'b', id: 'g' })
    const result = removePane(initialGroup, 'b')

    expect(result).toMatchObject({ type: 'group', panes: ['a', 'c'], active: 'c' })
  })

  it('advances to subsequent tab when removing initial active tab', () => {
    const initialGroup = group(['a', 'b', 'c'], { active: 'a', id: 'g' })
    const result = removePane(initialGroup, 'a')

    expect(result).toMatchObject({ type: 'group', panes: ['b', 'c'], active: 'b' })
  })

  it('selects preceding left neighbor when closing terminal active tab', () => {
    const initialGroup = group(['a', 'b', 'c'], { active: 'c', id: 'g' })
    const result = removePane(initialGroup, 'c')

    expect(result).toMatchObject({ type: 'group', panes: ['a', 'b'], active: 'b' })
  })

  it('preserves existing active tab selection when removing non-active tab', () => {
    const initialGroup = group(['a', 'b', 'c'], { active: 'c', id: 'g' })
    const result = removePane(initialGroup, 'b')

    expect(result).toMatchObject({ type: 'group', panes: ['a', 'c'], active: 'c' })
  })

  it('propagates removal through nested split hierarchies cleanly', () => {
    const compositeTree = split('row', [
      group(['workspace'], { active: 'workspace', id: 'main' }),
      group(['tile:1', 'tile:2', 'tile:3'], { active: 'tile:2', id: 'stack' })
    ])

    const result = removePane(compositeTree, 'tile:2')
    const stackGroup = result ? findGroup(result, 'stack') : null

    expect(stackGroup).toMatchObject({ panes: ['tile:1', 'tile:3'], active: 'tile:3' })
  })
})
