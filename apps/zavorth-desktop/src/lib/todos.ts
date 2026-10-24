export type TodoStatus = 'pending' | 'in_progress' | 'completed' | 'cancelled'

export interface TodoItem {
  content: string
  id: string
  parent?: string
  status: TodoStatus
}

export interface TodoPatch {
  content?: string
  id: string
  status: TodoStatus
}

const ALL_VALID_STATUSES: readonly TodoStatus[] = ['pending', 'in_progress', 'completed', 'cancelled']

export const isTodoToolName = (toolName: unknown): boolean => toolName === 'todo_list' || toolName === 'todo'

const isObjectRecord = (val: unknown): val is Record<string, unknown> =>
  Boolean(val && typeof val === 'object' && !Array.isArray(val))

const isValidStatus = (val: unknown): val is TodoStatus =>
  (ALL_VALID_STATUSES as readonly string[]).includes(val as string)

function parseItemsFromRawArray(array: unknown[]): TodoItem[] {
  return array.flatMap(item => {
    if (!isObjectRecord(item) || !isValidStatus(item.status)) {
      return []
    }

    const itemId = String(item.id ?? '').trim()
    const contentText = String(item.content ?? '').trim()
    const parentId = String(item.parent ?? '').trim()

    return itemId && contentText
      ? [
          {
            content: contentText,
            id: itemId,
            status: item.status,
            ...(parentId && parentId !== itemId ? { parent: parentId } : {})
          }
        ]
      : []
  })
}

function parsePatchesFromRawArray(array: unknown[]): TodoPatch[] {
  return array.flatMap(item => {
    if (!isObjectRecord(item) || !isValidStatus(item.status)) {
      return []
    }

    const id = String(item.id ?? '').trim()
    if (!id) {
      return []
    }

    const content = String(item.content ?? '').trim()
    return content ? [{ content, id, status: item.status }] : [{ id, status: item.status }]
  })
}

function parseTodosInternal(val: unknown, currentDepth: number): TodoItem[] | null {
  if (currentDepth > 2) {
    return null
  }

  if (Array.isArray(val)) {
    return parseItemsFromRawArray(val)
  }

  if (typeof val === 'string' && val.trim()) {
    try {
      return parseTodosInternal(JSON.parse(val), currentDepth + 1)
    } catch {
      return null
    }
  }

  if (isObjectRecord(val) && Object.hasOwn(val, 'todos')) {
    return parseTodosInternal(val.todos, currentDepth + 1)
  }

  return null
}

export const parseTodos = (val: unknown): TodoItem[] | null => parseTodosInternal(val, 0)

export function todoTree(todos: readonly TodoItem[]): [TodoItem, number][] {
  const allIds = new Set(todos.map(t => t.id))
  const childrenMap = new Map<string, TodoItem[]>()
  const rootItems: TodoItem[] = []

  for (const item of todos) {
    if (item.parent && allIds.has(item.parent) && item.parent !== item.id) {
      let list = childrenMap.get(item.parent)
      if (!list) {
        list = []
        childrenMap.set(item.parent, list)
      }
      list.push(item)
    } else {
      rootItems.push(item)
    }
  }

  const flattenedResult: [TodoItem, number][] = []
  const visitedIds = new Set<string>()

  const traverseDfs = (node: TodoItem, depth: number) => {
    if (visitedIds.has(node.id)) {
      return
    }

    visitedIds.add(node.id)
    flattenedResult.push([node, depth])

    for (const child of childrenMap.get(node.id) ?? []) {
      traverseDfs(child, depth + 1)
    }
  }

  for (const root of rootItems) {
    traverseDfs(root, 0)
  }

  for (const item of todos) {
    if (!visitedIds.has(item.id)) {
      visitedIds.add(item.id)
      flattenedResult.push([item, 0])
    }
  }

  return flattenedResult
}

function parsePatchInternal(val: unknown, depth: number): TodoPatch[] | null {
  if (depth > 2) {
    return null
  }

  if (Array.isArray(val)) {
    return parsePatchesFromRawArray(val)
  }

  if (typeof val === 'string' && val.trim()) {
    try {
      return parsePatchInternal(JSON.parse(val), depth + 1)
    } catch {
      return null
    }
  }

  if (isObjectRecord(val) && Object.hasOwn(val, 'todos')) {
    return parsePatchInternal(val.todos, depth + 1)
  }

  return null
}

export const parseTodoPatch = (val: unknown): TodoPatch[] | null => parsePatchInternal(val, 0)

export const todoArgsWantMerge = (args: unknown): boolean => isObjectRecord(args) && args.merge === true

export function mergeTodoItems(current: readonly TodoItem[], patch: readonly TodoPatch[]): TodoItem[] {
  const mergedList = current.map(item => ({ ...item }))
  const positionById = new Map(mergedList.map((item, index) => [item.id, index]))

  for (const patchItem of patch) {
    const existingIndex = positionById.get(patchItem.id)

    if (existingIndex === undefined) {
      mergedList.push({
        content: patchItem.content?.trim() || '(no description)',
        id: patchItem.id,
        status: patchItem.status
      })
      positionById.set(patchItem.id, mergedList.length - 1)
      continue
    }

    if (patchItem.content) {
      mergedList[existingIndex].content = patchItem.content
    }

    mergedList[existingIndex].status = patchItem.status
  }

  return mergedList
}

export function nextTodosFromToolEvent(
  current: readonly TodoItem[],
  payload: { args?: unknown; arguments?: unknown; result?: unknown; todos?: unknown }
): TodoItem[] | null {
  const directResult = parseTodos(payload.todos) ?? parseTodos(payload.result)
  if (directResult) {
    return directResult
  }

  const argumentsPayload = payload.args ?? payload.arguments

  if (todoArgsWantMerge(argumentsPayload)) {
    const parsedPatch = parseTodoPatch(argumentsPayload)
    return parsedPatch && parsedPatch.length > 0 ? mergeTodoItems(current, parsedPatch) : null
  }

  return parseTodos(argumentsPayload)
}

function parseRevisionInternal(val: unknown, depth: number): number | null {
  if (depth > 2) {
    return null
  }

  if (typeof val === 'string' && val.trim()) {
    try {
      return parseRevisionInternal(JSON.parse(val), depth + 1)
    } catch {
      return null
    }
  }

  if (!isObjectRecord(val)) {
    return null
  }

  if (typeof val.revision === 'number' && Number.isSafeInteger(val.revision) && val.revision >= 0) {
    return val.revision
  }

  return Object.hasOwn(val, 'result') ? parseRevisionInternal(val.result, depth + 1) : null
}

export const parseTodoRevision = (val: unknown): number | null => parseRevisionInternal(val, 0)

export function todosFromMessageContent(content: unknown): TodoItem[] | null {
  if (!Array.isArray(content)) {
    return null
  }

  let latestFound: TodoItem[] | null = null

  for (const part of content) {
    if (!isObjectRecord(part) || part.type !== 'tool-call' || !isTodoToolName(part.toolName)) {
      continue
    }

    const parsed = parseTodos(part.todos) ?? parseTodos(part.result) ?? parseTodos(part.args)
    if (parsed !== null) {
      latestFound = parsed
    }
  }

  return latestFound
}

export function latestSessionTodos(messages: readonly { parts?: unknown }[]): TodoItem[] | null {
  for (let i = messages.length - 1; i >= 0; i -= 1) {
    const list = todosFromMessageContent(messages[i]?.parts)
    if (list !== null) {
      return list
    }
  }

  return null
}
