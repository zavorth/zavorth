/**
 * Zavorth Safe Storage Engine.
 * Resilient, fault-tolerant local state persistence with reactive observer hooks.
 */

export interface PersistenceEvent {
  key: string
  op: 'read' | 'remove' | 'write'
  value: null | string
}

export type PersistenceListener = (event: PersistenceEvent) => void

const subscribers = new Set<PersistenceListener>()

export function onPersistenceEvent(handler: PersistenceListener): () => void {
  subscribers.add(handler)
  return () => {
    subscribers.delete(handler)
  }
}

function notifySubscribers(event: PersistenceEvent): void {
  for (const subscriber of subscribers) {
    try {
      subscriber(event)
    } catch (err) {
      console.warn('[Zavorth Storage] Subscriber error:', err)
    }
  }
}

export function readKey(key: string): string | null {
  let content: string | null = null
  try {
    content = window.localStorage.getItem(key)
  } catch {
    // Graceful degradation for restricted storage contexts
  }

  notifySubscribers({ key, op: 'read', value: content })
  return content
}

export function writeKey(key: string, value: string | null): void {
  try {
    if (value === null) {
      window.localStorage.removeItem(key)
    } else {
      window.localStorage.setItem(key, value)
    }
  } catch (err) {
    console.warn(`[Zavorth Storage] Write quota exceeded or restricted for key: ${key}`, err)
  }

  notifySubscribers({ key, op: value === null ? 'remove' : 'write', value })
}

export function readJson<T>(key: string): T | null {
  const rawData = readKey(key)
  if (rawData === null) return null

  try {
    return JSON.parse(rawData) as T
  } catch {
    return null
  }
}

export function writeJson(key: string, value: unknown): void {
  writeKey(key, value === null ? null : JSON.stringify(value))
}

export function storedBoolean(key: string, fallbackDefault: boolean): boolean {
  const item = readKey(key)
  return item === null ? fallbackDefault : item === 'true'
}

export function persistBoolean(key: string, flag: boolean): void {
  writeKey(key, String(flag))
}

export function storedString(key: string): string | null {
  return readKey(key)
}

export function persistString(key: string, value: string | null): void {
  writeKey(key, value)
}

export function storedStringArray(key: string): string[] {
  const rawArray = readKey(key)
  if (!rawArray) return []

  try {
    const list = JSON.parse(rawArray)
    if (!Array.isArray(list)) return []
    return list.filter((item): item is string => typeof item === 'string' && item.length > 0)
  } catch {
    return []
  }
}

export function persistStringArray(key: string, items: string[]): void {
  writeKey(key, items.length === 0 ? null : JSON.stringify(items))
}

export function storedStringRecord(key: string): Record<string, string> {
  const rawMap = readKey(key)
  if (!rawMap) return {}

  try {
    const parsed = JSON.parse(rawMap)
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {}
    return Object.fromEntries(
      Object.entries(parsed).filter((entry): entry is [string, string] => typeof entry[1] === 'string')
    )
  } catch {
    return {}
  }
}

export function persistStringRecord(key: string, record: Record<string, string>): void {
  writeKey(key, JSON.stringify(record))
}

export function arraysEqual(a: string[], b: string[]): boolean {
  if (a.length !== b.length) return false
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) return false
  }
  return true
}

export function insertUniqueId(list: string[], targetId: string, desiredIndex: number): string[] {
  const filtered = list.filter(item => item !== targetId)
  const clampedIndex = Math.max(0, Math.min(desiredIndex, filtered.length))
  filtered.splice(clampedIndex, 0, targetId)
  return filtered
}
