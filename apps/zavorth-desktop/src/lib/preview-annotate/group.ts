import type { ComposerReadyAnnotation } from './pack'

export interface AnnotateGroup {
  key: string
  items: ComposerReadyAnnotation[]
  label: string
}

const DOM_SEPARATOR = '>'

function parseSelectorSegments(selector: string): string[] {
  return selector.split(DOM_SEPARATOR).filter(Boolean)
}

function resolveAncestorPath(selector: string): string[] {
  const segments = parseSelectorSegments(selector)
  return segments.length > 1 ? segments.slice(0, -1) : segments
}

function extractPrefixAtDepth(segments: string[], depth: number): string {
  return segments.slice(0, depth).join(DOM_SEPARATOR)
}

export function annotateSplitDepth(selectors: readonly string[]): number {
  const ancestorPaths = selectors.map(resolveAncestorPath)

  if (ancestorPaths.length < 2) {
    return ancestorPaths[0]?.length ? 1 : 0
  }

  const minimumPathDepth = Math.min(...ancestorPaths.map(path => path.length))

  for (let currentDepth = 1; currentDepth <= minimumPathDepth; currentDepth += 1) {
    const uniquePrefixes = new Set(ancestorPaths.map(path => extractPrefixAtDepth(path, currentDepth)))
    if (uniquePrefixes.size > 1) {
      return currentDepth
    }
  }

  const hasLongerChildPaths = ancestorPaths.some(path => path.length > minimumPathDepth)
  return hasLongerChildPaths ? minimumPathDepth + 1 : minimumPathDepth
}

function createGroupLabel(prefixKey: string): string {
  const parts = parseSelectorSegments(prefixKey)
  return parts[parts.length - 1] || ''
}

function bucketAnnotationsByDepth(items: readonly ComposerReadyAnnotation[], depth: number): AnnotateGroup[] {
  const groupMap = new Map<string, AnnotateGroup>()

  for (let i = 0; i < items.length; i += 1) {
    const item = items[i]
    const ancestor = resolveAncestorPath(item.identity?.selector || '')
    const groupKey = extractPrefixAtDepth(ancestor, depth)
    const existingGroup = groupMap.get(groupKey)

    if (existingGroup) {
      existingGroup.items.push(item)
    } else {
      groupMap.set(groupKey, {
        items: [item],
        key: groupKey,
        label: createGroupLabel(groupKey)
      })
    }
  }

  return Array.from(groupMap.values())
}

function refineLargeGroups(groups: AnnotateGroup[], totalCount: number): AnnotateGroup[] {
  const maximumGroupThreshold = Math.max(2, Math.ceil(totalCount / 3))
  let activeGroups = groups

  for (let iteration = 0; iteration < totalCount; iteration += 1) {
    const oversizedGroup = activeGroups.find(grp => grp.items.length > maximumGroupThreshold)
    if (!oversizedGroup) {
      break
    }

    const subSelectors = oversizedGroup.items.map(item => item.identity?.selector || '')
    const deeperDepth = annotateSplitDepth(subSelectors)
    const partitioned = bucketAnnotationsByDepth(oversizedGroup.items, deeperDepth)

    if (partitioned.length < 2) {
      break
    }

    activeGroups = activeGroups.flatMap(grp => (grp === oversizedGroup ? partitioned : [grp]))
  }

  return activeGroups
}

export function groupAnnotations(items: readonly ComposerReadyAnnotation[]): AnnotateGroup[] {
  const anchoredItems = items.filter(item => Boolean(item.identity?.selector))
  const unanchoredItems = items.filter(item => !item.identity?.selector)

  const initialDepth = annotateSplitDepth(anchoredItems.map(item => item.identity?.selector || ''))
  const structuredGroups = refineLargeGroups(
    bucketAnnotationsByDepth(anchoredItems, initialDepth),
    anchoredItems.length
  )

  if (unanchoredItems.length > 0) {
    structuredGroups.push({ items: [...unanchoredItems], key: '', label: '' })
  }

  return structuredGroups
}
