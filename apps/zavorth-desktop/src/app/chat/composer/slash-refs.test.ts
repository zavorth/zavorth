import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { rememberDesktopCommandsCatalog } from '@/lib/desktop-slash-commands'

import { SlashCommandBoundaryScanner, slashCommandMatches } from './slash-refs'

const parseMatchedDirectives = (
  text: string,
  options?: Parameters<typeof slashCommandMatches>[1]
): string[] => slashCommandMatches(text, options).map(item => `${item.kind}:${item.command}`)

describe('SlashCommandBoundaryScanner', () => {
  beforeEach(() => {
    rememberDesktopCommandsCatalog({
      commands: { '/goal': { argument_mode: 'mixed', desktop: null } }
    })
  })

  afterEach(() => {
    rememberDesktopCommandsCatalog(undefined)
  })

  it('identifies root command and nested inline skills within sentence body', () => {
    expect(parseMatchedDirectives('/some-skill clean this with /other-skill please')).toEqual([
      'skill:/some-skill',
      'skill:/other-skill'
    ])
  })

  it('ignores file system path tokens such as /usr/local/bin', () => {
    expect(parseMatchedDirectives('inspect /usr/local/bin ')).toEqual([])
  })

  it('treats trailing tokens as uncommitted unless explicit inert flag is provided', () => {
    expect(parseMatchedDirectives('/some-skill')).toEqual([])
    expect(parseMatchedDirectives('/some-skill', { trailingCommitted: true })).toEqual([
      'skill:/some-skill'
    ])
  })

  it('bypasses commands requiring complex argument configurations', () => {
    expect(parseMatchedDirectives('/goal ship the redesign')).toEqual([])
  })

  it('skips non-desktop operational commands', () => {
    expect(parseMatchedDirectives('/exit now')).toEqual([])
  })

  it('restricts built-in commands strictly to sentence start invocation', () => {
    expect(parseMatchedDirectives('/new ')).toEqual(['command:/new'])
    expect(parseMatchedDirectives('restart session via /new ')).toEqual([])
    expect(parseMatchedDirectives('delegate task via /some-skill ')).toEqual([
      'skill:/some-skill'
    ])
  })

  it('rejects candidate tokens with mid-word boundary collision', () => {
    expect(parseMatchedDirectives('/some-skill ', { boundaryBefore: false })).toEqual([])
  })
})
