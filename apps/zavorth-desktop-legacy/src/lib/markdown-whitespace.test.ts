import { describe, expect, it } from 'vitest'
import { assistantTextPart, renderMediaTags } from './chat-messages/parts'
import { extractEmbeddedImages, extractImageRefs } from './embedded-images'
import { stripGeneratedImageEchoes } from './generated-images'
import { preprocessMarkdown } from './markdown-preprocess'
import { stripPreviewTargets } from './preview-targets'

const WHITESPACE_TEST_CASES = [
  'First line  \nSecond line',
  'Soft first\nSoft second',
  '    value = 1\n\n',
  '```python\nvalue = 1  ',
  '```python\n\nvalue = 1  \nvalue = 2 \n\n\n```'
]

describe('Markdown Whitespace Preservation Suite', () => {
  it('guarantees significant whitespace survives markdown preprocessing passes', () => {
    for (const testSample of WHITESPACE_TEST_CASES) {
      expect(preprocessMarkdown(testSample)).toBe(testSample)
      expect(preprocessMarkdown('\n\n' + testSample)).toBe('\n\n' + testSample)
    }
  })

  it('preserves text surrounding extracted media and custom preview components', () => {
    const testDataUri = 'data:image/png;base64,' + 'A'.repeat(64)

    for (const sample of WHITESPACE_TEST_CASES) {
      expect(assistantTextPart(sample)).toMatchObject({ type: 'text', text: sample })
      expect(renderMediaTags(sample)).toBe(sample)
      expect(stripPreviewTargets('[Preview: x](#preview:test)' + sample)).toBe(sample)
      expect(extractEmbeddedImages(testDataUri + '\n' + sample).cleanedText).toBe('\n' + sample)
      expect(stripGeneratedImageEchoes('![result](/tmp/image.png)\n' + sample, ['/tmp/image.png'])).toBe('\n' + sample)
      expect(extractImageRefs('@image:/tmp/image.png\n' + sample).cleanedText).toBe(sample)
      expect(extractEmbeddedImages(sample + '\n\n' + testDataUri).cleanedText).toBe(sample + '\n\n')
      expect(stripGeneratedImageEchoes(sample + '\n\n![result](/tmp/image.png)', ['/tmp/image.png'])).toBe(
        sample + '\n\n'
      )
    }
  })
})
