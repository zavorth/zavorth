import { describe, expect, it } from 'vitest'
import { isLikelyProseCodeBlock, isLikelyProseFence, isLikelyStructuredText } from './markdown-code'

describe('isLikelyProseCodeBlock Heuristic Classifier', () => {
  it('correctly detects prose mislabeled under arbitrary or unknown language identifiers', () => {
    expect(
      isLikelyProseCodeBlock(
        'heads',
        [
          '- Pure white (`#ffffff`), roughness 0.55, no emissive',
          '- Black wireframe edges at 35% opacity',
          '',
          'Want the bunny gone, or want me to keep riffing on it?'
        ].join('\n')
      )
    ).toBe(true)
  })

  it('preserves genuine programming language blocks from unwrapping', () => {
    expect(isLikelyProseCodeBlock('ts', 'const value = { bunny: true };\nreturn value')).toBe(false)
  })

  it('keeps ssh configuration blocks fenced without prose unwrapping', () => {
    const sshConfig = ['Host 192.168.0.159', '    HostName 192.168.0.159', '    User teknium', '    Port 22'].join(
      '\n'
    )

    expect(isLikelyProseCodeBlock('', sshConfig)).toBe(false)
    expect(isLikelyProseCodeBlock('text', sshConfig)).toBe(false)
  })

  it('preserves flat key-value pairs inside code fences', () => {
    expect(isLikelyProseCodeBlock('', ['Host myserver', 'User teknium', 'Port 22'].join('\n'))).toBe(false)
  })

  it('preserves environment variable declarations intact', () => {
    expect(isLikelyProseCodeBlock('', ['API_KEY=abc123', 'PORT=8080', 'DEBUG=true'].join('\n'))).toBe(false)
  })
})

describe('isLikelyStructuredText Parser', () => {
  it('flags indented configuration directive blocks', () => {
    expect(isLikelyStructuredText(['Host x', '    HostName 10.0.0.1', '    Port 22'].join('\n'))).toBe(true)
  })

  it('flags settings listings with key-value assignments', () => {
    expect(isLikelyStructuredText(['Host myserver', 'User teknium', 'Port 22'].join('\n'))).toBe(true)
    expect(isLikelyStructuredText(['API_KEY=abc123', 'PORT=8080', 'DEBUG=true'].join('\n'))).toBe(true)
  })

  it('rejects wrapped natural language prose paragraphs', () => {
    expect(
      isLikelyStructuredText(
        [
          'This is the first sentence of a paragraph.',
          'Here is a second line that continues the thought.',
          'And a third concluding line follows here.'
        ].join('\n')
      )
    ).toBe(false)
  })

  it('does not classify arbitrary prose words as config lines', () => {
    expect(
      isLikelyStructuredText(
        ['the quick brown fox jumps', 'over the lazy sleeping dog', 'while the sun sets slowly'].join('\n')
      )
    ).toBe(false)
  })

  it('ignores single-line entries safely', () => {
    expect(isLikelyStructuredText('Port 22')).toBe(false)
  })
})

describe('isLikelyProseFence Fence Preprocessor', () => {
  it('preserves ssh config blocks inside code fences', () => {
    const sshConfig = ['Host 192.168.0.159', '    HostName 192.168.0.159', '    User teknium', '    Port 22'].join(
      '\n'
    )

    expect(isLikelyProseFence('', sshConfig)).toBe(false)
    expect(isLikelyProseFence('text', sshConfig)).toBe(false)
  })

  it('unwraps plain natural language paragraphs from unnecessary fences', () => {
    expect(
      isLikelyProseFence(
        '',
        [
          'This is the first sentence of a paragraph.',
          'Here is a second line that continues the thought.',
          'And a third concluding line follows here.'
        ].join('\n')
      )
    ).toBe(true)
  })
})
