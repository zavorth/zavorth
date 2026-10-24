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

const DIAGNOSTIC_ERROR_KEYS = ['error', 'errors', 'failure', 'exception'] as const
const DIAGNOSTIC_MESSAGE_KEYS = ['message', 'reason', 'detail'] as const
const INNOCUOUS_TOKEN_SET = new Set<string>([
  '',
  '0',
  'false',
  'none',
  'null',
  'nil',
  'ok',
  'success',
  'n/a',
  'na'
])

type JsonRecord = Record<string, unknown>

const isJsonObject = (val: unknown): val is JsonRecord =>
  Boolean(val && typeof val === 'object' && !Array.isArray(val))

function parseJsonCandidate(rawText: string): unknown {
  const sanitized = rawText.trim()

  if (!sanitized) {
    return ''
  }

  if (!/^[{[]|^"/.test(sanitized)) {
    return rawText
  }

  try {
    return JSON.parse(sanitized)
  } catch {
    return rawText
  }
}

const normalizeStructure = (val: unknown): unknown =>
  typeof val === 'string' ? parseJsonCandidate(val) : val

const formatPropertyLabel = (keyIdentifier: string): string =>
  keyIdentifier
    .split(/[_\-.]+/)
    .filter(Boolean)
    .map(capitalize)
    .join(' ')

const formatCountWithNoun = (count: number, singularNoun: string): string =>
  `${count} ${singularNoun}${count === 1 ? '' : 's'}`

function truncateSingleLine(content: string, maximumLength = 180): string {
  const flattened = content.replace(/\s+/g, ' ').trim()
  return flattened.length > maximumLength
    ? `${flattened.slice(0, maximumLength - 1)}…`
    : flattened
}

function truncateMultiLineBlock(
  content: string,
  characterLimit = 1800,
  lineLimit = 18
): string {
  const trimmed = content.trim()

  if (!trimmed) {
    return ''
  }

  const lines = trimmed.split('\n')
  let resultText = lines.slice(0, lineLimit).join('\n')
  const isTruncated = lines.length > lineLimit || resultText.length > characterLimit

  if (resultText.length > characterLimit) {
    resultText = resultText.slice(0, characterLimit - 1).trimEnd()
  }

  return isTruncated && !resultText.endsWith('…') ? `${resultText}…` : resultText
}

function extractFirstNonEmptyString(
  recordMap: JsonRecord,
  candidateKeys: readonly string[]
): string {
  for (const property of candidateKeys) {
    const rawVal = recordMap[property]
    if (typeof rawVal === 'string' && rawVal.trim().length > 0) {
      return rawVal.trim()
    }
  }
  return ''
}

function sortKeysByPrecedence(availableKeys: string[]): string[] {
  const prioritized = METADATA_PRIORITY_KEYS.filter(k => availableKeys.includes(k))
  const remaining = availableKeys.filter(k => !prioritized.includes(k as never))

  return [...prioritized, ...remaining]
}

const isEnclosingWrapper = (key: string): boolean =>
  (ENVELOPE_WRAPPER_KEYS as readonly string[]).includes(key)

const shouldIgnoreField = (key: string, val: unknown): boolean =>
  isEnclosingWrapper(key) || ((key === 'success' || key === 'ok') && val === true)

function formatPrimitiveValue(val: unknown): string {
  if (typeof val === 'string') {
    return truncateSingleLine(val)
  }

  if (typeof val === 'number' || typeof val === 'boolean') {
    return String(val)
  }

  return ''
}

function renderRecordSingleLine(recordMap: JsonRecord, nestingDepth: number): string {
  if (nestingDepth > 3) {
    return formatCountWithNoun(Object.keys(recordMap).length, 'field')
  }

  const primaryHeading = extractFirstNonEmptyString(recordMap, [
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
  const statusIndicator = extractFirstNonEmptyString(recordMap, ['status', 'category', 'type'])
  const descriptiveMessage = extractFirstNonEmptyString(recordMap, ['snippet', 'summary', 'description', 'message'])

  if (primaryHeading && statusIndicator) {
    return `${truncateSingleLine(primaryHeading, 110)} (${truncateSingleLine(statusIndicator, 54)})`
  }

  if (primaryHeading && descriptiveMessage && primaryHeading !== descriptiveMessage) {
    return `${truncateSingleLine(primaryHeading, 90)} - ${truncateSingleLine(descriptiveMessage, 84)}`
  }

  if (primaryHeading) {
    return truncateSingleLine(primaryHeading, 150)
  }

  const summaryPairs = sortKeysByPrecedence(Object.keys(recordMap))
    .filter(k => !shouldIgnoreField(k, recordMap[k]))
    .map(k => {
      const formatted = formatPrimitiveValue(recordMap[k])
      return formatted ? `${formatPropertyLabel(k)}: ${formatted}` : ''
    })
    .filter(Boolean)
    .slice(0, 2)

  return summaryPairs.length > 0
    ? summaryPairs.join(' · ')
    : formatCountWithNoun(Object.keys(recordMap).length, 'field')
}

function renderListItemCompact(element: unknown, depth: number): string {
  const normalized = normalizeStructure(element)

  if (typeof normalized === 'string') {
    return truncateSingleLine(normalized)
  }

  if (typeof normalized === 'number' || typeof normalized === 'boolean') {
    return String(normalized)
  }

  if (normalized == null) {
    return ''
  }

  if (Array.isArray(normalized)) {
    return formatCountWithNoun(normalized.length, 'item')
  }

  if (isJsonObject(normalized)) {
    return renderRecordSingleLine(normalized, depth + 1)
  }

  return truncateSingleLine(String(normalized))
}

function formatCompositeFieldValue(val: unknown, depth: number): string {
  const normalized = normalizeStructure(val)
  const scalarRepresentation = formatPrimitiveValue(normalized)

  if (scalarRepresentation) {
    return scalarRepresentation
  }

  if (normalized == null) {
    return ''
  }

  if (Array.isArray(normalized)) {
    if (normalized.length === 0) {
      return ''
    }

    const scalarsList = normalized.map(formatPrimitiveValue).filter(Boolean)

    if (scalarsList.length === normalized.length && normalized.length <= 4) {
      return truncateSingleLine(scalarsList.join(', '))
    }

    const initialItem = renderListItemCompact(normalized[0], depth + 1)
    return initialItem
      ? `${formatCountWithNoun(normalized.length, 'item')} (${initialItem})`
      : formatCountWithNoun(normalized.length, 'item')
  }

  if (isJsonObject(normalized)) {
    return renderRecordSingleLine(normalized, depth + 1)
  }

  return truncateSingleLine(String(normalized))
}

function buildArraySummaryMarkdown(itemsList: unknown[], depth: number): string {
  if (itemsList.length === 0) {
    return ''
  }

  const displayLimit = 6
  const itemLines = itemsList
    .slice(0, displayLimit)
    .map(element => renderListItemCompact(element, depth + 1))
    .filter(Boolean)
    .map(rendered => `- ${rendered}`)

  if (itemLines.length === 0) {
    return ''
  }

  if (itemsList.length > displayLimit) {
    const unshownCount = itemsList.length - displayLimit
    itemLines.push(`- … ${unshownCount} more ${unshownCount === 1 ? 'item' : 'items'}`)
  }

  return itemLines.join('\n')
}

function buildRecordSummaryMarkdown(recordMap: JsonRecord, depth: number): string {
  const propertyKeys = Object.keys(recordMap)

  if (propertyKeys.length === 0) {
    return ''
  }

  if (depth <= 2) {
    const directPayload = extractFirstNonEmptyString(recordMap, [
      'message',
      'summary',
      'description',
      'preview',
      'text',
      'content'
    ])
    const relevantKeys = propertyKeys.filter(
      k => !shouldIgnoreField(k, recordMap[k]) && !isEnclosingWrapper(k)
    )

    if (directPayload && relevantKeys.length <= 1) {
      return truncateMultiLineBlock(directPayload)
    }
  }

  const eligibleKeys = sortKeysByPrecedence(propertyKeys).filter(
    k => !shouldIgnoreField(k, recordMap[k])
  )
  const lineOutputLimit = 8
  const markdownRows: string[] = []

  for (const property of eligibleKeys) {
    const renderedValue = formatCompositeFieldValue(recordMap[property], depth + 1)

    if (!renderedValue) {
      continue
    }

    markdownRows.push(`- ${formatPropertyLabel(property)}: ${renderedValue}`)

    if (markdownRows.length >= lineOutputLimit) {
      break
    }
  }

  if (markdownRows.length === 0) {
    return ''
  }

  if (eligibleKeys.length > markdownRows.length) {
    const omittedFields = eligibleKeys.length - markdownRows.length
    markdownRows.push(`- … ${omittedFields} more ${omittedFields === 1 ? 'field' : 'fields'}`)
  }

  return markdownRows.join('\n')
}

function formatValueHierarchy(targetValue: unknown, depth: number): string {
  if (depth > 4) {
    return ''
  }

  const normalized = normalizeStructure(targetValue)

  if (typeof normalized === 'string') {
    return truncateMultiLineBlock(normalized)
  }

  if (typeof normalized === 'number' || typeof normalized === 'boolean') {
    return String(normalized)
  }

  if (normalized == null) {
    return ''
  }

  if (Array.isArray(normalized)) {
    return buildArraySummaryMarkdown(normalized, depth + 1)
  }

  if (isJsonObject(normalized)) {
    return buildRecordSummaryMarkdown(normalized, depth + 1)
  }

  return truncateSingleLine(String(normalized))
}

function peelWrapperLayers(targetValue: unknown): unknown {
  let activePayload = normalizeStructure(targetValue)

  for (let cycle = 0; cycle < 4; cycle += 1) {
    if (!isJsonObject(activePayload)) {
      return activePayload
    }

    const currentRecord = activePayload
    const matchingKey = ENVELOPE_WRAPPER_KEYS.find(k => currentRecord[k] != null)

    if (!matchingKey) {
      return currentRecord
    }

    activePayload = normalizeStructure(currentRecord[matchingKey])
  }

  return activePayload
}

function evaluateMeaningfulErrorContent(val: unknown): boolean {
  const normalized = normalizeStructure(val)

  if (normalized == null) {
    return false
  }

  if (typeof normalized === 'string') {
    return !INNOCUOUS_TOKEN_SET.has(normalize(normalized))
  }

  if (typeof normalized === 'boolean') {
    return normalized
  }

  if (typeof normalized === 'number') {
    return normalized !== 0
  }

  if (Array.isArray(normalized)) {
    return normalized.some(evaluateMeaningfulErrorContent)
  }

  if (isJsonObject(normalized)) {
    return Object.keys(normalized).length > 0
  }

  return true
}

function checkErrorStatePresence(recordMap: JsonRecord): boolean {
  const statusString = typeof recordMap.status === 'string' ? recordMap.status : ''

  return (
    recordMap.success === false ||
    recordMap.ok === false ||
    /^(error|failed|failure|fatal|exception)$/i.test(statusString.trim()) ||
    DIAGNOSTIC_ERROR_KEYS.some(k => evaluateMeaningfulErrorContent(recordMap[k]))
  )
}

function extractErrorDetailSnippet(val: unknown): string {
  const normalized = normalizeStructure(val)

  if (typeof normalized === 'string') {
    return evaluateMeaningfulErrorContent(normalized)
      ? truncateMultiLineBlock(normalized, 700, 12)
      : ''
  }

  if (Array.isArray(normalized)) {
    return truncateMultiLineBlock(
      normalized
        .map(extractErrorDetailSnippet)
        .filter(Boolean)
        .slice(0, 3)
        .join('; '),
      700,
      12
    )
  }

  if (isJsonObject(normalized)) {
    const directDiagnostic = extractFirstNonEmptyString(normalized, DIAGNOSTIC_MESSAGE_KEYS)
    if (directDiagnostic) {
      return truncateMultiLineBlock(directDiagnostic, 700, 12)
    }
  }

  return ''
}

function searchRecursiveErrorDetails(
  valueCandidate: unknown,
  depth: number,
  visitedSet: Set<unknown>,
  isFailurePreEstablished = false
): string {
  if (depth > 5) {
    return ''
  }

  const normalized = normalizeStructure(valueCandidate)

  if (!normalized || typeof normalized !== 'object' || visitedSet.has(normalized)) {
    return ''
  }

  visitedSet.add(normalized)

  if (Array.isArray(normalized)) {
    for (const element of normalized) {
      const nestedDiagnostic = searchRecursiveErrorDetails(
        element,
        depth + 1,
        visitedSet,
        isFailurePreEstablished
      )
      if (nestedDiagnostic) {
        return nestedDiagnostic
      }
    }
    return ''
  }

  const record = normalized as JsonRecord

  if (record.success === true || record.ok === true) {
    return ''
  }

  for (const errorKey of DIAGNOSTIC_ERROR_KEYS) {
    if (!evaluateMeaningfulErrorContent(record[errorKey])) {
      continue
    }

    const errorSnippet = extractErrorDetailSnippet(record[errorKey])
    if (errorSnippet) {
      return errorSnippet
    }
  }

  if (checkErrorStatePresence(record)) {
    const directDetail = extractFirstNonEmptyString(record, DIAGNOSTIC_MESSAGE_KEYS)
    if (directDetail) {
      return truncateMultiLineBlock(directDetail, 700, 12)
    }
  }

  const failureConfirmed = isFailurePreEstablished || checkErrorStatePresence(record)
  const candidateKeys = failureConfirmed
    ? [...DIAGNOSTIC_ERROR_KEYS, ...ENVELOPE_WRAPPER_KEYS, 'details']
    : DIAGNOSTIC_ERROR_KEYS

  for (const property of candidateKeys) {
    const nestedResult = searchRecursiveErrorDetails(
      record[property],
      depth + 1,
      visitedSet,
      failureConfirmed
    )
    if (nestedResult) {
      return nestedResult
    }
  }

  return ''
}

export function formatToolResultSummary(rawToolOutput: unknown): string {
  return (
    formatValueHierarchy(peelWrapperLayers(rawToolOutput), 0) ||
    formatValueHierarchy(rawToolOutput, 0)
  )
}

export function extractToolErrorMessage(rawToolOutput: unknown): string {
  return searchRecursiveErrorDetails(rawToolOutput, 0, new Set())
}
