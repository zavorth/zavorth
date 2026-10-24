export type Orientation = 'row' | 'column'

export type TabStripMode = 'always' | 'never'

export interface SplitNode {
  type: 'split'
  id: string
  orientation: Orientation
  children: LayoutNode[]
  weights: number[]
}

export interface GroupNode {
  type: 'group'
  id: string
  panes: string[]
  active: string
  minimized?: boolean
  tabStrip?: TabStripMode
}

export type LayoutNode = SplitNode | GroupNode

export type DropPosition = 'center' | 'left' | 'right' | 'top' | 'bottom'

export type RootEdge = 'left' | 'right' | 'top' | 'bottom'

let sequenceCounter = 0

export const nodeId = (prefix: string): string =>
  `${prefix}-${Date.now().toString(36)}-${(sequenceCounter++).toString(36)}`

export const group = (
  panes: string[],
  options?: Partial<Omit<GroupNode, 'type' | 'panes'>>
): GroupNode => ({
  type: 'group',
  id: options?.id ?? nodeId('g'),
  panes,
  active: options?.active ?? panes[0] ?? '',
  minimized: options?.minimized,
  tabStrip: options?.tabStrip
})

export const split = (
  orientation: Orientation,
  children: LayoutNode[],
  weights?: number[],
  id?: string
): SplitNode => ({
  type: 'split',
  id: id ?? nodeId('s'),
  orientation,
  children,
  weights: weights ?? children.map(() => 1)
})

export function findGroup(node: LayoutNode, groupId: string): GroupNode | null {
  if (node.type === 'group') {
    return node.id === groupId ? node : null
  }

  for (const child of node.children) {
    const match = findGroup(child, groupId)
    if (match) {
      return match
    }
  }

  return null
}

export function findGroupOfPane(node: LayoutNode, paneId: string): GroupNode | null {
  if (node.type === 'group') {
    return node.panes.includes(paneId) ? node : null
  }

  for (const child of node.children) {
    const match = findGroupOfPane(child, paneId)
    if (match) {
      return match
    }
  }

  return null
}

export function allPaneIds(node: LayoutNode): string[] {
  if (node.type === 'group') {
    return [...node.panes]
  }
  return node.children.flatMap(allPaneIds)
}

export function findParentSplit(node: LayoutNode, childId: string): SplitNode | null {
  if (node.type !== 'split') {
    return null
  }

  if (node.children.some(child => child.id === childId)) {
    return node
  }

  for (const child of node.children) {
    const match = findParentSplit(child, childId)
    if (match) {
      return match
    }
  }

  return null
}

export function normalize(node: LayoutNode): LayoutNode | null {
  if (node.type === 'group') {
    if (node.panes.length === 0) {
      return null
    }

    const active = node.panes.includes(node.active) ? node.active : node.panes[0]
    if (active === node.active) {
      return node
    }

    return { ...node, active }
  }

  const normalizedChildren: LayoutNode[] = []
  const normalizedWeights: number[] = []

  node.children.forEach((child, index) => {
    const normalizedChild = normalize(child)
    if (!normalizedChild) {
      return
    }

    const currentWeight = node.weights[index] ?? 1

    if (normalizedChild.type === 'split' && normalizedChild.orientation === node.orientation) {
      const nestedSum = normalizedChild.weights.reduce((acc, w) => acc + w, 0) || 1
      normalizedChild.children.forEach((grandchild, gIdx) => {
        normalizedChildren.push(grandchild)
        const childRatio = (normalizedChild.weights[gIdx] ?? 1) / nestedSum
        normalizedWeights.push(currentWeight * childRatio)
      })
      return
    }

    normalizedChildren.push(normalizedChild)
    normalizedWeights.push(currentWeight)
  })

  if (normalizedChildren.length === 0) {
    return null
  }

  if (normalizedChildren.length === 1) {
    return normalizedChildren[0]
  }

  return {
    ...node,
    children: normalizedChildren,
    weights: normalizedWeights
  }
}

export function removePane(node: LayoutNode, paneId: string): LayoutNode | null {
  const traverse = (target: LayoutNode): LayoutNode => {
    if (target.type === 'group') {
      const index = target.panes.indexOf(paneId)
      if (index === -1) {
        return target
      }

      const nextPanes = target.panes.filter(id => id !== paneId)
      let nextActive = target.active

      if (target.active === paneId) {
        const fallbackIdx = Math.min(index, nextPanes.length - 1)
        nextActive = nextPanes[fallbackIdx] ?? ''
      }

      return {
        ...target,
        panes: nextPanes,
        active: nextActive
      }
    }

    return {
      ...target,
      children: target.children.map(traverse)
    }
  }

  return normalize(traverse(node))
}

export function insertAtGroup(
  node: LayoutNode,
  targetGroupId: string,
  paneId: string,
  pos: DropPosition,
  before?: null | string,
  activate: boolean = true,
  edgeWeights?: readonly [number, number]
): LayoutNode | null {
  const traverse = (target: LayoutNode): LayoutNode => {
    if (target.type === 'group') {
      if (target.id !== targetGroupId) {
        return target
      }

      if (pos === 'center') {
        const targetIndex = before ? target.panes.indexOf(before) : -1
        const updatedPanes =
          targetIndex >= 0
            ? [...target.panes.slice(0, targetIndex), paneId, ...target.panes.slice(targetIndex)]
            : [...target.panes, paneId]

        const updatedActive = activate || target.panes.length === 0 ? paneId : target.active

        return {
          ...target,
          panes: updatedPanes,
          active: updatedActive
        }
      }

      const orientation: Orientation = pos === 'left' || pos === 'right' ? 'row' : 'column'
      const isLeading = pos === 'left' || pos === 'top'
      const incomingGroup = group([paneId])
      const splitChildren = isLeading ? [incomingGroup, target] : [target, incomingGroup]
      const [anchorWeight, incomingWeight] = edgeWeights ?? [1, 1]
      const weights = isLeading ? [incomingWeight, anchorWeight] : [anchorWeight, incomingWeight]

      return split(orientation, splitChildren, weights)
    }

    return {
      ...target,
      children: target.children.map(traverse)
    }
  }

  return normalize(traverse(node))
}

function computeShapeSignature(node: LayoutNode): string {
  if (node.type === 'group') {
    return node.panes.length > 0 ? `[${node.panes.join(',')}]` : ''
  }

  const childSignatures = node.children.map(computeShapeSignature).filter(Boolean)
  if (childSignatures.length === 0) {
    return ''
  }

  return childSignatures.length === 1
    ? childSignatures[0]
    : `${node.orientation}(${childSignatures.join('|')})`
}

export function movePane(
  root: LayoutNode,
  paneId: string,
  target: { groupId: string; pos: DropPosition; before?: null | string }
): LayoutNode {
  const originGroup = findGroupOfPane(root, paneId)
  if (originGroup && originGroup.id === target.groupId && originGroup.panes.length === 1) {
    return root
  }

  const treeWithoutPane = removePane(root, paneId)
  if (!treeWithoutPane) {
    return root
  }

  if (!findGroup(treeWithoutPane, target.groupId)) {
    return root
  }

  const nextTree = insertAtGroup(treeWithoutPane, target.groupId, paneId, target.pos, target.before) ?? root
  return computeShapeSignature(nextTree) === computeShapeSignature(root) ? root : nextTree
}

export function movePanes(
  root: LayoutNode,
  paneIds: readonly string[],
  target: { groupId: string; pos: DropPosition; before?: null | string },
  activeId: string = paneIds[0] ?? ''
): LayoutNode {
  if (paneIds.length <= 1) {
    return paneIds.length === 1 ? movePane(root, paneIds[0], target) : root
  }

  let workingTree: LayoutNode | null = root
  for (const id of paneIds) {
    if (!workingTree) break
    workingTree = removePane(workingTree, id)
  }

  if (!workingTree || !findGroup(workingTree, target.groupId)) {
    return root
  }

  const leadPane = paneIds[0]
  let resultTree: LayoutNode | null = insertAtGroup(
    workingTree,
    target.groupId,
    leadPane,
    target.pos,
    target.before
  )

  for (let idx = 1; resultTree && idx < paneIds.length; idx++) {
    const parent = findGroupOfPane(resultTree, leadPane)
    if (!parent) {
      return root
    }

    const insertionPoint = target.pos === 'center' ? (target.before ?? null) : null
    resultTree = insertAtGroup(resultTree, parent.id, paneIds[idx], 'center', insertionPoint, false)
  }

  if (!resultTree) {
    return root
  }

  const finalGroup = findGroupOfPane(resultTree, leadPane)
  if (finalGroup && finalGroup.panes.includes(activeId)) {
    resultTree = setActivePane(resultTree, finalGroup.id, activeId)
  }

  return computeShapeSignature(resultTree) === computeShapeSignature(root) ? root : resultTree
}

export function groupLeafIds(node: LayoutNode): string[] {
  return node.type === 'group' ? [node.id] : node.children.flatMap(groupLeafIds)
}

function areSetsIdentical(ids: string[], set: Set<string>): boolean {
  return ids.length === set.size && ids.every(id => set.has(id))
}

function findSubtreeCover(node: LayoutNode, set: Set<string>): LayoutNode | null {
  if (areSetsIdentical(groupLeafIds(node), set)) {
    return node
  }

  if (node.type === 'split') {
    for (const child of node.children) {
      const match = findSubtreeCover(child, set)
      if (match) {
        return match
      }
    }
  }

  return null
}

export function mergeZonesWithPane(
  root: LayoutNode,
  groupIds: string[],
  paneId: string | readonly string[]
): LayoutNode | null {
  const incomingPaneIds = typeof paneId === 'string' ? [paneId] : [...paneId]
  const targetGroupSet = new Set(groupIds)

  if (targetGroupSet.size <= 1 || !findSubtreeCover(root, targetGroupSet)) {
    return null
  }

  const panesInsideSet: string[] = []
  const collectPanes = (n: LayoutNode): void => {
    if (n.type === 'group') {
      if (targetGroupSet.has(n.id)) {
        panesInsideSet.push(...n.panes.filter(p => !incomingPaneIds.includes(p)))
      }
    } else {
      n.children.forEach(collectPanes)
    }
  }

  collectPanes(root)

  let cleanTree = root
  for (const id of incomingPaneIds) {
    const origin = findGroupOfPane(cleanTree, id)
    if (origin && !targetGroupSet.has(origin.id)) {
      cleanTree = removePane(cleanTree, id) ?? cleanTree
    }
  }

  const mergedGroupNode = group([...incomingPaneIds, ...panesInsideSet])

  const replaceTargetTree = (n: LayoutNode): LayoutNode => {
    if (areSetsIdentical(groupLeafIds(n), targetGroupSet)) {
      return mergedGroupNode
    }

    return n.type === 'split' ? { ...n, children: n.children.map(replaceTargetTree) } : n
  }

  return normalize(replaceTargetTree(cleanTree))
}

function updateGroupsRecursively(node: LayoutNode, updater: (g: GroupNode) => GroupNode): LayoutNode {
  return node.type === 'group'
    ? updater(node)
    : { ...node, children: node.children.map(child => updateGroupsRecursively(child, updater)) }
}

export function setActivePane(root: LayoutNode, groupId: string, paneId: string): LayoutNode {
  return updateGroupsRecursively(root, g =>
    g.id === groupId && g.panes.includes(paneId) ? { ...g, active: paneId } : g
  )
}

export function reorderPanesInGroup(
  root: LayoutNode,
  groupId: string,
  paneIds: readonly string[],
  toIndex: number
): LayoutNode {
  return updateGroupsRecursively(root, g => {
    if (g.id !== groupId || !paneIds.every(id => g.panes.includes(id))) {
      return g
    }

    const remainingPanes = g.panes.filter(id => !paneIds.includes(id))
    const clampedIndex = Math.max(0, Math.min(remainingPanes.length, toIndex))
    const rearranged = [
      ...remainingPanes.slice(0, clampedIndex),
      ...paneIds,
      ...remainingPanes.slice(clampedIndex)
    ]

    return { ...g, panes: rearranged }
  })
}

export function setGroupMinimized(root: LayoutNode, groupId: string, minimized: boolean): LayoutNode {
  return updateGroupsRecursively(root, g => (g.id === groupId ? { ...g, minimized } : g))
}

export function setGroupTabStrip(
  root: LayoutNode,
  groupId: string,
  tabStrip: TabStripMode | undefined
): LayoutNode {
  return updateGroupsRecursively(root, g => (g.id === groupId ? { ...g, tabStrip } : g))
}

export function mirrorTreeHorizontal(root: LayoutNode): LayoutNode {
  if (root.type === 'group') {
    return root
  }

  const mirroredChildren = root.children.map(mirrorTreeHorizontal)

  return root.orientation === 'row'
    ? {
        ...root,
        children: [...mirroredChildren].reverse(),
        weights: [...root.weights].reverse()
      }
    : {
        ...root,
        children: mirroredChildren
      }
}

export function setSplitWeights(root: LayoutNode, splitId: string, weights: number[]): LayoutNode {
  if (root.type === 'split') {
    if (root.id === splitId) {
      return { ...root, weights }
    }

    return {
      ...root,
      children: root.children.map(child => setSplitWeights(child, splitId, weights))
    }
  }

  return root
}

export function migratePersistedTree(node: LayoutNode): LayoutNode {
  if (node.type === 'group') {
    const { headerHidden: _ignoredHeaderHidden, ...cleanGroup } = node as GroupNode & {
      headerHidden?: unknown
    }
    const tabStrip =
      cleanGroup.tabStrip === 'always' || cleanGroup.tabStrip === 'never'
        ? cleanGroup.tabStrip
        : undefined

    return _ignoredHeaderHidden === undefined && cleanGroup.tabStrip === tabStrip
      ? node
      : { ...cleanGroup, tabStrip }
  }

  return {
    ...node,
    children: node.children.map(migratePersistedTree)
  }
}

export function isLayoutNode(value: unknown): value is LayoutNode {
  if (!value || typeof value !== 'object') {
    return false
  }

  const candidate = value as Record<string, unknown>

  if (candidate.type === 'group') {
    return (
      typeof candidate.id === 'string' &&
      Array.isArray(candidate.panes) &&
      candidate.panes.every(item => typeof item === 'string') &&
      typeof candidate.active === 'string'
    )
  }

  if (candidate.type === 'split') {
    return (
      typeof candidate.id === 'string' &&
      (candidate.orientation === 'row' || candidate.orientation === 'column') &&
      Array.isArray(candidate.children) &&
      candidate.children.length > 0 &&
      candidate.children.every(isLayoutNode) &&
      Array.isArray(candidate.weights) &&
      candidate.weights.length === candidate.children.length &&
      candidate.weights.every(weight => typeof weight === 'number' && Number.isFinite(weight) && weight > 0)
    )
  }

  return false
}
