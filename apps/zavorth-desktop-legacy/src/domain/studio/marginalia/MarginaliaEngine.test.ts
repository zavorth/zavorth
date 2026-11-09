/**
 * MarginaliaEngine.test.ts
 *
 * Test suite for MarginaliaEngine pure domain logic.
 */

import { describe, it, expect } from 'vitest'
import { MarginaliaEngine } from './MarginaliaEngine'
import type { MarginaliaAnchor, MarginaliaProposal } from './MarginaliaTypes'

describe('MarginaliaEngine', () => {
  const sampleAnchor: MarginaliaAnchor = {
    targetSelector: 'h1',
    elementTag: 'H1',
    textSnippet: 'Zavorth Studio',
    revision: 1
  }

  const sampleHtml = `
    <div class="zv-canvas-empty">
      <div class="zv-canvas-badge">Living Canvas Ready</div>
      <h1>Zavorth Studio</h1>
      <p>Submit a design prompt in chat.</p>
    </div>
  `

  it('creates an open note with an anchor and timestamp', () => {
    const note = MarginaliaEngine.createNote(sampleAnchor, 'Make this title bolder')
    expect(note.id).toMatch(/^note_/)
    expect(note.content).toBe('Make this title bolder')
    expect(note.status).toBe('open')
    expect(note.author).toBe('user')
    expect(note.anchor).toEqual(sampleAnchor)
  })

  it('throws if content is empty', () => {
    expect(() => MarginaliaEngine.createNote(sampleAnchor, '   ')).toThrow(
      'Marginalia note content cannot be empty'
    )
  })

  it('attaches an agent coauthoring proposal', () => {
    const note = MarginaliaEngine.createNote(sampleAnchor, 'Suggest better copy')
    const proposal: MarginaliaProposal = {
      summary: 'High-impact title with gradient glow',
      beforeHtml: '<h1>Zavorth Studio</h1>',
      afterHtml: '<h1 class="gradient-glow">Zavorth Autonomous Studio</h1>',
      rationale: 'Increases brand clarity and aesthetic impact'
    }

    const withProposal = MarginaliaEngine.attachProposal(note, proposal)
    expect(withProposal.proposal).toEqual(proposal)
    expect(withProposal.status).toBe('open')
  })

  it('resolves an anchor when snippet is present in document', () => {
    expect(MarginaliaEngine.resolveAnchor(sampleHtml, sampleAnchor)).toBe(true)
    const missingAnchor: MarginaliaAnchor = {
      targetSelector: '#missing',
      elementTag: 'SECTION',
      textSnippet: 'Non-existent text',
      revision: 1
    }
    expect(MarginaliaEngine.resolveAnchor(sampleHtml, missingAnchor)).toBe(false)
  })

  it('applies a proposal replacement cleanly to HTML', () => {
    const note = MarginaliaEngine.createNote(sampleAnchor, 'Update title')
    const noteWithProposal = MarginaliaEngine.attachProposal(note, {
      summary: 'New title',
      beforeHtml: '<h1>Zavorth Studio</h1>',
      afterHtml: '<h1 class="pro">Zavorth Sovereign Studio</h1>',
      rationale: 'Updated styling'
    })

    const result = MarginaliaEngine.applyProposalToHtml(sampleHtml, noteWithProposal)
    expect(result.success).toBe(true)
    expect(result.updatedHtml).toContain('<h1 class="pro">Zavorth Sovereign Studio</h1>')
    expect(result.updatedHtml).not.toContain('<h1>Zavorth Studio</h1>')
  })

  it('fails safely when beforeHtml does not match', () => {
    const note = MarginaliaEngine.createNote(
      { ...sampleAnchor, textSnippet: 'Not in html' },
      'Broken proposal'
    )
    const noteWithProposal = MarginaliaEngine.attachProposal(note, {
      summary: 'Invalid target',
      beforeHtml: '<h2 id="fake">Unknown</h2>',
      afterHtml: '<h2>Replaced</h2>',
      rationale: 'None'
    })

    const result = MarginaliaEngine.applyProposalToHtml(sampleHtml, noteWithProposal)
    expect(result.success).toBe(false)
    expect(result.error).toContain('could not be located')
  })
})
