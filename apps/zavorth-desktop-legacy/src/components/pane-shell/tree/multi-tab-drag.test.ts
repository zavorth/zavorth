import { describe, expect, it } from 'vitest'
import {
  findGroup,
  findGroupOfPane,
  group,
  mergeZonesWithPane,
  movePanes,
  reorderPanesInGroup,
  split
} from './model'
import {
  $tabSelection,
  clearTabSelection,
  selectionFor,
  selectTabRange,
  toggleTabSelected
} from './tab-selection'

describe('PaneShellMultiTabDragOperations', () => {
  describe('movePanes batch migration', () => {
    it('relocates selected panes into target group maintaining relative sequence', () => {
      const sourceTree = split('row', [
        group(['a', 'b', 'c'], { active: 'a', id: 'left' }),
        group(['x', 'y'], { active: 'x', id: 'right' })
      ])

      const resultTree = movePanes(
        sourceTree,
        ['a', 'c'],
        { before: 'y', groupId: 'right', pos: 'center' },
        'c'
      )
      const targetGroup = findGroup(resultTree, 'right')

      expect(targetGroup).toMatchObject({ panes: ['x', 'a', 'c', 'y'], active: 'c' })
      expect(findGroup(resultTree, 'left')).toMatchObject({ panes: ['b'] })
    })

    it('creates a single unified split when dropping multiple panes along a boundary edge', () => {
      const sourceTree = split('row', [
        group(['a', 'b', 'c'], { active: 'a', id: 'left' }),
        group(['x'], { active: 'x', id: 'right' })
      ])

      const resultTree = movePanes(
        sourceTree,
        ['b', 'c'],
        { groupId: 'right', pos: 'bottom' },
        'b'
      )
      const targetGroup = findGroupOfPane(resultTree, 'b')

      expect(targetGroup).toMatchObject({ panes: ['b', 'c'], active: 'b' })
      expect(findGroupOfPane(resultTree, 'c')).toBe(targetGroup)
      expect(findGroup(resultTree, 'left')).toMatchObject({ panes: ['a'] })
    })

    it('collapses emptied origin group when all members are migrated', () => {
      const sourceTree = split('row', [
        group(['a', 'b'], { active: 'a', id: 'left' }),
        group(['x'], { active: 'x', id: 'right' })
      ])

      const resultTree = movePanes(
        sourceTree,
        ['a', 'b'],
        { groupId: 'right', pos: 'center' },
        'a'
      )

      expect(resultTree).toMatchObject({
        type: 'group',
        panes: ['x', 'a', 'b'],
        active: 'a'
      })
    })

    it('preserves layout invariant if target group is fully dissolved during removal', () => {
      const sourceTree = split('row', [
        group(['a', 'b'], { active: 'a', id: 'left' }),
        group(['x'], { active: 'x', id: 'right' })
      ])

      expect(
        movePanes(sourceTree, ['x', 'a'], { groupId: 'right', pos: 'center' }, 'x')
      ).toBe(sourceTree)
    })

    it('gracefully degrades to single-tab relocation semantics when provided one id', () => {
      const sourceTree = split('row', [
        group(['a', 'b'], { active: 'a', id: 'left' }),
        group(['x'], { active: 'x', id: 'right' })
      ])

      const resultTree = movePanes(sourceTree, ['b'], { groupId: 'right', pos: 'center' })

      expect(findGroup(resultTree, 'right')).toMatchObject({
        panes: ['x', 'b'],
        active: 'b'
      })
    })
  })

  describe('reorderPanesInGroup', () => {
    it('shifts selected items together to insertion index while preserving order', () => {
      const initialGroup = group(['a', 'b', 'c', 'd'], { active: 'a', id: 'g' })

      expect(reorderPanesInGroup(initialGroup, 'g', ['a', 'c'], 2)).toMatchObject({
        panes: ['b', 'd', 'a', 'c']
      })
    })

    it('safely rejects operation when any referenced pane id is invalid', () => {
      const initialGroup = group(['a', 'b'], { active: 'a', id: 'g' })

      expect(reorderPanesInGroup(initialGroup, 'g', ['a', 'ghost'], 0)).toBe(initialGroup)
    })
  })

  describe('mergeZonesWithPane', () => {
    it('combines rectangular spans into single contiguous zone indexed by pane sequence', () => {
      const tree = split('row', [
        group(['a', 'b'], { active: 'a', id: 'left' }),
        split('column', [
          group(['x'], { active: 'x', id: 'mid' }),
          group(['y'], { active: 'y', id: 'right' })
        ])
      ])

      const merged = mergeZonesWithPane(tree, ['mid', 'right'], ['a', 'b'])

      expect(merged).toMatchObject({ type: 'group', panes: ['a', 'b', 'x', 'y'] })
    })

    it('returns null when requested zone selection does not form a contiguous rectangle', () => {
      const tree = split('row', [
        group(['a', 'b'], { active: 'a', id: 'left' }),
        group(['x'], { active: 'x', id: 'mid' }),
        group(['y'], { active: 'y', id: 'right' })
      ])

      expect(mergeZonesWithPane(tree, ['mid', 'right'], ['a', 'b'])).toBeNull()
    })
  })

  describe('tab selection model', () => {
    it('toggles selection with anchor preservation and dissolves when count <= 1', () => {
      clearTabSelection()
      toggleTabSelected('g', 'c', 'a')

      expect(Array.from($tabSelection.get()!.ids).sort()).toEqual(['a', 'c'])

      toggleTabSelected('g', 'c', 'a')
      expect($tabSelection.get()).toBeNull()
    })

    it('calculates contiguous range selection from established anchor', () => {
      clearTabSelection()

      const tabs = ['a', 'b', 'c', 'd']
      selectTabRange('g', tabs, 'c', 'a')

      expect(selectionFor('g', tabs, 'b')).toEqual(['a', 'b', 'c'])

      selectTabRange('g', tabs, 'd', 'a')
      expect(selectionFor('g', tabs, 'd')).toEqual(['a', 'b', 'c', 'd'])
    })

    it('filters out obsolete pane identifiers and scopes selection strictly to matching group', () => {
      clearTabSelection()
      toggleTabSelected('g', 'b', 'a')
      toggleTabSelected('g', 'c', 'a')

      expect(selectionFor('g', ['a', 'b', 'c', 'd'], 'd')).toBeNull()
      expect(selectionFor('g', ['b', 'c', 'd'], 'b')).toEqual(['b', 'c'])
      expect(selectionFor('other', ['b', 'c'], 'b')).toBeNull()

      clearTabSelection()
    })
  })
})
