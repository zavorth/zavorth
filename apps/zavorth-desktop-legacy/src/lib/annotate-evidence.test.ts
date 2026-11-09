import { describe, expect, it } from 'vitest'

import { buildAnnotateEvidence, hashAnnotateAnnotations, toAnnotateEvidenceWire } from './annotate-evidence'

describe('annotate-evidence', () => {
  it('returns null for an empty stack', () => {
    expect(buildAnnotateEvidence([], 'session-1', 'http://localhost:3000')).toBeNull()
  })

  it('packages pins into contract evidence with prompt and hash', () => {
    const pins = [
      {
        id: 'p1',
        number: 1,
        kind: 'element' as const,
        rect: { x: 0, y: 0, width: 10, height: 10 },
        note: 'Make the title larger',
        pageTitle: 'Test Page',
        pageUrl: 'http://localhost:3000',
        imageDataUrl: 'data:image/png;base64,AAA',
        identity: {
          selector: 'header h1',
          tag: 'h1',
          text: 'heading',
          css: {},
          html: '<h1>Hi</h1>'
        }
      }
    ]

    const evidence = buildAnnotateEvidence(pins, 'session-1', 'http://localhost:3000')

    expect(evidence).not.toBeNull()
    expect(evidence?.pinCount).toBe(1)
    expect(evidence?.sessionId).toBe('session-1')
    expect(evidence?.pageUrl).toBe('http://localhost:3000')
    expect(evidence?.items[0].note).toBe('Make the title larger')
    expect(evidence?.items[0].kind).toBe('element')
    expect(evidence?.annotationsHash).toMatch(/^fnv1a-[0-9a-f]{8}$/)
    expect(evidence?.prompt).toContain('Make the title larger')
    expect(evidence?.durability).toBe('runtime-proof-ledger')
  })

  it('recomputes a stable hash for identical prompts', () => {
    const a = hashAnnotateAnnotations(['foo', 'bar'])
    const b = hashAnnotateAnnotations(['foo', 'bar'])

    expect(a).toBe(b)
    expect(a).not.toBe(hashAnnotateAnnotations(['foo', 'baz']))
  })

  it('projects the submit wire without the packed prompt or durability stamp', () => {
    const pins = [
      {
        id: 'p2',
        number: 1,
        kind: 'area' as const,
        rect: { x: 0, y: 0, width: 5, height: 5 },
        note: 'note',
        pageTitle: 'Test Page',
        pageUrl: 'http://localhost:3000',
        imageDataUrl: 'data:image/png;base64,AAA'
      }
    ]
    const evidence = buildAnnotateEvidence(pins, 'session-1', 'http://localhost:3000')!

    const wire = toAnnotateEvidenceWire(evidence)

    expect(wire.version).toBe(evidence.version)
    expect(wire.evidenceId).toBe(evidence.evidenceId)
    expect(wire.annotationsHash).toBe(evidence.annotationsHash)
    expect(wire.items).toEqual(evidence.items)
    expect(wire).not.toHaveProperty('prompt')
    expect(wire).not.toHaveProperty('durability')
  })
})
