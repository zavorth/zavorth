import { capitalize, normalize } from '@/lib/text'

const ENVELOPE_WRAPPER_KEYS = ['data', 'result', 'output', 'response', 'payload'] as const

const METADATA_PRIORITY_KEYS = [
  'title',
  'name',
  'path',
  'file',
  'filepath',
  'url',
  'href',
  'link',
  'status',
  'id',
  'message',
  'summary',
  'description'
] as const

const FAILURE_KEYS = ['error', 'errors', 'failure', 'exception'] as const
const ERROR_DESCRIPTION_KEYS = ['message', 'reason', 'detail'] as const
const IGNORABLE_ERROR_STRINGS = new Set(['', '0', 'false', 'none', 'null', 'nil', 'ok', 'success', 'n/a', 'na'])

type GenericRecord = Record<string, unknown>

const isGenericRecord = (value: unknown): value is GenericRecord =>
  Boolean(value && typeof value === 'object' && !Array.isArray(value))

function safeParseJsonString(value: string): unknown {
  const trimmed = value.trim()
  if (!trimmed) {
    return ''
  }

  if (!/^[{[]|^"/.test(trimmed)) {
    return value
  }

  try {
    return JSON.parse(trimmed)
  } catch {
    return value
  }
}

const normalizeJsonValue = (value: unknown): unknown =>
  typeof value === 'string' ? safeParseJsonString(value) : value

const formatFieldLabel = (rawKey: string): string =>
  rawKey
    .split(/[_\-.]+/)
    .filter(Boolean)
    .map(capitalize)
    .join(' ')

const pluralizeItems = (count: number, label: string): string =>
  `${count} ${label}${count === 1 ? '' : 's'}`

function truncateInlineText(text: string, maximumChars = 180): string {
  const flattened = text.replace(/\s+/g, ' ').trim()
  return flattened.length > maximumChars ? `${flattened.slice(0, maximumChars - 1)}…` : flattened
}

function truncateBlockText(text: string, maximumChars = 1800, maximumLines = 18): string {
  const content = text.trim()
  if (!content) {
    return ''
  }

  const lines = content.split('\n')
  let result = lines.slice(0, maximumLines).join('\n')
  const wasClipped = lines.length > maximumLines || result.length > maximumChars

  if (result.length > maximumChars) {
    result = result.slice(0, maximumChars - 1).trimEnd()
  }

  return wasClipped && !result.endsWith('…') ? `${result}…` : result
}

function extractFirstNonEmptyString(record: GenericRecord, candidateKeys: readonly string[]): string {
  for (const key of candidateKeys) {
    const val = record[key]
    if (typeof val === 'string' && val.trim().length > 0) {
      return val.trim()
    }
  }
  return ''
}

function sortKeysByPriority(availableKeys: string[]): string[] {
  const prioritized = METADATA_PRIORITY_KEYS.filter(k => availableKeys.includes(k))
  const remaining = availableKeys.filter(k => !prioritized.includes(k as never))
  return [...prioritized, ...remaining]
}

const isContainerWrapperKey = (key: string): boolean =>
  (ENVELOPE_WRAPPER_KEYS as readonly string[]).includes(key)

const shouldIgnoreField = (key: string, value: unknown): boolean =>
  isContainerWrapperKey(key) || ((key === 'success' || key === 'ok') && value === true)

function formatScalarValue(value: unknown): string {
  if (typeof value === 'string') {
    return truncateInlineText(value)
  }
  if (typeof value === 'number' || typeof value === 'boolean') {
    return String(value)
  }
  return ''
}

function summarizeObjectInline(record: GenericRecord, nestingLevel: number): string {
  if (nestingLevel > 3) {
    return pluralizeItems(Object.keys(record).length, 'field')
  }

  const titleText = extractFirstNonEmptyString(record, [
    'title',
    'name',
    'path',
    'file',
    'filepath',
    'url',
    'href',
    'link',
    'id'
  ])
  const statusText = extractFirstNonEmptyString(record, ['status', 'category', 'type'])
  const descriptionText = extractFirstNonEmptyString(record, ['snippet', 'summary', 'description', 'message'])

  if (titleText && statusText) {
    return `${truncateInlineText(titleText, 110)} (${truncateInlineText(statusText, 54)})`
  }

  if (titleText && descriptionText && titleText !== descriptionText) {
    return `${truncateInlineText(titleText, 90)} - ${truncateInlineText(descriptionText, 84)}`
  }

  if (titleText) {
    return truncateInlineText(titleText, 150)
  }

  const keyPairs = sortKeysByPriority(Object.keys(record))
    .filter(k => !shouldIgnoreField(k, record[k]))
    .map(k => {
      const formatted = formatScalarValue(record[k])
      return formatted ? `${formatFieldLabel(k)}: ${formatted}` : ''
    })
    .filter(Boolean)
    .slice(0, 2)

  return keyPairs.length > 0 ? keyPairs.join(' · ') : pluralizeItems(Object.keys(record).length, 'field')
}

function summarizeArrayItem(element: unknown, nestingLevel: number): string {
  const normalized = normalizeJsonValue(element)

  if (typeof normalized === 'string') {
    return truncateInlineText(normalized)
  }
  if (typeof normalized === 'number' || typeof normalized === 'boolean') {
    return String(normalized)
  }
  if (normalized === null || normalized === undefined) {
    return ''
  }
  if (Array.isArray(normalized)) {
    return pluralizeItems(normalized.length, 'item')
  }
  if (isGenericRecord(normalized)) {
    return summarizeObjectInline(normalized, nestingLevel + 1)
  }

  return truncateInlineText(String(normalized))
}

function formatSingleFieldValue(fieldValue: unknown, nestingLevel: number): string {
  const norm = normalizeJsonValue(fieldValue)
  const scalarStr = formatScalarValue(norm)
  if (scalarStr) {
    return scalarStr
  }

  if (norm === null || norm === undefined) {
    return ''
  }

  if (Array.isArray(norm)) {
    if (norm.length === 0) {
      return ''
    }

    const scalarList = norm.map(formatScalarValue).filter(Boolean)
    if (scalarList.length === norm.length && norm.length <= 4) {
      return truncateInlineText(scalarList.join(', '))
    }

    const firstSummary = summarizeArrayItem(norm[0], nestingLevel + 1)
    return firstSummary
      ? `${pluralizeItems(norm.length, 'item')} (${firstSummary})`
      : pluralizeItems(norm.length, 'item')
  }

  if (isGenericRecord(norm)) {
    return summarizeObjectInline(norm, nestingLevel + 1)
  }

  return truncateInlineText(String(norm))
}

function formatArrayCollection(list: unknown[], nestingLevel: number): string {
  if (list.length === 0) {
    return ''
  }

  const maxVisibleItems = 6
  const formattedItems = list
    .slice(0, maxVisibleItems)
    .map(element => summarizeArrayItem(element, nestingLevel + 1))
    .filter(Boolean)
    .map(itemText => `- ${itemText}`)

  if (formattedItems.length === 0) {
    return ''
  }

  if (list.length > maxVisibleItems) {
    const overflowCount = list.length - maxVisibleItems
    formattedItems.push(`- … ${overflowCount} more ${overflowCount === 1 ? 'item' : 'items'}`)
  }

  return formattedItems.join('\n')
}

function formatRecordProperties(record: GenericRecord, nestingLevel: number): string {
  const propertyKeys = Object.keys(record)
  if (propertyKeys.length === 0) {
    return ''
  }

  if (nestingLevel <= 2) {
    const directMessage = extractFirstNonEmptyString(record, [
      'message',
      'summary',
      'description',
      'preview',
      'text',
      'content'
    ])
    const relevantKeys = propertyKeys.filter(
      k => !shouldIgnoreField(k, record[k]) && !isContainerWrapperKey(k)
    )

    if (directMessage && relevantKeys.length <= 1) {
      return truncateBlockText(directMessage)
    }
  }

  const eligibleKeys = sortKeysByPriority(propertyKeys).filter(k => !shouldIgnoreField(k, record[k]))
  const maxFieldsDisplayed = 8
  const renderedLines: string[] = []

  for (const property of eligibleKeys) {
    const valueString = formatSingleFieldValue(record[property], nestingLevel + 1)
    if (!valueString) {
      continue
    }

    renderedLines.push(`- ${formatFieldLabel(property)}: ${valueString}`)
    if (renderedLines.length >= maxFieldsDisplayed) {
      break
    }
  }

  if (renderedLines.length === 0) {
    return ''
  }

  if (eligibleKeys.length > renderedLines.length) {
    const hiddenCount = eligibleKeys.length - renderedLines.length
    renderedLines.push(`- … ${hiddenCount} more ${hiddenCount === 1 ? 'field' : 'fields'}`)
  }

  return renderedLines.join('\n')
}

function formatUniversalValue(data: unknown, nestingLevel: number): string {
  if (nestingLevel > 4) {
    return ''
  }

  const normalized = normalizeJsonValue(data)
  if (typeof normalized === 'string') {
    return truncateBlockText(normalized)
  }
  if (typeof normalized === 'number' || typeof normalized === 'boolean') {
    return String(normalized)
  }
  if (normalized === null || normalized === undefined) {
    return ''
  }

  if (Array.isArray(normalized)) {
    return formatArrayCollection(normalized, nestingLevel + 1)
  }

  if (isGenericRecord(normalized)) {
    return formatRecordProperties(normalized, nestingLevel + 1)
  }

  return truncateInlineText(String(normalized))
}

function peelContainerWrappers(initialValue: unknown): unknown {
  let target = normalizeJsonValue(initialValue)

  for (let step = 0; step < 4; step++) {
    if (!isGenericRecord(target)) {
      return target
    }

    const record = target as GenericRecord
    const wrapperProperty = ENVELOPE_WRAPPER_KEYS.find(k => record[k] != null)
    if (!wrapperProperty) {
      return target
    }

    target = normalizeJsonValue(record[wrapperProperty])
  }

  return target
}

function containsActionableError(targetValue: unknown): boolean {
  const normalized = normalizeJsonValue(targetValue)
  if (normalized === null || normalized === undefined) {
    return false
  }

  if (typeof normalized === 'string') {
    return !IGNORABLE_ERROR_STRINGS.has(normalize(normalized))
  }
  if (typeof normalized === 'boolean') {
    return normalized
  }
  if (typeof normalized === 'number') {
    return normalized !== 0
  }
  if (Array.isArray(normalized)) {
    return normalized.some(containsActionableError)
  }
  if (isGenericRecord(normalized)) {
    return Object.keys(normalized).length > 0
  }

  return true
}

function indicatesErrorCondition(record: GenericRecord): boolean {
  const statusString = typeof record.status === 'string' ? record.status : ''

  return (
    record.success === false ||
    record.ok === false ||
    /^(error|failed|failure|fatal|exception)$/i.test(statusString.trim()) ||
    FAILURE_KEYS.some(k => containsActionableError(record[k]))
  )
}

function extractErrorString(target: unknown): string {
  const norm = normalizeJsonValue(target)

  if (typeof norm === 'string') {
    return containsActionableError(norm) ? truncateBlockText(norm, 700, 12) : ''
  }

  if (Array.isArray(norm)) {
    return truncateBlockText(
      norm.map(extractErrorString).filter(Boolean).slice(0, 3).join('; '),
      700,
      12
    )
  }

  if (isGenericRecord(norm)) {
    const errorMsg = extractFirstNonEmptyString(norm, ERROR_DESCRIPTION_KEYS)
    if (errorMsg) {
      return truncateBlockText(errorMsg, 700, 12)
    }
  }

  return ''
}

function traverseForErrorMessage(
  data: unknown,
  depth: number,
  visitedNodes: Set<unknown>,
  wasFailureDeclared = false
): string {
  if (depth > 5) {
    return ''
  }

  const normalized = normalizeJsonValue(data)
  if (!normalized || typeof normalized !== 'object' || visitedNodes.has(normalized)) {
    return ''
  }

  visitedNodes.add(normalized)

  if (Array.isArray(normalized)) {
    for (const element of normalized) {
      const nestedResult = traverseForErrorMessage(element, depth + 1, visitedNodes, wasFailureDeclared)
      if (nestedResult) {
        return nestedResult
      }
    }
    return ''
  }

  const record = normalized as GenericRecord

  if (record.success === true || record.ok === true) {
    return ''
  }

  for (const failureKey of FAILURE_KEYS) {
    if (!containsActionableError(record[failureKey])) {
      continue
    }

    const messageOutcome = extractErrorString(record[failureKey])
    if (messageOutcome) {
      return messageOutcome
    }
  }

  if (indicatesErrorCondition(record)) {
    const directDescription = extractFirstNonEmptyString(record, ERROR_DESCRIPTION_KEYS)
    if (directDescription) {
      return truncateBlockText(directDescription, 700, 12)
    }
  }

  const isExplicitlyFailed = wasFailureDeclared || indicatesErrorCondition(record)
  const inspectionKeys = isExplicitlyFailed
    ? [...FAILURE_KEYS, ...ENVELOPE_WRAPPER_KEYS, 'details']
    : FAILURE_KEYS

  for (const candidateKey of inspectionKeys) {
    const nested = traverseForErrorMessage(record[candidateKey], depth + 1, visitedNodes, isExplicitlyFailed)
    if (nested) {
      return nested
    }
  }

  return ''
}

export function formatToolResultSummary(value: unknown): string {
  return formatUniversalValue(peelContainerWrappers(value), 0) || formatUniversalValue(value, 0)
}

export function extractToolErrorMessage(value: unknown): string {
  return traverseForErrorMessage(value, 0, new Set())
}
