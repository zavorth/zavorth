import { createElement } from 'react'
import { describe, expect, it } from 'vitest'

import { extractAlert } from './alert'

describe('AlertExtractionService: extractAlert', () => {
  it('correctly resolves each standard alert directive from initial tokens', () => {
    const alertTestCases = [
      ['[!NOTE]', 'note'],
      ['[!TIP]', 'tip'],
      ['[!IMPORTANT]', 'important'],
      ['[!WARNING]', 'warning'],
      ['[!CAUTION]', 'caution']
    ] as const

    for (const [markerToken, expectedType] of alertTestCases) {
      const elementTree = createElement('p', null, `${markerToken}\nPrimary informative content`)
      const extractionResult = extractAlert(elementTree)

      expect(extractionResult?.type).toBe(expectedType)
    }
  })

  it('performs case-insensitive extraction on alert markers', () => {
    const elementTree = createElement('p', null, '[!note] conversational note')
    expect(extractAlert(elementTree)?.type).toBe('note')
  })

  it('yields null when processing ordinary quotation blocks lacking markers', () => {
    expect(extractAlert(createElement('p', null, 'standard quotation text'))).toBeNull()
    expect(extractAlert('direct plain string input')).toBeNull()
  })

  it('removes marker syntax from resulting body element tree', () => {
    const elementTree = createElement('p', null, '[!WARNING]\nImmediate action required')
    const extractionResult = extractAlert(elementTree)

    expect(extractionResult).not.toBeNull()
    expect(JSON.stringify(extractionResult?.body)).not.toContain('[!WARNING]')
    expect(JSON.stringify(extractionResult?.body)).toContain('Immediate action required')
  })
})
