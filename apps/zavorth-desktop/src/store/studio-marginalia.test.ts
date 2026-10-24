/**
 * studio-marginalia.test.ts
 *
 * Test suite for studio marginalia reactive store.
 */

import { describe, it, expect, beforeEach } from 'vitest'
import {
  $marginaliaNotes,
  $activeAnchor,
  $activeMarginaliaId,
  addMarginaliaNote,
  proposeCoauthoringChange,
  applyMarginaliaProposal,
  rejectMarginaliaProposal,
  resolveMarginaliaNote,
  setActiveAnchor,
  clearMarginalia
} from './studio-marginalia'
import { $studioLoadedDocument } from './studio'
import type { MarginaliaAnchor, MarginaliaProposal } from '@/domain/studio/marginalia'

describe('studio-marginalia reactive store', () => {
  const sampleAnchor: MarginaliaAnchor = {
    targetSelector: 'h1',
    elementTag: 'H1',
    textSnippet: 'Zavorth Studio',
    revision: 1
  }

  beforeEach(() => {
    clearMarginalia()
    $studioLoadedDocument.set({
      itemId: 'test-item',
      spaceId: 'test-space',
      revisionId: 'rev_1',
      html: '<div><h1>Zavorth Studio</h1><p>Test</p></div>'
    })
  })

  it('adds a marginalia note and updates active id', () => {
    const note = addMarginaliaNote(sampleAnchor, 'Make font larger')
    expect($marginaliaNotes.get()).toHaveLength(1)
    expect($marginaliaNotes.get()[0].id).toBe(note.id)
    expect($activeMarginaliaId.get()).toBe(note.id)
  })

  it('attaches a coauthoring proposal to a note', () => {
    const note = addMarginaliaNote(sampleAnchor, 'Suggest title')
    const proposal: MarginaliaProposal = {
      summary: 'Brand new title',
      beforeHtml: '<h1>Zavorth Studio</h1>',
      afterHtml: '<h1>Zavorth Living Studio</h1>',
      rationale: 'Better clarity'
    }

    proposeCoauthoringChange(note.id, proposal)
    const updated = $marginaliaNotes.get().find(n => n.id === note.id)
    expect(updated?.proposal).toEqual(proposal)
  })

  it('applies a proposal and updates the studio loaded document html', () => {
    const note = addMarginaliaNote(sampleAnchor, 'Update title')
    proposeCoauthoringChange(note.id, {
      summary: 'New title',
      beforeHtml: '<h1>Zavorth Studio</h1>',
      afterHtml: '<h1>Zavorth Living Studio</h1>',
      rationale: 'Polish'
    })

    const applied = applyMarginaliaProposal(note.id)
    expect(applied).toBe(true)

    const updatedDoc = $studioLoadedDocument.get()
    expect(updatedDoc?.html).toContain('<h1>Zavorth Living Studio</h1>')
    expect(updatedDoc?.html).not.toContain('<h1>Zavorth Studio</h1>')

    const updatedNote = $marginaliaNotes.get().find(n => n.id === note.id)
    expect(updatedNote?.status).toBe('applied')
  })

  it('rejects and resolves proposals correctly', () => {
    const note = addMarginaliaNote(sampleAnchor, 'Comment')
    rejectMarginaliaProposal(note.id)
    expect($marginaliaNotes.get()[0].status).toBe('rejected')

    resolveMarginaliaNote(note.id)
    expect($marginaliaNotes.get()[0].status).toBe('resolved')
  })

  it('manages active anchor state cleanly', () => {
    setActiveAnchor(sampleAnchor)
    expect($activeAnchor.get()).toEqual(sampleAnchor)
    setActiveAnchor(null)
    expect($activeAnchor.get()).toBeNull()
  })
})
