/**
 * Test suite: Ansi
 * Sovereign Zavorth Desktop Verification Contract
 */
import { describe, expect, it } from 'vitest'

import { ansiColorClass, hasAnsiCodes, parseAnsi } from './ansi'

const ESC = '\x1b'

describe('parseAnsi', () => {
  it('resolves a single default segment for plain text', () => {
    expect(parseAnsi('hello world')).toEqual([{ bold: false, fg: null, text: 'hello world' }])
  })

  it('resolves nothing for an empty string', () => {
    expect(parseAnsi('')).toEqual([])
  })

  it('parses a basic foreground color sequence and resets', () => {
    const input = `${ESC}[31merror${ESC}[0m ok`

    expect(parseAnsi(input)).toEqual([
      { bold: false, fg: 'red', text: 'error' },
      { bold: false, fg: null, text: ' ok' }
    ])
  })

  it('interprets bold (1) and bold-off (22) as toggles without affecting fg', () => {
    const input = `${ESC}[1mloud${ESC}[22m quiet`

    expect(parseAnsi(input)).toEqual([
      { bold: true, fg: null, text: 'loud' },
      { bold: false, fg: null, text: ' quiet' }
    ])
  })

  it('interprets default-fg (39) as a foreground-only reset (keeps bold)', () => {
    const input = `${ESC}[1;31mboth${ESC}[39mbold-only`

    expect(parseAnsi(input)).toEqual([
      { bold: true, fg: 'red', text: 'both' },
      { bold: true, fg: null, text: 'bold-only' }
    ])
  })

  it('processes bright colors via the 90-97 range', () => {
    expect(parseAnsi(`${ESC}[92mgreen`)).toEqual([{ bold: false, fg: 'bright-green', text: 'green' }])
  })

  it('coalesces adjacent runs with the same style', () => {
    const input = `${ESC}[31ma${ESC}[31mb${ESC}[31mc`

    expect(parseAnsi(input)).toEqual([{ bold: false, fg: 'red', text: 'abc' }])
  })

  it('bypasses 256-color (38;5) trailing args without painting fg or leaking the params as text', () => {
    const segments = parseAnsi(`${ESC}[38;5;208morange${ESC}[0m`)

    expect(segments).toHaveLength(1)
    expect(segments[0].fg).toBe(null)
    expect(segments[0].text).toBe('orange')
  })

  it('bypasses truecolor (38;2;r;g;b) trailing args', () => {
    const segments = parseAnsi(`${ESC}[38;2;10;20;30mrgb${ESC}[0m`)

    expect(segments).toHaveLength(1)
    expect(segments[0].fg).toBe(null)
    expect(segments[0].text).toBe('rgb')
  })

  it('discards non-SGR CSI sequences (cursor motion, erase) without consuming surrounding text', () => {
    const input = `before${ESC}[2Jmiddle${ESC}[10;5Hafter`

    expect(parseAnsi(input)).toEqual([{ bold: false, fg: null, text: 'beforemiddleafter' }])
  })

  it('interprets an empty SGR parameter (ESC[m) as a full reset', () => {
    const input = `${ESC}[1;31mfoo${ESC}[mbar`

    expect(parseAnsi(input)).toEqual([
      { bold: true, fg: 'red', text: 'foo' },
      { bold: false, fg: null, text: 'bar' }
    ])
  })
})

describe('hasAnsiCodes', () => {
  it('resolves false for plain text', () => {
    expect(hasAnsiCodes('hello world')).toBe(false)
  })

  it('resolves true when any CSI introducer is present', () => {
    expect(hasAnsiCodes(`${ESC}[31mred`)).toBe(true)
  })
})

describe('ansiColorClass', () => {
  it('resolves a non-empty Tailwind class string for every supported color', () => {
    const colors = [
      'black',
      'red',
      'green',
      'yellow',
      'blue',
      'magenta',
      'cyan',
      'white',
      'bright-black',
      'bright-red',
      'bright-green',
      'bright-yellow',
      'bright-blue',
      'bright-magenta',
      'bright-cyan',
      'bright-white'
    ] as const

    for (const color of colors) {
      expect(ansiColorClass(color)).toMatch(/\S/)
    }
  })
})
